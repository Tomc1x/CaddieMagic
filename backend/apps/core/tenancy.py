"""Cloisonnement par foyer.

Toutes les routes de l'API exigent par défaut un utilisateur connecté **qui appartient à un foyer** :
`request.household` est alors toujours renseigné, et chaque requête sur des données privées filtre dessus.
Les quelques routes utilisables sans foyer (profil, créer ou rejoindre un foyer) déclarent `auth=django_auth`.
"""

from ninja.errors import HttpError
from ninja.security import SessionAuth

NO_HOUSEHOLD = "No household."


class HouseholdAuth(SessionAuth):
    def authenticate(self, request, key):
        user = super().authenticate(request, key)
        if not user:
            return None
        if user.household_id is None:
            raise HttpError(403, NO_HOUSEHOLD)
        request.household = user.household
        return user


household_auth = HouseholdAuth()
