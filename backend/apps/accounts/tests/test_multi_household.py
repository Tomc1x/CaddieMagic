"""Mode multi-foyer : chacun crée son foyer ou demande à en rejoindre un ; les données restent cloisonnées."""

from datetime import date

import pytest
from django.core import mail

from apps.accounts.models import Household, JoinRequest, Role, User
from apps.core.testing import make_store
from conftest import PASSWORD, ApiClient

SIGNUP = {"name": "Kim", "email": "kim@example.com", "password": PASSWORD}


@pytest.fixture
def multi(settings):
    settings.MULTI_HOUSEHOLD = True
    settings.EMAIL_ENABLED = True
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    return settings


def _client(user: User) -> ApiClient:
    c = ApiClient()
    c.force_login(user)
    return c


def _loner(email="kim@example.com") -> ApiClient:
    return _client(User.objects.create_user(email, PASSWORD, name=email.split("@")[0]))


@pytest.mark.django_db
class TestSignup:
    def test_signup_is_open_and_gives_an_account_without_household(self, multi, public):
        status = public.get_json("/auth/status").json()
        assert status["multi_household"] is True and status["open_signup"] is True
        r = public.post_json("/auth/signup", SIGNUP)
        assert r.status_code == 201 and r.json()["household_id"] is None
        assert Household.objects.count() == 0

    def test_without_household_the_data_routes_are_refused(self, multi):
        c = _loner()
        assert c.get_json("/me").status_code == 200
        r = c.get_json("/lists")
        assert r.status_code == 403 and r.json()["detail"] == "No household."

    def test_an_invitation_still_joins_directly(self, multi, admin, public):
        token = admin.post_json("/household/invitations", {"email": "kim@example.com"}).json()["token"]
        r = public.post_json("/auth/signup", {**SIGNUP, "invite_token": token})
        assert r.json()["household_id"] == Household.objects.get().id


@pytest.mark.django_db
class TestCreate:
    def test_creates_and_becomes_admin(self, multi):
        c = _loner()
        r = c.post_json("/households", {"name": "Chez Kim", "people_count": 2})
        assert r.status_code == 201 and r.json()["name"] == "Chez Kim" and r.json()["join_code"]
        kim = User.objects.get(email="kim@example.com")
        assert kim.household.name == "Chez Kim" and kim.role == Role.ADMIN

    def test_several_households_can_coexist(self, multi, household):
        assert _loner().post_json("/households", {"name": "Deux"}).status_code == 201
        assert Household.objects.count() == 2

    def test_one_household_per_account(self, multi, admin):
        assert admin.post_json("/households", {"name": "Encore"}).status_code == 409

    def test_turning_the_mode_off_keeps_households_but_creates_none(self, settings, household):
        settings.MULTI_HOUSEHOLD = True
        assert _loner("a@example.com").post_json("/households", {"name": "A"}).status_code == 201
        settings.MULTI_HOUSEHOLD = False
        assert _loner("b@example.com").post_json("/households", {"name": "B"}).status_code == 403
        assert Household.objects.count() == 2


@pytest.mark.django_db
class TestJoin:
    def test_request_accept_and_emails(self, multi, admin, household):
        c = _loner()
        code = household.join_code.lower().replace("-", " ")  # saisi à la main, sans tiret ni majuscules
        r = c.post_json("/households/join", {"code": code})
        assert r.status_code == 201 and r.json()["household_name"] == household.name
        assert c.get_json("/households/join").json()["status"] == "pending"
        assert [m.to for m in mail.outbox] == [["alex@example.com"]] and "kim" in mail.outbox[0].subject.lower()

        rows = admin.get_json("/household/join-requests").json()
        assert [x["email"] for x in rows] == ["kim@example.com"]
        assert admin.post_json(f"/household/join-requests/{rows[0]['id']}", {"accept": True}).status_code == 200
        kim = User.objects.get(email="kim@example.com")
        assert kim.household_id == household.id and kim.role == Role.MEMBER
        assert mail.outbox[-1].to == ["kim@example.com"]
        assert c.get_json("/lists").status_code == 200

    def test_refuse(self, multi, admin, household):
        c = _loner()
        c.post_json("/households/join", {"code": household.join_code})
        req = JoinRequest.objects.get()
        admin.post_json(f"/household/join-requests/{req.id}", {"accept": False})
        assert User.objects.get(email="kim@example.com").household_id is None
        assert c.get_json("/households/join").status_code == 404

    def test_unknown_code(self, multi, household):
        assert _loner().post_json("/households/join", {"code": "ZZZ-ZZZ"}).status_code == 404

    def test_members_never_see_the_code_nor_the_requests(self, multi, member, household):
        assert member.get_json("/household").json()["join_code"] is None
        assert member.get_json("/household/join-requests").status_code == 403

    def test_a_new_code_retires_the_old_one(self, multi, admin, household):
        old = household.join_code
        new = admin.post_json("/household/join-code").json()["join_code"]
        assert new != old
        assert _loner().post_json("/households/join", {"code": old}).status_code == 404

    def test_an_admin_of_another_household_cannot_decide(self, multi, household):
        _loner().post_json("/households/join", {"code": household.join_code})
        other = _loner("boss@example.com")
        other.post_json("/households", {"name": "Autre"})
        req = JoinRequest.objects.get()
        assert other.post_json(f"/household/join-requests/{req.id}", {"accept": True}).status_code == 404

    def test_removing_a_member_frees_the_account(self, multi, admin, member_user):
        assert admin.delete_json(f"/household/members/{member_user.id}").status_code == 204
        member_user.refresh_from_db()
        assert member_user.household_id is None


@pytest.mark.django_db
def test_invitation_is_emailed_when_smtp_is_configured(settings, admin):
    settings.EMAIL_ENABLED = True
    settings.EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
    settings.PUBLIC_URL = "https://caddie.example.com"
    r = admin.post_json("/household/invitations", {"email": "new@example.com"})
    assert r.json()["emailed"] is True
    assert mail.outbox[0].to == ["new@example.com"]
    assert f"https://caddie.example.com/signup?invite={r.json()['token']}" in mail.outbox[0].body


@pytest.mark.django_db
def test_no_email_without_smtp(settings, admin):
    settings.EMAIL_ENABLED = False
    assert admin.post_json("/household/invitations", {"email": "new@example.com"}).json()["emailed"] is False


@pytest.mark.django_db
class TestIsolation:
    """Deux foyers sur la même instance : rien de privé ne passe de l'un à l'autre."""

    @pytest.fixture
    def neighbour(self, multi, household):
        c = _loner("neighbour@example.com")
        c.post_json("/households", {"name": "Voisins"})
        return c

    def test_lists(self, member, neighbour):
        lid = member.post_json("/lists", {"name": "Courses"}).json()["id"]
        assert neighbour.get_json("/lists").json() == []
        assert neighbour.get_json(f"/lists/{lid}").status_code == 404
        assert neighbour.post_json(f"/lists/{lid}/items", {"label": "Pain"}).status_code == 404
        assert neighbour.delete_json(f"/lists/{lid}").status_code == 404

    def test_stock(self, member, neighbour):
        pid = member.post_json("/products", {"name": "Lait", "brand": "", "quantity": 1, "unit": "L"}).json()["id"]
        sid = member.post_json("/stock", {"product_id": pid}).json()["id"]
        assert neighbour.get_json("/stock").json() == []
        assert neighbour.get_json(f"/stock/{sid}").status_code == 404
        assert neighbour.get_json("/stock/summary").json()["total"] == 0
        # le produit, lui, est commun
        assert neighbour.get_json(f"/products/{pid}").status_code == 200

    def test_stores_are_shared_but_my_stores_and_favorites_are_not(self, member, neighbour):
        sid = member.post_json("/stores", {"name": "Nord", "favorite": True, "default_aisles": False}).json()["id"]
        assert neighbour.get_json("/stores").json() == []
        found = neighbour.get_json("/stores/directory", q="nor").json()
        assert [s["id"] for s in found] == [sid] and found[0]["favorite"] is False
        assert neighbour.post_json(f"/stores/{sid}/follow").status_code == 201
        assert [s["favorite"] for s in neighbour.get_json("/stores").json()] == [False]
        assert [s["favorite"] for s in member.get_json("/stores").json()] == [True]

    def test_planner_spending_and_habits(self, member, neighbour, household):
        day = date.today().isoformat()
        assert member.put_json(f"/planner/{day}/evening", {"label": "Pizza", "people": 2}).status_code == 200
        assert neighbour.get_json("/planner").json()["slots"] == []
        assert neighbour.put_json(f"/planner/{day}/evening", {"label": "Soupe", "people": 2}).status_code == 200  # même case, autre foyer
        member.put_json("/spending/budget", {"amount": 400})
        assert neighbour.get_json("/spending").json()["budget"] is None

    def test_personal_recipes(self, member, neighbour):
        payload = {"name": "Tarte de mamie", "ingredients": [{"name": "Farine"}]}
        rid = member.post_json("/recipes", payload).json()["id"]
        assert neighbour.get_json(f"/recipes/{rid}").status_code == 404
        assert all(r["id"] != rid for r in neighbour.get_json("/recipes").json())

    def test_utensils_owned_per_household(self, member, neighbour):
        u = member.post_json("/utensils", {"name": "Plancha"}).json()
        theirs = {x["name"]: x["owned"] for x in neighbour.get_json("/utensils").json()}
        assert theirs["Plancha"] is False and u["owned"] is True

    def test_integration_tokens(self, admin, neighbour):
        mine = admin.post_json("/integrations/token").json()["token"]
        admin.put_json("/integrations", {"n8n_enabled": False, "mcp_enabled": True, "ics_enabled": False})
        lid = neighbour.post_json("/lists", {"name": "Leur liste"}).json()["id"]
        bearer = ApiClient()
        r = bearer.call("post", "/hooks/list-items", {"label": "Pain", "list_id": lid}, HTTP_AUTHORIZATION=f"Bearer {mine}")
        assert r.status_code == 404  # le jeton d'un foyer n'atteint pas les listes d'un autre

    def test_shared_prices_without_leaking_spending(self, member, neighbour):
        pid = member.post_json("/products", {"name": "Riz", "brand": "", "quantity": 1, "unit": "kg"}).json()["id"]
        store = make_store(name="Commun")
        member.post_json(f"/products/{pid}/prices", {"store_id": store.id, "price": 2.5})
        prices = neighbour.get_json(f"/products/{pid}/prices").json()
        assert [p["price"] for p in prices] == [2.5] and prices[0]["can_delete"] is False
