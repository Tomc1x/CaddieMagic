"""Notifications Web Push vers les appareils des membres d'un foyer.

Sans clés VAPID (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY), rien n'est envoyé : les alertes restent dans l'application.
L'envoi se fait en arrière-plan : un service de notification lent ne doit jamais ralentir le foyer.
"""

import json
import logging
import threading

from django.conf import settings
from django.db import IntegrityError, transaction

log = logging.getLogger(__name__)
GONE = {404, 410}  # l'appareil s'est désabonné : on l'oublie


def enabled() -> bool:
    return bool(settings.VAPID_PUBLIC_KEY and settings.VAPID_PRIVATE_KEY)


def _deliver(subscriptions: list[tuple[int, dict]], payload: str) -> None:
    from pywebpush import WebPushException, webpush

    from .models import PushSubscription

    for sub_id, info in subscriptions:
        try:
            webpush(
                subscription_info=info, data=payload, vapid_private_key=settings.VAPID_PRIVATE_KEY,
                vapid_claims={"sub": settings.VAPID_SUBJECT}, timeout=10,
            )  # fmt: skip
        except WebPushException as e:
            status = getattr(e.response, "status_code", None)
            if status in GONE:
                PushSubscription.objects.filter(id=sub_id).delete()
            else:
                log.warning("Notification non envoyée : %r", e)
        except Exception as e:  # noqa: BLE001 — réseau, service push indisponible…
            log.warning("Notification non envoyée : %r", e)


def _dispatch(subscriptions: list[tuple[int, dict]], payload: str) -> None:
    threading.Thread(target=_deliver, args=(subscriptions, payload), daemon=True).start()


def notify(users, message, *, url: str = "/", tag: str = "") -> int:
    """Envoie à tous les appareils de ces utilisateurs, chacun dans sa langue : `message(langue)` → (titre, texte).

    Renvoie le nombre d'appareils visés.
    """
    from .models import PushSubscription

    if not enabled():
        return 0
    by_language: dict[str, list[tuple[int, dict]]] = {}
    for s in PushSubscription.objects.select_related("user").filter(user__in=users):
        info = {"endpoint": s.endpoint, "keys": {"p256dh": s.p256dh, "auth": s.auth}}
        by_language.setdefault(s.user.language, []).append((s.id, info))
    for language, subs in by_language.items():
        title, body = message(language)
        payload = json.dumps({"title": title, "body": body, "url": url, "tag": tag}, ensure_ascii=False)
        transaction.on_commit(lambda subs=subs, payload=payload: _dispatch(subs, payload))
    return sum(len(v) for v in by_language.values())


def notify_household(household, message, *, url: str = "/", tag: str = "", once: str = "", exclude=None) -> int:
    """À tous les membres du foyer. Avec `once`, une alerte donnée ne part qu'une fois par foyer."""
    from .models import SentAlert

    if not enabled():
        return 0
    if once:
        try:
            with transaction.atomic():
                SentAlert.objects.create(household=household, key=once[:120])
        except IntegrityError:
            return 0
    members = household.members.filter(is_active=True)
    if exclude is not None:
        members = members.exclude(id=exclude.id)
    return notify(members, message, url=url, tag=tag or once)


# ───────── Textes (titre, texte), en anglais et en français ─────────
MESSAGES = {
    "expired": {"en": ("Expired: {name}", "Check it before using it."), "fr": ("Périmé : {name}", "Vérifiez-le avant de l'utiliser.")},
    "expiring": {"en": ("Use soon: {name}", "Best before {date}."), "fr": ("À consommer vite : {name}", "À consommer avant le {date}.")},
    "low": {
        "en": ("Running low: {name}", "Add it to your shopping list."),
        "fr": ("Bientôt épuisé : {name}", "Pensez à l'ajouter à votre liste."),
    },
    "trip": {
        "en": ("Shopping planned", "Your shopping is planned for {date}."),
        "fr": ("Courses prévues", "Vos courses sont prévues le {date}."),
    },
    "trip_planned": {
        "en": ("Shopping planned", "{name} planned the shopping for {date}."),
        "fr": ("Courses prévues", "{name} a prévu les courses le {date}."),
    },
    "price": {"en": ("Price change: {name}", "{pct}% at {store}."), "fr": ("Variation de prix : {name}", "{pct} % chez {store}.")},
    "join_requested": {
        "en": ("Request to join", "{name} asks to join {household}."),
        "fr": ("Demande pour rejoindre", "{name} demande à rejoindre {household}."),
    },
    "join_accepted": {
        "en": ("Welcome!", "You are now a member of {household}."),
        "fr": ("Bienvenue !", "Vous faites partie du foyer {household}."),
    },
}


def text(kind: str, **values):
    """Le message `kind`, complété par `values`, dans la langue de chaque destinataire (pour `notify`)."""

    def message(language: str) -> tuple[str, str]:
        texts = MESSAGES[kind]
        title, body = texts.get(language, texts["en"])
        return title.format(**values), body.format(**values)

    return message
