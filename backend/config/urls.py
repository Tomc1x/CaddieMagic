from django.conf import settings
from django.contrib import admin
from django.http import FileResponse, Http404
from django.urls import path, re_path
from django.views.decorators.cache import never_cache

from apps.core import media

from .api import api


@never_cache
def spa(request, path: str = ""):
    """Repli de l'application monopage : toute route de l'interface renvoie index.html (le routeur React prend le relais)."""
    index = settings.FRONTEND_DIST / "index.html"
    if not index.is_file():
        raise Http404("Interface non compilée.")
    return FileResponse(index.open("rb"), content_type="text/html; charset=utf-8")


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", api.urls),
    path("media/<path:path>", media.serve),
    re_path(r"^(?!api/|admin/|static/|media/).*$", spa),
]
