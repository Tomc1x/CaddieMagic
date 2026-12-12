"""Fixtures communes : un foyer avec un admin et un membre, déjà connectés."""

import json

import pytest
from django.core.cache import cache
from django.test import Client

from apps.accounts.models import Household, Role, User

PASSWORD = "correct-horse-battery-9"


@pytest.fixture(autouse=True)
def _fresh_cache():
    cache.clear()


class ApiClient(Client):
    """Client de test qui parle JSON : `c.get_json(path)`, `c.post_json(path, data)`…"""

    def call(self, method: str, path: str, data=None, **extra):
        kwargs = {"content_type": "application/json", **extra}
        if data is not None:
            kwargs["data"] = json.dumps(data)
        return getattr(self, method)(f"/api{path}", **kwargs)

    def get_json(self, path, **params):
        return self.get(f"/api{path}", params)

    def post_json(self, path, data=None):
        return self.call("post", path, data)

    def put_json(self, path, data=None):
        return self.call("put", path, data)

    def delete_json(self, path):
        return self.call("delete", path)


def _logged_in(user: User) -> ApiClient:
    c = ApiClient()
    c.force_login(user)
    return c


@pytest.fixture
def household(db):
    return Household.objects.create(name="The Martins", people_count=3, onboarded=True)


@pytest.fixture
def admin_user(household):
    return User.objects.create_user("alex@example.com", PASSWORD, name="Alex", household=household, role=Role.ADMIN)


@pytest.fixture
def member_user(household):
    return User.objects.create_user("sam@example.com", PASSWORD, name="Sam", household=household, role=Role.MEMBER)


@pytest.fixture
def admin(admin_user) -> ApiClient:
    return _logged_in(admin_user)


@pytest.fixture
def member(member_user) -> ApiClient:
    return _logged_in(member_user)


@pytest.fixture
def anon() -> ApiClient:
    return ApiClient()


@pytest.fixture
def public() -> ApiClient:
    """Visiteur non connecté, avec le cookie CSRF (routes publiques : connexion, réinitialisation…)."""
    c = ApiClient()
    c.cookies["csrftoken"] = "test"
    return c
