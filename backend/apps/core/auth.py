from ninja.errors import HttpError


def require_admin(request) -> None:
    """Réservé aux admins du foyer."""
    if not getattr(request.user, "is_household_admin", False):
        raise HttpError(403, "Admins only.")
