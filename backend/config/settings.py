"""Réglages CaddieMagic.

Un foyer par instance, ou plusieurs avec `MULTI_HOUSEHOLD`. Tout se configure par variables d'environnement
(voir `.env.example`) ; aucune clé d'API n'est nécessaire pour démarrer.
"""

import os
from pathlib import Path
from urllib.parse import unquote, urlparse

from . import envfile

BASE_DIR = Path(__file__).resolve().parent.parent
envfile.load(BASE_DIR / ".env")  # facultatif : l'environnement réel garde la priorité


def env(name: str, default: str | None = None) -> str | None:
    return os.environ.get(name, default)


def env_bool(name: str, default: bool = False) -> bool:
    return os.environ.get(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


def env_list(name: str, default: str = "") -> list[str]:
    return [v.strip() for v in os.environ.get(name, default).split(",") if v.strip()]


DEBUG = env_bool("DJANGO_DEBUG", False)

SECRET_KEY = env("DJANGO_SECRET_KEY")
if not SECRET_KEY:
    if not DEBUG:
        raise RuntimeError("DJANGO_SECRET_KEY est obligatoire quand DJANGO_DEBUG est désactivé.")
    SECRET_KEY = "dev-only-insecure-key-do-not-use-in-production"

# Développement : tout hôte accepté (le téléphone ouvre l'app par l'IP du PC sur le réseau local).
# Production : liste explicite obligatoire (DJANGO_ALLOWED_HOSTS).
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "*" if DEBUG else "")
# Derrière un proxy de confiance (Vite en dev, Traefik/Dokploy en prod), l'hôte réel est dans X-Forwarded-Host :
# sans cela, la vérification d'origine CSRF compare l'Origin du navigateur à l'hôte interne et refuse tout.
USE_X_FORWARDED_HOST = env_bool("DJANGO_USE_X_FORWARDED_HOST", DEBUG)
CSRF_TRUSTED_ORIGINS = env_list("DJANGO_CSRF_TRUSTED_ORIGINS")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "whitenoise.runserver_nostatic",
    "django.contrib.staticfiles",
    "apps.accounts",
    "apps.stores",
    "apps.foods",
    "apps.catalog",
    "apps.shopping",
    "apps.inventory",
    "apps.receipts",
    "apps.recipes",
    "apps.assistant",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"


def _database_from_url(url: str) -> dict:
    """`postgres://user:pass@host:5432/db` ou `sqlite:///chemin/db.sqlite3`."""
    u = urlparse(url)
    if u.scheme in {"postgres", "postgresql"}:
        return {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": u.path.lstrip("/"),
            "USER": unquote(u.username or ""),
            "PASSWORD": unquote(u.password or ""),
            "HOST": u.hostname or "",
            "PORT": u.port or "",
            "CONN_MAX_AGE": 60,
        }
    if u.scheme == "sqlite":
        return {"ENGINE": "django.db.backends.sqlite3", "NAME": BASE_DIR / (u.path.lstrip("/") or "db.sqlite3")}
    raise RuntimeError(f"DATABASE_URL non supportée : {u.scheme}")


# SQLite par défaut : suffisant pour un petit foyer et pour développer sans rien installer.
DATABASES = {"default": _database_from_url(env("DATABASE_URL", "sqlite:///db.sqlite3"))}

# Cache : Redis s'il est configuré (verrouillage de connexion partagé entre workers), sinon mémoire locale.
REDIS_URL = env("REDIS_URL", "")
if REDIS_URL:
    CACHES = {"default": {"BACKEND": "django.core.cache.backends.redis.RedisCache", "LOCATION": REDIS_URL}}

AUTH_USER_MODEL = "accounts.User"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 8}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# Anglais par défaut (priorité produit), français disponible.
LANGUAGE_CODE = "en"
LANGUAGES = [("en", "English"), ("fr", "Français")]
TIME_ZONE = env("DJANGO_TIME_ZONE", "Europe/Paris")
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
}
if DEBUG:
    STORAGES["staticfiles"] = {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"}

# Interface compilée (vite build) servie par Django en production : fichiers par WhiteNoise, routes par le repli SPA.
FRONTEND_DIST = Path(env("FRONTEND_DIST", str(BASE_DIR.parent / "frontend" / "dist")))
if FRONTEND_DIST.is_dir():
    WHITENOISE_ROOT = FRONTEND_DIST
WHITENOISE_MAX_AGE = 3600
WHITENOISE_MIMETYPES = {".webmanifest": "application/manifest+json"}


def _no_cache_for_the_service_worker(headers, path, url):
    """Le service worker et le manifeste doivent toujours être relus : c'est par eux qu'arrivent les mises à jour."""
    if url in ("/sw.js", "/manifest.webmanifest"):
        headers["Cache-Control"] = "no-cache"


WHITENOISE_ADD_HEADERS_FUNCTION = _no_cache_for_the_service_worker

# Photos envoyées (produits, recettes). En production : un volume persistant monté sur ce dossier.
MEDIA_ROOT = Path(env("MEDIA_ROOT", str(BASE_DIR / "media")))
MEDIA_URL = "/media/"
MEDIA_MAX_BYTES = int(env("MEDIA_MAX_BYTES", str(8 * 1024 * 1024)) or 8 * 1024 * 1024)

# Magasins proposés autour de l'utilisateur : ceux de la base commune et ceux d'OpenStreetMap (Overpass).
OVERPASS_URL = env("OVERPASS_URL", "https://overpass-api.de/api/interpreter") or ""
NOMINATIM_URL = env("NOMINATIM_URL", "https://nominatim.openstreetmap.org/search") or ""
STORES_NEARBY_RADIUS_KM = float(env("STORES_NEARBY_RADIUS_KM", "10") or 10)

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# ── Sécurité ──
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
SECURE_CONTENT_TYPE_NOSNIFF = True
if not DEBUG:
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")  # derrière Dokploy / Traefik
    SECURE_HSTS_SECONDS = 31536000

# ── Règles métier de l'instance ──
# Sans MULTI_HOUSEHOLD : un seul foyer. Le premier compte créé devient admin ; ensuite,
# on n'entre que par invitation, sauf si l'admin ouvre explicitement l'inscription.
# Avec MULTI_HOUSEHOLD : chacun s'inscrit, puis crée son foyer ou demande à en rejoindre un (code + accord d'un admin).
# Retirer la variable plus tard ne supprime rien : les foyers existants restent, on n'en crée simplement plus.
MULTI_HOUSEHOLD = env_bool("MULTI_HOUSEHOLD", False)
ALLOW_OPEN_SIGNUP = env_bool("ALLOW_OPEN_SIGNUP", False)
INVITATION_TTL_DAYS = int(env("INVITATION_TTL_DAYS", "7") or 7)

# Sources de produits interrogées dans cet ordre (toutes gratuites, aucune clé requise).
PRODUCT_PROVIDERS = env_list("PRODUCT_PROVIDERS", "openfoodfacts,openproductsfacts,upcitemdb")

# LLM facultatif pour commenter la suggestion de courses (vide : aucun). Rien n'en dépend.
LLM_PROVIDER = env("LLM_PROVIDER", "")
OLLAMA_URL = env("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = env("OLLAMA_MODEL", "llama3.2")
# Fournisseur compatible OpenAI (OVHcloud AI Endpoints par défaut), utilisé si LLM_API_KEY est renseignée.
LLM_API_URL = env("LLM_API_URL", "https://oai.endpoints.kepler.ai.cloud.ovh.net/v1")
LLM_API_KEY = env("LLM_API_KEY", "")
LLM_MODEL = env("LLM_MODEL", "gpt-oss-20b")
LLM_REASONING_EFFORT = env("LLM_REASONING_EFFORT", "low")
LLM_PRICE_INPUT = float(env("LLM_PRICE_INPUT", "0.04") or 0)
LLM_PRICE_OUTPUT = float(env("LLM_PRICE_OUTPUT", "0.15") or 0)

# Sources de recettes en ligne (gratuites, sans clé). Vide : recettes personnelles seulement.
RECIPE_PROVIDERS = env_list("RECIPE_PROVIDERS", "themealdb")

# Lecture des tickets : Tesseract en local par défaut. Le moteur doit être installé (langues fra et eng).
OCR_PROVIDER = env("OCR_PROVIDER", "tesseract")
TESSERACT_CMD = env("TESSERACT_CMD", "tesseract")
TESSERACT_LANG = env("TESSERACT_LANG", "fra+eng")
OCR_TIMEOUT_SECONDS = int(env("OCR_TIMEOUT_SECONDS", "60") or 60)
RECEIPT_MAX_BYTES = int(env("RECEIPT_MAX_BYTES", str(12 * 1024 * 1024)) or 12 * 1024 * 1024)

# E-mail (facultatif) : sans EMAIL_HOST, rien n'est envoyé et la réinitialisation passe par l'admin.
# En test, Mailpit attrape tout : EMAIL_HOST=mailpit, EMAIL_PORT=1025, EMAIL_USE_TLS=false.
EMAIL_HOST = env("EMAIL_HOST", "")
EMAIL_PORT = int(env("EMAIL_PORT", "587") or 587)
EMAIL_HOST_USER = env("EMAIL_HOST_USER", "")
EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", "")
EMAIL_USE_TLS = env_bool("EMAIL_USE_TLS", True)
EMAIL_TIMEOUT = int(env("EMAIL_TIMEOUT", "10") or 10)
# Adresse publique de l'application, pour les liens des e-mails (sinon : l'adresse de la requête).
PUBLIC_URL = (env("PUBLIC_URL", "") or "").rstrip("/")
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", "CaddieMagic <no-reply@localhost>")
EMAIL_BACKEND = env(
    "EMAIL_BACKEND",
    "django.core.mail.backends.smtp.EmailBackend" if EMAIL_HOST else "django.core.mail.backends.console.EmailBackend",
)
# Lien de réinitialisation envoyé par e-mail : seulement si un SMTP est configuré (ou forcé par cette variable).
PASSWORD_RESET_EMAIL_ENABLED = env_bool("PASSWORD_RESET_EMAIL_ENABLED", bool(EMAIL_HOST))
# Invitations, demandes d'adhésion… : envoyées par e-mail dès qu'un SMTP est configuré.
EMAIL_ENABLED = env_bool("EMAIL_ENABLED", bool(EMAIL_HOST))
PASSWORD_RESET_ADMIN_TTL_HOURS = int(env("PASSWORD_RESET_ADMIN_TTL_HOURS", "24") or 24)
PASSWORD_RESET_EMAIL_TTL_MINUTES = int(env("PASSWORD_RESET_EMAIL_TTL_MINUTES", "60") or 60)

# Notifications sur les téléphones (Web Push). Sans clés, les alertes restent dans l'application.
# Générer une paire : python manage.py vapid_keys
VAPID_PUBLIC_KEY = env("VAPID_PUBLIC_KEY", "")
VAPID_PRIVATE_KEY = env("VAPID_PRIVATE_KEY", "")
VAPID_SUBJECT = env("VAPID_SUBJECT", "mailto:no-reply@localhost")

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": env("LOG_LEVEL", "INFO")},
}
