"""E-mails du foyer : invitation, demande d'adhésion, réponse à la demande.

Rien n'est envoyé sans SMTP configuré (`EMAIL_ENABLED`) : l'application fonctionne pareil, l'admin
transmet alors le lien lui-même. Un SMTP en panne ne bloque jamais l'action : l'échec est seulement journalisé.
"""

import logging

from django.conf import settings
from django.core.mail import send_mail

log = logging.getLogger(__name__)

_TEXTS = {
    "invitation": {
        "en": (
            "{inviter} invites you to {household} on CaddieMagic",
            "Hello,\n\n{inviter} invites you to join the household “{household}” on CaddieMagic.\n\n"
            "Create your account with this link (valid {days} days):\n{link}\n",
        ),
        "fr": (
            "{inviter} vous invite dans {household} sur CaddieMagic",
            "Bonjour,\n\n{inviter} vous invite à rejoindre le foyer « {household} » sur CaddieMagic.\n\n"
            "Créez votre compte avec ce lien (valable {days} jours) :\n{link}\n",
        ),
    },
    "join_requested": {
        "en": (
            "{name} asks to join {household}",
            "Hello,\n\n{name} ({email}) asks to join the household “{household}”.\n\nAccept or refuse here:\n{link}\n",
        ),
        "fr": (
            "{name} demande à rejoindre {household}",
            "Bonjour,\n\n{name} ({email}) demande à rejoindre le foyer « {household} ».\n\nAcceptez ou refusez ici :\n{link}\n",
        ),
    },
    "join_accepted": {
        "en": ("Welcome to {household}", "Hello {name},\n\nYour request was accepted: you are now a member of “{household}”.\n{link}\n"),
        "fr": (
            "Bienvenue dans {household}",
            "Bonjour {name},\n\nVotre demande est acceptée : vous faites partie du foyer « {household} ».\n{link}\n",
        ),
    },
    "join_refused": {
        "en": ("Your request to join {household}", "Hello {name},\n\nYour request to join “{household}” was not accepted.\n"),
        "fr": ("Votre demande pour {household}", "Bonjour {name},\n\nVotre demande pour rejoindre « {household} » n'a pas été acceptée.\n"),
    },
}


def base(request_url: str = "") -> str:
    """Adresse de l'application pour les liens : PUBLIC_URL si fournie, sinon celle de la requête."""
    return (settings.PUBLIC_URL or request_url or "").rstrip("/")


def _send(kind: str, language: str, to: list[str], **values) -> bool:
    if not settings.EMAIL_ENABLED or not to:
        return False
    subject, body = _TEXTS[kind].get(language, _TEXTS[kind]["en"])
    try:
        send_mail(subject.format(**values), body.format(**values), settings.DEFAULT_FROM_EMAIL, to)
    except Exception as e:  # noqa: BLE001 — un SMTP en panne ne doit jamais faire échouer l'action
        log.warning("E-mail « %s » non envoyé : %r", kind, e)
        return False
    return True


def invitation(inv, token: str, request_url: str = "", language: str = "en") -> bool:
    inviter = inv.invited_by.name or inv.invited_by.email if inv.invited_by_id else "CaddieMagic"
    link = f"{base(request_url)}/signup?invite={token}"
    return _send(
        "invitation", language, [inv.email], inviter=inviter, household=inv.household.name, link=link, days=settings.INVITATION_TTL_DAYS
    )


def join_requested(req, request_url: str = "") -> bool:
    from apps.assistant import push

    from .models import Role

    name = req.user.name or req.user.email
    admins_qs = req.household.members.filter(role=Role.ADMIN, is_active=True)
    push.notify(admins_qs, push.text("join_requested", name=name, household=req.household.name), url="/settings/household")

    admins = list(req.household.members.filter(role=Role.ADMIN, is_active=True))
    sent = False
    for admin in admins:
        sent |= _send(
            "join_requested", admin.language, [admin.email], name=req.user.name or req.user.email, email=req.user.email,
            household=req.household.name, link=f"{base(request_url)}/settings/household",
        )  # fmt: skip
    return sent


def join_decided(req, request_url: str = "") -> bool:
    from .models import JoinStatus

    kind = "join_accepted" if req.status == JoinStatus.ACCEPTED else "join_refused"
    user = req.user
    if req.status == JoinStatus.ACCEPTED:
        from apps.assistant import push

        push.notify([user], push.text("join_accepted", household=req.household.name), url="/")
    name = user.name or user.email
    return _send(kind, user.language, [user.email], name=name, household=req.household.name, link=f"{base(request_url)}/")
