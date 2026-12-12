"""Envoie par notification les alertes du jour de chaque foyer (péremption, stock bas, courses prévues…).

À planifier une fois par jour (planification Dokploy). Chaque alerte ne part qu'une fois par foyer.
"""

from datetime import date

from django.core.management.base import BaseCommand

from apps.accounts.models import Household
from apps.assistant import push, services
from apps.assistant.models import Integration


class Command(BaseCommand):
    help = "Envoie les alertes du jour par notification (une seule fois chacune)."

    def handle(self, *args, **options):
        if not push.enabled():
            self.stdout.write("Notifications désactivées (pas de clés VAPID).")
            return
        today = date.today().isoformat()
        sent = 0
        for household in Household.objects.filter(members__push_subscriptions__isnull=False).distinct():
            prefs = Integration.of(household).alerts
            for alert in services.alerts(household, prefs):
                if alert["kind"] not in push.MESSAGES:
                    continue
                values = {k: alert.get(k) or "" for k in ("name", "date", "store", "pct")}
                once = f"{alert['kind']}:{alert['link']}:{alert.get('date') or today}"
                sent += bool(push.notify_household(household, push.text(alert["kind"], **values), url=alert["link"], once=once))
        self.stdout.write(f"{sent} alerte(s) envoyée(s).")
