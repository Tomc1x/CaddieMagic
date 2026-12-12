from django.conf import settings
from ninja.errors import HttpError


def require_admin(request) -> None:
    """Réservé aux admins du foyer."""
    if not getattr(request.user, "is_household_admin", False):
        raise HttpError(403, "Admins only.")


def can_moderate_shared(user) -> bool:
    """Supprimer une donnée commune (produit, prix d'un autre) touche tous les foyers.

    Avec un seul foyer : ses admins. En multi-foyer : seulement l'équipe de l'instance (`is_staff`).
    """
    if getattr(user, "is_staff", False):
        return True
    return not settings.MULTI_HOUSEHOLD and getattr(user, "is_household_admin", False)


def require_moderator(request) -> None:
    if not can_moderate_shared(request.user):
        raise HttpError(403, "Admins only.")


def can_delete_price(user, reading) -> bool:
    """L'auteur du relevé, un admin du foyer de l'auteur, ou un modérateur de l'instance."""
    if reading.created_by_id == user.id or can_moderate_shared(user):
        return True
    author = reading.created_by
    return bool(getattr(user, "is_household_admin", False) and author and author.household_id == user.household_id)
