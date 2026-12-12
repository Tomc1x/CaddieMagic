from django.conf import settings
from django.db import models

DEFAULT_ALERTS = {"expiry": True, "low": True, "price": True, "trip": True}


class PlannedTrip(models.Model):
    """Des courses acceptées : elles apparaissent dans les alertes et le calendrier."""

    household = models.ForeignKey("accounts.Household", on_delete=models.CASCADE, related_name="planned_trips")
    day = models.DateField()
    list = models.ForeignKey("shopping.ShoppingList", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    store = models.ForeignKey("stores.Store", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["day"]

    def __str__(self) -> str:
        return f"{self.day}"


class Integration(models.Model):
    """Réglages des intégrations d'un foyer (une ligne par foyer). Tout est désactivé par défaut."""

    household = models.OneToOneField("accounts.Household", on_delete=models.CASCADE, related_name="integration")
    n8n_enabled = models.BooleanField(default=False)
    n8n_url = models.URLField(max_length=500, blank=True)
    mcp_enabled = models.BooleanField(default=False)
    ics_enabled = models.BooleanField(default=False)
    ics_token = models.CharField(max_length=64, blank=True, db_index=True)  # l'adresse du flux est privée : elle porte son jeton
    api_token_hash = models.CharField(max_length=64, blank=True, db_index=True)  # jeton de n8n et MCP : seule son empreinte est gardée
    alert_prefs = models.JSONField(default=dict, blank=True)

    def __str__(self) -> str:
        return "Integrations"

    @classmethod
    def of(cls, household) -> "Integration":
        return cls.objects.get_or_create(household=household)[0]

    @property
    def alerts(self) -> dict[str, bool]:
        return {**DEFAULT_ALERTS, **self.alert_prefs}


class PushSubscription(models.Model):
    """Un appareil d'un membre qui accepte les notifications (Web Push). Supprimé dès que le navigateur le refuse."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="push_subscriptions")
    endpoint = models.URLField(max_length=1000, unique=True)
    p256dh = models.CharField(max_length=200)
    auth = models.CharField(max_length=100)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self) -> str:
        return f"{self.user} · {self.endpoint[:40]}"


class SentAlert(models.Model):
    """Mémoire des alertes déjà envoyées : chacune ne part qu'une fois (péremption d'un article à une date donnée…)."""

    household = models.ForeignKey("accounts.Household", on_delete=models.CASCADE, related_name="sent_alerts")
    key = models.CharField(max_length=120)
    sent_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["household", "key"], name="one_sent_alert_per_household_and_key")]

    def __str__(self) -> str:
        return self.key
