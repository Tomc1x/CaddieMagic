from ninja import NinjaAPI

from apps.accounts.api import router as accounts_router
from apps.accounts.services import ServiceError
from apps.assistant.api import router as assistant_router
from apps.catalog.api import router as catalog_router
from apps.core.tenancy import household_auth
from apps.foods.api import router as foods_router
from apps.inventory.api import router as inventory_router
from apps.receipts.api import router as receipts_router
from apps.recipes.api import router as recipes_router
from apps.recipes.menus_api import router as menus_router
from apps.shopping.api import router as shopping_router
from apps.stores.api import router as stores_router

# Authentification par session (cookie) + contrôle CSRF : l'interface PWA est servie
# sur la même origine que l'API (proxy), donc pas de jetons à stocker côté navigateur.
api = NinjaAPI(
    title="CaddieMagic API",
    version="0.1.0",
    description="API CaddieMagic : chaque utilisateur ne voit que les données de son foyer.",
    auth=household_auth,
    urls_namespace="api",
)


@api.exception_handler(ServiceError)
def service_error(request, exc: ServiceError):
    """`detail` : phrase fixe (traduite par le frontend) ; `errors` : détails localisés (Accept-Language)."""
    return api.create_response(request, {"detail": exc.message, "errors": exc.errors}, status=exc.status)


@api.get("/health", auth=None, tags=["system"])
def health(request):
    return {"status": "ok"}


api.add_router("", accounts_router)
api.add_router("", foods_router)
api.add_router("", stores_router)
api.add_router("", catalog_router)
api.add_router("", shopping_router)
api.add_router("", inventory_router)
api.add_router("", receipts_router)
api.add_router("", menus_router)
api.add_router("", recipes_router)
api.add_router("", assistant_router)
