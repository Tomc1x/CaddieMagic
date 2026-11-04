import json

import pytest
from django.core.cache import cache
from django.test import Client

from apps.accounts.models import Household, Invitation, Role, User

PWD = "correct-horse-battery-9"


@pytest.fixture(autouse=True)
def _clear_cache():
    cache.clear()


def api(client: Client, method: str, path: str, data: dict | None = None):
    kwargs = {"content_type": "application/json"}
    if data is not None:
        kwargs["data"] = json.dumps(data)
    return getattr(client, method)(f"/api{path}", **kwargs)


@pytest.fixture
def client():
    c = Client()
    c.cookies["csrftoken"] = "test"  # les routes publiques exigent le cookie CSRF
    return c


@pytest.fixture
def admin(client):
    r = api(client, "post", "/auth/signup", {"name": "Alex", "email": "alex@example.com", "password": PWD})
    assert r.status_code == 201
    return User.objects.get(email="alex@example.com")


def make_member(email="sam@example.com", role=Role.MEMBER):
    return User.objects.create_user(email, PWD, name=email.split("@")[0], household=Household.get_solo(), role=role)


def login_as(email: str) -> Client:
    c = Client()
    c.cookies["csrftoken"] = "test"
    assert api(c, "post", "/auth/login", {"email": email, "password": PWD}).status_code == 200
    return c


# ───────── Amorçage et inscription ─────────
@pytest.mark.django_db
def test_status_before_and_after_bootstrap(client):
    assert api(client, "get", "/auth/status").json() == {"initialized": False, "open_signup": False}
    api(client, "post", "/auth/signup", {"name": "Alex", "email": "alex@example.com", "password": PWD})
    assert api(client, "get", "/auth/status").json()["initialized"] is True


@pytest.mark.django_db
def test_first_signup_creates_household_and_admin(client):
    r = api(client, "post", "/auth/signup", {"name": "Alex", "email": "Alex@Example.com", "password": PWD, "language": "fr"})
    assert r.status_code == 201
    body = r.json()
    assert body["role"] == "admin" and body["language"] == "fr" and body["email"] == "alex@example.com"
    assert Household.objects.count() == 1
    assert api(client, "get", "/me").json()["email"] == "alex@example.com"  # session ouverte


@pytest.mark.django_db
def test_second_signup_without_invitation_is_refused(client, admin):
    r = api(Client(), "post", "/auth/signup", {"name": "Eve", "email": "eve@example.com", "password": PWD})
    assert r.status_code in (403, 401)  # pas de cookie CSRF -> refusé aussi ; avec cookie ci-dessous
    c = Client()
    c.cookies["csrftoken"] = "test"
    r = api(c, "post", "/auth/signup", {"name": "Eve", "email": "eve@example.com", "password": PWD})
    assert r.status_code == 403
    assert not User.objects.filter(email="eve@example.com").exists()


@pytest.mark.django_db
def test_open_signup_when_enabled(client, admin, settings):
    settings.ALLOW_OPEN_SIGNUP = True
    c = Client()
    c.cookies["csrftoken"] = "test"
    r = api(c, "post", "/auth/signup", {"name": "Eve", "email": "eve@example.com", "password": PWD})
    assert r.status_code == 201 and r.json()["role"] == "member"


@pytest.mark.django_db
def test_weak_password_and_duplicate_email(client, admin):
    c = Client()
    c.cookies["csrftoken"] = "test"
    assert api(c, "post", "/auth/signup", {"name": "X", "email": "alex@example.com", "password": PWD}).status_code == 409
    fresh = Client()
    fresh.cookies["csrftoken"] = "test"
    User.objects.all().delete()
    Household.objects.all().delete()
    assert api(fresh, "post", "/auth/signup", {"name": "X", "email": "x@example.com", "password": "12345678"}).status_code == 422
    assert api(fresh, "post", "/auth/signup", {"name": "X", "email": "not-an-email", "password": PWD}).status_code == 422


@pytest.mark.django_db
def test_signup_requires_csrf_cookie():
    r = api(Client(), "post", "/auth/signup", {"name": "A", "email": "a@example.com", "password": PWD})
    assert r.status_code == 401
    assert User.objects.count() == 0


# ───────── Invitations ─────────
@pytest.mark.django_db
def test_invitation_flow(client, admin):
    r = api(client, "post", "/household/invitations", {"email": "Sam@Example.com", "role": "member"})
    assert r.status_code == 201
    token = r.json()["token"]
    assert Invitation.objects.get().token_hash != token  # jamais stocké en clair

    c = Client()
    c.cookies["csrftoken"] = "test"
    bad = api(c, "post", "/auth/signup", {"name": "Sam", "email": "other@example.com", "password": PWD, "invite_token": token})
    assert bad.status_code == 403  # l'invitation est liée à l'e-mail
    ok = api(c, "post", "/auth/signup", {"name": "Sam", "email": "sam@example.com", "password": PWD, "invite_token": token})
    assert ok.status_code == 201 and ok.json()["role"] == "member"
    assert Invitation.objects.get().accepted_at is not None

    again = Client()
    again.cookies["csrftoken"] = "test"
    reuse = api(again, "post", "/auth/signup", {"name": "Sam2", "email": "sam@example.com", "password": PWD, "invite_token": token})
    assert reuse.status_code in (403, 409)


@pytest.mark.django_db
def test_invitation_expiry(client, admin):
    from datetime import timedelta

    from django.utils import timezone

    token = api(client, "post", "/household/invitations", {"email": "sam@example.com"}).json()["token"]
    Invitation.objects.update(expires_at=timezone.now() - timedelta(minutes=1))
    c = Client()
    c.cookies["csrftoken"] = "test"
    r = api(c, "post", "/auth/signup", {"name": "Sam", "email": "sam@example.com", "password": PWD, "invite_token": token})
    assert r.status_code == 403


@pytest.mark.django_db
def test_member_cannot_manage_invitations(admin):
    make_member()
    sam = login_as("sam@example.com")
    assert api(sam, "post", "/household/invitations", {"email": "z@example.com"}).status_code == 403
    assert api(sam, "get", "/household/invitations").status_code == 403


@pytest.mark.django_db
def test_revoke_invitation(client, admin):
    inv_id = api(client, "post", "/household/invitations", {"email": "sam@example.com"}).json()["id"]
    assert api(client, "delete", f"/household/invitations/{inv_id}").status_code == 204
    assert api(client, "get", "/household/invitations").json() == []
    assert api(client, "delete", f"/household/invitations/{inv_id}").status_code == 404


# ───────── Connexion ─────────
@pytest.mark.django_db
def test_login_logout(admin):
    c = Client()
    c.cookies["csrftoken"] = "test"
    assert api(c, "post", "/auth/login", {"email": "alex@example.com", "password": "wrong"}).status_code == 401
    assert api(c, "post", "/auth/login", {"email": "ALEX@example.com", "password": PWD}).status_code == 200
    assert api(c, "get", "/me").status_code == 200
    assert api(c, "post", "/auth/logout").status_code == 200
    assert api(c, "get", "/me").status_code == 401


@pytest.mark.django_db
def test_login_lockout_after_repeated_failures(admin):
    c = Client()
    c.cookies["csrftoken"] = "test"
    for _ in range(5):
        assert api(c, "post", "/auth/login", {"email": "alex@example.com", "password": "nope"}).status_code == 401
    assert api(c, "post", "/auth/login", {"email": "alex@example.com", "password": PWD}).status_code == 429


@pytest.mark.django_db
def test_endpoints_require_authentication():
    c = Client()
    for path in ("/me", "/household", "/household/members"):
        assert api(c, "get", path).status_code == 401


# ───────── Profil ─────────
@pytest.mark.django_db
def test_update_profile_and_password(client, admin):
    assert api(client, "patch", "/me", {"name": "Alexandre", "language": "fr"}).json()["language"] == "fr"
    assert api(client, "patch", "/me", {"language": "de"}).status_code == 422
    assert api(client, "post", "/me/password", {"current": "bad", "new": "another-long-pass-7"}).status_code == 403
    assert api(client, "post", "/me/password", {"current": PWD, "new": "123"}).status_code == 422
    assert api(client, "post", "/me/password", {"current": PWD, "new": "another-long-pass-7"}).status_code == 200
    assert api(client, "get", "/me").status_code == 200  # session conservée
    assert User.objects.get(email="alex@example.com").check_password("another-long-pass-7")


# ───────── Foyer et membres ─────────
@pytest.mark.django_db
def test_household_update_admin_only(client, admin):
    assert api(client, "put", "/household", {"name": "The Martins", "people_count": 3}).json()["name"] == "The Martins"
    assert api(client, "put", "/household", {"name": "  ", "people_count": 3}).status_code == 422
    make_member()
    sam = login_as("sam@example.com")
    assert api(sam, "get", "/household").json()["name"] == "The Martins"
    assert api(sam, "put", "/household", {"name": "Hacked"}).status_code == 403


@pytest.mark.django_db
def test_members_list_marks_current_user(client, admin):
    make_member()
    members = api(client, "get", "/household/members").json()
    assert {m["email"]: m["is_you"] for m in members} == {"alex@example.com": True, "sam@example.com": False}


@pytest.mark.django_db
def test_role_changes_and_last_admin_protection(client, admin):
    sam = make_member()
    assert api(client, "patch", f"/household/members/{sam.id}", {"role": "admin"}).json()["role"] == "admin"
    assert api(client, "patch", f"/household/members/{admin.id}", {"role": "member"}).status_code == 200  # il reste Sam
    sam_client = login_as("sam@example.com")
    assert api(sam_client, "patch", f"/household/members/{sam.id}", {"role": "member"}).status_code == 409  # dernier admin
    assert api(sam_client, "patch", f"/household/members/{sam.id}", {"role": "boss"}).status_code == 422


@pytest.mark.django_db
def test_remove_member_rules(client, admin):
    sam = make_member()
    assert api(client, "delete", f"/household/members/{admin.id}").status_code == 409  # soi-même
    sam_client = login_as("sam@example.com")
    assert api(sam_client, "delete", f"/household/members/{admin.id}").status_code == 403  # pas admin
    assert api(client, "delete", f"/household/members/{sam.id}").status_code == 204
    assert not User.objects.filter(id=sam.id).exists()
    assert api(client, "delete", "/household/members/9999").status_code == 404


@pytest.mark.django_db
def test_only_one_household_per_instance(admin):
    from django.core.exceptions import ValidationError

    with pytest.raises(ValidationError):
        Household.objects.create(name="Second")


@pytest.mark.django_db
def test_health_is_public():
    assert api(Client(), "get", "/health").json() == {"status": "ok"}


@pytest.mark.django_db
def test_csrf_token_is_really_verified_on_login(admin):
    """Avec le contrôle CSRF actif : cookie seul = refusé ; cookie + en-tête identiques = accepté."""
    c = Client(enforce_csrf_checks=True)
    c.get("/api/auth/csrf")  # pose le cookie
    body = json.dumps({"email": "alex@example.com", "password": PWD})
    no_header = c.post("/api/auth/login", data=body, content_type="application/json")
    assert no_header.status_code == 403
    ok = c.post("/api/auth/login", data=body, content_type="application/json", HTTP_X_CSRFTOKEN=c.cookies["csrftoken"].value)
    assert ok.status_code == 200, (ok.status_code, ok.content)
    # Une écriture authentifiée est aussi protégée
    nope = c.put("/api/household", data=json.dumps({"name": "X"}), content_type="application/json")
    assert nope.status_code == 403
