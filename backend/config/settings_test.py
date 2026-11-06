"""Réglages des tests : mode debug, base SQLite en mémoire, hachage rapide."""

import os

os.environ.setdefault("DJANGO_DEBUG", "true")
os.environ["DATABASE_URL"] = "sqlite:///:memory:"
# Une vraie clé dans backend/.env ne doit jamais influencer les tests, ni être utilisée par eux.
os.environ["LLM_PROVIDER"] = ""
os.environ["LLM_API_KEY"] = ""

from .settings import *  # noqa: E402,F401,F403
from .settings import MIDDLEWARE  # noqa: E402

PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
MIDDLEWARE = [m for m in MIDDLEWARE if "whitenoise" not in m]
