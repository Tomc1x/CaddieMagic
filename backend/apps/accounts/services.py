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

from . import mail
from .models import Household, Invitation, JoinRequest, JoinStatus, PasswordReset, Role, User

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


def can_create_household() -> bool:
    """Un foyer de plus est possible : en mode multi-foyer, ou tant que l'instance n'en a aucun."""
    return settings.MULTI_HOUSEHOLD or not Household.objects.exists()


def _default_name(lang: str) -> str:
    return DEFAULT_HOUSEHOLD_NAMES.get(lang, DEFAULT_HOUSEHOLD_NAMES["en"])


@transaction.atomic
def signup(*, name: str, email: str, password: str, language: str = "en", invite_token: str | None = None) -> User:
    """Crée un compte.

    - Avec une invitation valide pour cet e-mail : rejoint directement le foyer qui invite.
    - Mode multi-foyer : inscription libre ; le compte choisit ensuite de créer ou de rejoindre un foyer.
    - Un seul foyer : le premier compte devient admin et crée le foyer ; ensuite, sur invitation
      (ou rejoint le foyer si `ALLOW_OPEN_SIGNUP` est activé).
    """
    email = _check_email(email)
    if User.objects.filter(email=email).exists():
        raise ServiceError(409, "An account already exists for this email.")
    lang = language if language in {"en", "fr"} else "en"

    if invite_token:
        invitation = Invitation.find_valid(invite_token)
        if invitation is None or invitation.email != email:
            raise ServiceError(403, "This invitation is invalid or has expired.")
        _check_password(password)
        user = User.objects.create_user(
            email, password, name=name.strip(), household=invitation.household, role=invitation.role, language=lang
        )
        invitation.accepted_at = timezone.now()
        invitation.save(update_fields=["accepted_at"])
        return user

    if settings.MULTI_HOUSEHOLD:
        _check_password(password)
        return User.objects.create_user(email, password, name=name.strip(), household=None, role=Role.MEMBER, language=lang)

    if not Household.objects.exists():  # amorçage de l'instance
        _check_password(password)
        household = Household.objects.create(name=_default_name(lang))
        return User.objects.create_user(email, password, name=name.strip(), household=household, role=Role.ADMIN, language=lang)

    if not settings.ALLOW_OPEN_SIGNUP:
        raise ServiceError(403, "Sign-up is by invitation only. Ask your household admin.")
    _check_password(password)
    oldest = Household.objects.order_by("id").first()
    return User.objects.create_user(email, password, name=name.strip(), household=oldest, role=Role.MEMBER, language=lang)


# ───────── Créer ou rejoindre un foyer ─────────
def normalize_code(code: str) -> str:
    raw = "".join(c for c in code.upper() if c.isalnum())
    return f"{raw[:3]}-{raw[3:]}" if len(raw) == 6 else raw


def _without_household(user: User) -> None:
    if user.household_id is not None:
        raise ServiceError(409, "You already belong to a household.")


@transaction.atomic
def create_household(*, user: User, name: str = "", people_count: int = 1) -> Household:
    """Le compte crée son foyer et en devient l'admin."""
    _without_household(user)
    if not can_create_household():
        raise ServiceError(403, "This instance can't have another household.")
    household = Household.objects.create(name=name.strip()[:120] or _default_name(user.language), people_count=max(1, people_count))
    JoinRequest.objects.filter(user=user, status=JoinStatus.PENDING).delete()
    user.household, user.role = household, Role.ADMIN
    user.save(update_fields=["household", "role"])
    return household


@transaction.atomic
def request_join(*, user: User, code: str, base_url: str = "") -> JoinRequest:
    """Demande à rejoindre le foyer de ce code ; ses admins sont prévenus et décident."""
    _without_household(user)
    household = Household.objects.filter(join_code=normalize_code(code)).first()
    if household is None:
        raise ServiceError(404, "No household has this code.")
    JoinRequest.objects.filter(user=user, status=JoinStatus.PENDING).delete()
    req = JoinRequest.objects.create(household=household, user=user)
    mail.join_requested(req, base_url)
    return req


def pending_request(user: User) -> JoinRequest | None:
    return JoinRequest.objects.select_related("household").filter(user=user, status=JoinStatus.PENDING).first()


def cancel_join(*, user: User) -> None:
    JoinRequest.objects.filter(user=user, status=JoinStatus.PENDING).delete()


@transaction.atomic
def decide_join(*, household: Household, actor: User, request_id: int, accept: bool, base_url: str = "") -> JoinRequest:
    req = (
        JoinRequest.objects.select_for_update()
        .select_related("user")
        .filter(id=request_id, household=household, status=JoinStatus.PENDING)
        .first()
    )
    if req is None:
        raise ServiceError(404, "Request not found.")
    user = req.user
    if accept:
        if user.household_id is not None:
            raise ServiceError(409, "This person already belongs to a household.")
        user.household, user.role = household, Role.MEMBER
        user.save(update_fields=["household", "role"])
    req.status = JoinStatus.ACCEPTED if accept else JoinStatus.REFUSED
    req.decided_at, req.decided_by = timezone.now(), actor
    req.save(update_fields=["status", "decided_at", "decided_by"])
    mail.join_decided(req, base_url)
    return req


def regenerate_code(household: Household) -> Household:
    household.join_code = Household.unused_code()
    household.save(update_fields=["join_code"])
    return household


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
    if settings.MULTI_HOUSEHOLD:  # le compte reste : il pourra créer ou rejoindre un autre foyer
        target.household, target.role = None, Role.MEMBER
        target.save(update_fields=["household", "role"])
        return
    target.delete()


def invite(*, household: Household, actor: User, email: str, role: str, base_url: str = "") -> tuple[Invitation, str, bool]:
    """Crée l'invitation ; l'envoie par e-mail si un SMTP est configuré. Renvoie (invitation, jeton, envoyée)."""
    email = _check_email(email)
    if role not in Role.values:
        raise ServiceError(422, "Unknown role.")
    if User.objects.filter(email=email).exists():
        raise ServiceError(409, "This person already has an account.")
    Invitation.objects.filter(household=household, email=email, accepted_at__isnull=True).delete()
    inv, token = Invitation.issue(household=household, email=email, role=role, invited_by=actor)
    sent = mail.invitation(inv, token, base_url, language=actor.language)
    return inv, token, sent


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
    link = f"{mail.base(base_url)}/reset-password?token={token}"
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
