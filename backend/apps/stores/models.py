from django.db import models
from django.db.models.functions import Lower


class Store(models.Model):
    """Un magasin réel, commun à tous les foyers (ses prix et ses rayons aussi). Coordonnées facultatives."""

    name = models.CharField(max_length=120)
    address = models.CharField(max_length=255, blank=True)
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    opening_hours = models.CharField(max_length=120, blank=True)
    osm_id = models.CharField(max_length=32, blank=True, default="")  # « node/123 » : magasin repris d'OpenStreetMap
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
        constraints = [models.UniqueConstraint(fields=["osm_id"], condition=~models.Q(osm_id=""), name="one_store_per_osm_place")]

    def __str__(self) -> str:
        return self.name


class HouseholdStore(models.Model):
    """« Mes magasins » : les magasins que suit un foyer, et ses favoris."""

    household = models.ForeignKey("accounts.Household", on_delete=models.CASCADE, related_name="store_links")
    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="household_links")
    favorite = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["household", "store"], name="one_link_per_household_and_store")]

    def __str__(self) -> str:
        return f"{self.household} → {self.store}"


class Aisle(models.Model):
    """Un rayon d'un magasin ; l'ordre (`position`) est celui du parcours réel en magasin."""

    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="aisles")
    name = models.CharField(max_length=60)
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["position", "id"]
        constraints = [models.UniqueConstraint(Lower("name"), "store", name="aisle_name_unique_per_store")]

    def __str__(self) -> str:
        return f"{self.name} ({self.store})"


class ProductAisle(models.Model):
    """Dans quel rayon on trouve un produit, dans un magasin donné (mémorisé pour les prochaines courses)."""

    store = models.ForeignKey(Store, on_delete=models.CASCADE, related_name="product_aisles")
    product = models.ForeignKey("catalog.Product", on_delete=models.CASCADE, related_name="aisles")
    aisle = models.ForeignKey(Aisle, on_delete=models.CASCADE, related_name="product_links")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["store", "product"], name="one_aisle_per_product_per_store")]

    def __str__(self) -> str:
        return f"{self.product} → {self.aisle}"
