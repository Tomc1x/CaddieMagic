"""Règles métier des comptes et du foyer (sans dépendance à HTTP, donc faciles à tester)."""

from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.core.validators import validate_email
from django.db import transaction
from django.utils import timezone

from .models import Household, Invitation, PasswordReset, Role, User

MAX_FAILED_LOGINS = 5
DEFAULT_HOUSEHOLD_NAMES = {"en": "My household", "fr": "Mon foyer"}
LOCKOUT_SECONDS = 15 * 60


class ServiceError(Exception):
    """Erreur métier : `status` est le code HTTP à renvoyer."""

    def __init__(self, status: int, message: str, errors: list[str] | None = None):
        super().__init__(message)
        self.status = status
        self.message = message
        self.errors = errors or []


def _check_email(email: str) -> str:
    email = email.strip().lower()
    try:
        validate_email(email)
    except ValidationError:
        raise ServiceError(422, "Enter a valid email address.") from None
    return email


def _check_password(password: str, user: User | None = None) -> None:
    try:
        validate_password(password, user)
    except ValidationError as e:
        raise ServiceError(422, "This password is not strong enough.", list(e.messages)) from None


@transaction.atomic
def signup(*, name: str, email: str, password: str, language: str = "en", invite_token: str | None = None) -> User:
    """Crée un compte.

    - Premier compte de l'instance : devient admin et crée le foyer.
    - Ensuite : uniquement via une invitation valide pour cet e-mail,
      ou si `ALLOW_OPEN_SIGNUP` est activé.
    """
    email = _check_email(email)
    if User.objects.filter(email=email).exists():
        raise ServiceError(409, "An account already exists for this email.")
    lang = language if language in {"en", "fr"} else "en"

    household = Household.get_solo()
    if household is None:  # amorçage de l'instance
        _check_password(password)
        household = Household.objects.create(name=DEFAULT_HOUSEHOLD_NAMES.get(lang, DEFAULT_HOUSEHOLD_NAMES["en"]))
        return User.objects.create_user(email, password, name=name.strip(), household=household, role=Role.ADMIN, language=lang)

    role = Role.MEMBER
    invitation = None
    if invite_token:
        invitation = Invitation.find_valid(invite_token)
        if invitation is None or invitation.email != email:
            raise ServiceError(403, "This invitation is invalid or has expired.")
        role = invitation.role
    elif not settings.ALLOW_OPEN_SIGNUP:
        raise ServiceError(403, "Sign-up is by invitation only. Ask your household admin.")

    _check_password(password)
    user = User.objects.create_user(email, password, name=name.strip(), household=household, role=role, language=lang)
    if invitation:
        invitation.accepted_at = timezone.now()
        invitation.save(update_fields=["accepted_at"])
    return user


def login(*, request, email: str, password: str) -> User:
    email = email.strip().lower()
    key = f"login-fail:{email}"
    if cache.get(key, 0) >= MAX_FAILED_LOGINS:
        raise ServiceError(429, "Too many attempts. Try again in a few minutes.")
    user = authenticate(request, username=email, password=password)
    if user is None:
        try:
            cache.incr(key)
        except ValueError:
            cache.set(key, 1, LOCKOUT_SECONDS)
        raise ServiceError(401, "Incorrect email or password.")
    cache.delete(key)
    return user


def admin_count(household: Household) -> int:
    return household.members.filter(role=Role.ADMIN, is_active=True).count()


def change_role(*, household: Household, target: User, role: str) -> User:
    if role not in Role.values:
        raise ServiceError(422, "Unknown role.")
    if target.household_id != household.id:
        raise ServiceError(404, "Member not found.")
    if target.role == Role.ADMIN and role != Role.ADMIN and admin_count(household) <= 1:
        raise ServiceError(409, "The household needs at least one admin.")
    target.role = role
    target.save(update_fields=["role"])
    return target


def remove_member(*, household: Household, actor: User, target: User) -> None:
    if target.household_id != household.id:
        raise ServiceError(404, "Member not found.")
    if target.id == actor.id:
        raise ServiceError(409, "You can't remove yourself.")
    if target.role == Role.ADMIN and admin_count(household) <= 1:
        raise ServiceError(409, "The household needs at least one admin.")
    target.delete()


def invite(*, household: Household, actor: User, email: str, role: str) -> tuple[Invitation, str]:
    email = _check_email(email)
    if role not in Role.values:
        raise ServiceError(422, "Unknown role.")
    if User.objects.filter(email=email).exists():
        raise ServiceError(409, "This person already has an account.")
    Invitation.objects.filter(household=household, email=email, accepted_at__isnull=True).delete()
    return Invitation.issue(household=household, email=email, role=role, invited_by=actor)


# ───────── Réinitialisation de mot de passe ─────────
RESET_REQUESTS_PER_HOUR = 3

_RESET_MAIL = {
    "en": (
        "Reset your CaddieMagic password",
        "Hello {name},\n\nUse this link to choose a new password (valid {minutes} minutes):\n{link}\n\n"
        "If you did not ask for this, ignore this message.",
    ),
    "fr": (
        "Réinitialisez votre mot de passe CaddieMagic",
        "Bonjour {name},\n\nUtilisez ce lien pour choisir un nouveau mot de passe (valable {minutes} minutes) :\n{link}\n\n"
        "Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.",
    ),
}


def issue_reset_for_member(*, household: Household, actor: User, target: User) -> tuple[PasswordReset, str]:
    """L'admin génère un lien à transmettre à un membre (aucun e-mail nécessaire)."""
    if target.household_id != household.id:
        raise ServiceError(404, "Member not found.")
    return PasswordReset.issue(user=target, ttl=timedelta(hours=settings.PASSWORD_RESET_ADMIN_TTL_HOURS), created_by=actor)


def request_reset_by_email(*, email: str, base_url: str) -> None:
    """Envoie un lien court par e-mail. Ne révèle jamais si l'adresse existe, ni si la limite est atteinte."""
    email = _check_email(email)
    if not settings.PASSWORD_RESET_EMAIL_ENABLED:
        return
    key = f"reset-req:{email}"
    count = cache.get(key, 0)
    if count >= RESET_REQUESTS_PER_HOUR:
        return
    cache.set(key, count + 1, 3600)
    user = User.objects.filter(email=email, is_active=True).first()
    if user is None:
        return
    minutes = settings.PASSWORD_RESET_EMAIL_TTL_MINUTES
    _, token = PasswordReset.issue(user=user, ttl=timedelta(minutes=minutes))
    subject, body = _RESET_MAIL.get(user.language, _RESET_MAIL["en"])
    link = f"{base_url.rstrip('/')}/reset-password?token={token}"
    send_mail(subject, body.format(name=user.name or user.email, minutes=minutes, link=link), settings.DEFAULT_FROM_EMAIL, [user.email])


def confirm_reset(*, token: str, password: str) -> User:
    reset = PasswordReset.find_valid(token)
    if reset is None:
        raise ServiceError(404, "This reset link is invalid or has expired.")
    user = reset.user
    _check_password(password, user)  # en cas d'échec, le lien reste utilisable
    with transaction.atomic():
        user.set_password(password)  # invalide aussi les sessions ouvertes (empreinte du mot de passe)
        user.save(update_fields=["password"])
        PasswordReset.objects.filter(user=user, used_at__isnull=True).update(used_at=timezone.now())
    cache.delete(f"login-fail:{user.email}")
    return user
