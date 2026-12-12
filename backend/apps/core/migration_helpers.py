"""Aides pour les migrations du passage au multi-foyer : les données existantes rejoignent le foyer déjà en place."""


def existing_household(apps, create_if_rows: bool = False):
    """Le foyer historique de l'instance (le plus ancien). S'il n'y en a pas mais qu'il reste des données, on le crée."""
    Household = apps.get_model("accounts", "Household")
    household = Household.objects.order_by("id").first()
    if household is None and create_if_rows:
        household = Household.objects.create(name="My household")
    return household


def assign_household(apps, app_label: str, model_name: str) -> None:
    """Rattache au foyer historique toutes les lignes d'un modèle qui n'ont pas encore de foyer."""
    model = apps.get_model(app_label, model_name)
    rows = model.objects.filter(household__isnull=True)
    if not rows.exists():
        return
    rows.update(household=existing_household(apps, create_if_rows=True))
