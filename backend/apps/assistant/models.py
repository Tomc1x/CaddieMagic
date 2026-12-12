from django.db import models

DEFAULT_ALERTS = {"expiry": True, "low": True, "price": True, "trip": True}


class PlannedTrip(models.Model):
    """Des courses acceptées : elles apparaissent dans les alertes et le calendrier."""

    day = models.DateField()
    list = models.ForeignKey("shopping.ShoppingList", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    store = models.ForeignKey("stores.Store", null=True, blank=True, on_delete=models.SET_NULL, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["day"]

    def __str__(self) -> str:
        return f"{self.day}"


class Integration(models.Model):
    """Réglages de l'instance (une seule ligne). Tout est désactivé par défaut."""

    n8n_enabled = models.BooleanField(default=False)
    n8n_url = models.URLField(max_length=500, blank=True)
    mcp_enabled = models.BooleanField(default=False)
    ics_enabled = models.BooleanField(default=False)
    ics_token = models.CharField(max_length=64, blank=True)  # l'adresse du flux est privée : elle porte son jeton
    api_token_hash = models.CharField(max_length=64, blank=True)  # jeton de n8n et MCP : seule son empreinte est gardée
    alert_prefs = models.JSONField(default=dict, blank=True)

    def __str__(self) -> str:
        return "Integrations"

    @classmethod
    def solo(cls) -> "Integration":
        return cls.objects.get_or_create(pk=1)[0]

    @property
    def alerts(self) -> dict[str, bool]:
        return {**DEFAULT_ALERTS, **self.alert_prefs}
