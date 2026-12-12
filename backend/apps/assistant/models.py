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
