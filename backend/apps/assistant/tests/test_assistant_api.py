from datetime import date, timedelta
from decimal import Decimal

import pytest

from apps.accounts.models import Household
from apps.assistant import llm, webhooks
from apps.assistant.models import Integration, PlannedTrip
from apps.catalog.models import PriceReading, Product
from apps.core.testing import home, make_store
from apps.inventory.models import Reason, StockItem, StockMovement
from apps.receipts.models import Receipt
from apps.recipes.models import MealSlot, Recipe, RecipeIngredient
from apps.shopping.models import ListItem, ShoppingList

pytestmark = pytest.mark.django_db
TODAY = date.today()


def product(name, **over):
    return Product.objects.create(name=name, quantity=Decimal("1"), unit="pc", **over)


def stock(p, qty=1, minimum=0, expires=None):
    return StockItem.objects.create(household=home(), product=p, quantity=Decimal(str(qty)), min_quantity=Decimal(str(minimum)), expires_on=expires)


def weekday_name(d):
    return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][d.weekday()]


def habits(household, days):
    household.habits = {"meals_home": {"morning": True, "noon": True, "evening": True}, "shopping_days": days, "portions": 1}
    household.save()


class TestAlerts:
    def test_requires_authentication(self, anon):
        assert anon.get_json("/alerts").status_code == 401

    def test_expiry_low_stock_and_receipts_to_check(self, member, member_user):
        stock(product("Milk"), expires=TODAY - timedelta(days=1))
        stock(product("Yogurt"), expires=TODAY + timedelta(days=2))
        stock(product("Eggs"), qty=1, minimum=3)
        Receipt.objects.create(household=home(), purchased_on=TODAY)
        rows = member.get_json("/alerts").json()
        kinds = {(a["kind"], a["name"]) for a in rows}
        assert {("expired", "Milk"), ("expiring", "Yogurt"), ("low", "Eggs"), ("receipt", "")} == kinds
        assert next(a for a in rows if a["kind"] == "low")["link"].startswith("/stock/")

    def test_notable_price_changes(self, member):
        p, q = product("Pasta"), product("Stable")
        stock(p), stock(q)  # les prix sont communs : seuls les produits suivis par le foyer donnent une alerte
        s = make_store(name="Nord")
        for product_, old, new in ((p, "1.00", "1.30"), (q, "2.00", "2.05")):
            PriceReading.objects.create(product=product_, store=s, price=Decimal(old), observed_on=TODAY - timedelta(days=9))
            PriceReading.objects.create(product=product_, store=s, price=Decimal(new), observed_on=TODAY - timedelta(days=1))
        rows = [a for a in member.get_json("/alerts").json() if a["kind"] == "price"]
        assert len(rows) == 1 and (rows[0]["name"], rows[0]["pct"], rows[0]["store"]) == ("Pasta", 30, "Nord")

    def test_an_upcoming_trip(self, member):
        lst = ShoppingList.objects.create(household=home(), name="Next")
        PlannedTrip.objects.create(household=home(), day=TODAY + timedelta(days=1), list=lst)
        PlannedTrip.objects.create(household=home(), day=TODAY + timedelta(days=9))
        rows = [a for a in member.get_json("/alerts").json() if a["kind"] == "trip"]
        assert len(rows) == 1 and rows[0]["link"] == f"/lists/{lst.id}"

    def test_settings_filter_the_alerts(self, member):
        stock(product("Eggs"), qty=1, minimum=3)
        prefs = member.get_json("/alerts/settings").json()
        assert prefs == {"expiry": True, "low": True, "price": True, "trip": True}
        member.put_json("/alerts/settings", {**prefs, "low": False})
        assert member.get_json("/alerts").json() == []


class TestNextTrip:
    def test_nothing_to_buy(self, member):
        assert member.get_json("/next-trip").json()["items"] == []

    def test_proposes_low_stock_and_planned_meals_on_the_usual_day(self, member, household):
        target = TODAY + timedelta(days=3)
        habits(household, [weekday_name(target)])
        stock(product("Eggs"), qty=1, minimum=3)
        r = Recipe.objects.create(name="Soup", servings=2)
        RecipeIngredient.objects.create(recipe=r, name="Basil")
        MealSlot.objects.create(household=home(), day=TODAY + timedelta(days=2), meal="evening", recipe=r, people=2)
        b = member.get_json("/next-trip").json()
        assert b["date"] == target.isoformat()
        assert {(i["name"], i["reason"]) for i in b["items"]} == {("Eggs", "low"), ("Basil", "planner")}
        assert {x["code"] for x in b["reasons"]} >= {"low", "planner", "habit"}

    def test_real_consumption_predicts_what_will_run_out(self, member):
        item = stock(product("Coffee"), qty=2)
        for days in (1, 5, 9, 13, 17, 21):
            m = StockMovement.objects.create(item=item, delta=Decimal("-1"), reason=Reason.USED)
            StockMovement.objects.filter(id=m.id).update(created_at=m.created_at - timedelta(days=days))
        b = member.get_json("/next-trip").json()
        assert [(i["name"], i["reason"]) for i in b["items"]] == [("Coffee", "runout")]

    def test_skips_what_is_already_on_an_active_list(self, member):
        p = product("Eggs")
        stock(p, qty=1, minimum=3)
        ListItem.objects.create(list=ShoppingList.objects.create(household=home(), name="L"), product=p, label="Eggs")
        assert member.get_json("/next-trip").json()["items"] == []

    def test_picks_the_cheapest_store_and_the_saving(self, member):
        p = product("Eggs")
        stock(p, qty=1, minimum=2)
        cheap, dear = make_store(name="Cheap"), make_store(name="Dear")
        PriceReading.objects.create(product=p, store=cheap, price=Decimal("2.00"))
        PriceReading.objects.create(product=p, store=dear, price=Decimal("3.50"))
        b = member.get_json("/next-trip").json()
        assert (b["store_id"], b["store_name"], b["total"], b["saving"]) == (cheap.id, "Cheap", 2.0, 1.5)

    def test_another_day(self, member, household):
        first = TODAY + timedelta(days=1)
        habits(household, [weekday_name(first)])
        stock(product("Eggs"), qty=1, minimum=3)
        b = member.get_json("/next-trip", after=first.isoformat()).json()
        assert b["date"] == (first + timedelta(days=7)).isoformat()

    def test_accept_creates_the_list_and_the_trip(self, member):
        stock(product("Eggs"), qty=1, minimum=4)
        s = make_store(name="Nord")
        PriceReading.objects.create(product=Product.objects.get(), store=s, price=Decimal("2"))
        r = member.post_json("/next-trip/accept", {"name": "Next trip"})
        assert r.status_code == 201
        lst = ShoppingList.objects.get(id=r.json()["list_id"])
        assert lst.name == "Next trip" and lst.store == s
        assert lst.items.get().quantity == 3
        assert PlannedTrip.objects.get().list == lst

    def test_accept_without_anything_to_buy(self, member):
        assert member.post_json("/next-trip/accept", {"name": "x"}).status_code == 409


class TestAdvice:
    def test_no_llm_by_default(self, member):
        assert member.get_json("/next-trip").json()["advice_available"] is False
        assert member.post_json("/next-trip/advice").status_code == 404

    def test_uses_the_configured_llm(self, member, settings, monkeypatch):
        class Fake:
            def complete(self, prompt):
                assert "Eggs" in prompt
                return "Go on Saturday."

        settings.LLM_PROVIDER = "fake"
        monkeypatch.setitem(llm.PROVIDERS, "fake", Fake)
        stock(product("Eggs"), qty=1, minimum=3)
        assert member.get_json("/next-trip").json()["advice_available"] is True
        assert member.post_json("/next-trip/advice").json() == {"text": "Go on Saturday."}

    def test_a_failing_llm_is_reported_not_fatal(self, member, settings, monkeypatch):
        class Down:
            def complete(self, prompt):
                raise llm.LlmError("down")

        settings.LLM_PROVIDER = "fake"
        monkeypatch.setitem(llm.PROVIDERS, "fake", Down)
        assert member.post_json("/next-trip/advice").status_code == 503


class TestIntegrations:
    def test_admin_only(self, member):
        assert member.get_json("/integrations").status_code == 403

    def test_defaults_show_the_real_sources(self, admin):
        b = admin.get_json("/integrations").json()
        assert b["product_sources"][0] == "openfoodfacts" and b["recipe_sources"] == ["themealdb"]
        assert (b["n8n_enabled"], b["mcp_enabled"], b["ics_enabled"], b["has_token"], b["llm"]) == (False, False, False, False, "")

    def test_enabling_the_calendar_creates_a_private_address(self, admin):
        b = admin.put_json("/integrations", {"n8n_enabled": False, "n8n_url": "", "mcp_enabled": False, "ics_enabled": True}).json()
        assert b["ics_url"].startswith("/api/calendar.ics?token=") and len(b["ics_url"]) > 50

    def test_enabling_n8n_needs_a_valid_address(self, admin):
        payload = {"n8n_enabled": True, "n8n_url": "not a url", "mcp_enabled": False, "ics_enabled": False}
        assert admin.put_json("/integrations", payload).status_code == 422

    def test_the_token_is_shown_once_and_stored_hashed(self, admin):
        token = admin.post_json("/integrations/token").json()["token"]
        i = Integration.of(home())
        assert len(token) > 30 and token not in i.api_token_hash
        assert admin.get_json("/integrations").json()["has_token"] is True


class TestCalendar:
    def enable(self):
        i = Integration.of(home())
        i.ics_enabled, i.ics_token = True, "secret"
        i.save()

    def test_refuses_without_the_right_token(self, anon, household):
        self.enable()
        assert anon.get("/api/calendar.ics", {"token": "nope"}).status_code == 404
        assert anon.get("/api/calendar.ics").status_code == 404

    def test_disabled(self, anon, household):
        i = Integration.of(home())
        i.ics_token = "secret"
        i.save()
        assert anon.get("/api/calendar.ics", {"token": "secret"}).status_code == 404

    def test_lists_meals_and_trips(self, anon, household):
        self.enable()
        day = TODAY + timedelta(days=1)
        MealSlot.objects.create(household=home(), day=day, meal="evening", label="Pizza, salad; home", people=2)
        PlannedTrip.objects.create(household=home(), day=day, store=make_store(name="Nord"))
        r = anon.get("/api/calendar.ics", {"token": "secret"})
        text = r.content.decode()
        assert r["Content-Type"].startswith("text/calendar")
        assert text.startswith("BEGIN:VCALENDAR\r\n") and text.rstrip().endswith("END:VCALENDAR")
        assert "SUMMARY:Pizza\\, salad\\; home" in text and f"DTSTART:{day:%Y%m%d}T190000" in text
        assert "SUMMARY:Shopping: Nord" in text and f"DTSTART;VALUE=DATE:{day:%Y%m%d}" in text


class TestWebhooks:
    @pytest.fixture
    def sent(self, monkeypatch):
        calls = []
        monkeypatch.setattr(webhooks, "_dispatch", lambda url, body: calls.append((url, body)))
        i = Integration.of(home())
        i.n8n_enabled, i.n8n_url = True, "https://n8n.example.com/webhook/x"
        i.save()
        return calls

    def test_going_below_the_threshold_notifies_once(self, member, sent):
        it = stock(product("Eggs"), qty=4, minimum=2)
        member.post_json(f"/stock/{it.id}/adjust", {"delta": -1})
        assert sent == []
        member.post_json(f"/stock/{it.id}/adjust", {"delta": -1})
        assert sent[0][1]["event"] == "low_stock" and sent[0][1]["data"]["name"] == "Eggs"
        member.post_json(f"/stock/{it.id}/adjust", {"delta": -1})
        assert len(sent) == 1

    def test_nothing_is_sent_when_disabled(self, member, sent):
        Integration.objects.update(n8n_enabled=False)
        it = stock(product("Eggs"), qty=3, minimum=2)
        member.post_json(f"/stock/{it.id}/adjust", {"delta": -1})
        assert sent == []

    def test_accepting_a_trip_notifies(self, member, sent):
        stock(product("Eggs"), qty=1, minimum=4)
        member.post_json("/next-trip/accept", {"name": "Next"})
        assert sent[0][1]["event"] == "trip_planned"


def bearer(client, token):
    return {"HTTP_AUTHORIZATION": f"Bearer {token}"}


class TestApiToken:
    @pytest.fixture
    def token(self, admin):
        t = admin.post_json("/integrations/token").json()["token"]
        Integration.objects.update(mcp_enabled=True)
        return t

    def test_incoming_item_goes_to_the_latest_list(self, anon, token):
        lst = ShoppingList.objects.create(household=home(), name="L")
        r = anon.call("post", "/hooks/list-items", {"label": "Bread"}, **bearer(anon, token))
        assert r.status_code == 201 and lst.items.get().label == "Bread"

    def test_incoming_needs_the_token(self, anon, token):
        assert anon.call("post", "/hooks/list-items", {"label": "x"}, **bearer(anon, "bad")).status_code == 401

    def rpc(self, client, token, method, params=None, id_=1):
        return client.call("post", "/mcp", {"jsonrpc": "2.0", "id": id_, "method": method, "params": params or {}}, **bearer(client, token))

    def test_mcp_handshake_and_tools(self, anon, token):
        init = self.rpc(anon, token, "initialize", {"protocolVersion": "2025-06-18"}).json()["result"]
        assert init["protocolVersion"] == "2025-06-18" and init["serverInfo"]["name"] == "caddiemagic" and "tools" in init["capabilities"]
        names = {t["name"] for t in self.rpc(anon, token, "tools/list").json()["result"]["tools"]}
        assert {"get_stock", "get_lists", "get_list", "add_to_list", "get_meal_plan", "suggest_next_trip"} == names

    def test_notifications_get_no_body(self, anon, token):
        r = anon.call("post", "/mcp", {"jsonrpc": "2.0", "method": "notifications/initialized"}, **bearer(anon, token))
        assert r.status_code == 202

    def test_mcp_reads_stock_and_writes_to_a_list(self, anon, token):
        stock(product("Eggs"), qty=2)
        lst = ShoppingList.objects.create(household=home(), name="L")
        text = self.rpc(anon, token, "tools/call", {"name": "get_stock", "arguments": {}}).json()["result"]["content"][0]["text"]
        assert "Eggs" in text
        self.rpc(anon, token, "tools/call", {"name": "add_to_list", "arguments": {"list_id": lst.id, "label": "Bread"}})
        assert lst.items.get().label == "Bread"

    def test_mcp_tool_errors_stay_inside_the_protocol(self, anon, token):
        r = self.rpc(anon, token, "tools/call", {"name": "add_to_list", "arguments": {"list_id": 999, "label": "x"}}).json()
        assert r["result"]["isError"] is True

    def test_mcp_unknown_method_and_tool(self, anon, token):
        assert self.rpc(anon, token, "nope").json()["error"]["code"] == -32601
        assert self.rpc(anon, token, "tools/call", {"name": "nope"}).json()["error"]["code"] == -32602

    def test_mcp_invalid_json(self, anon, token):
        r = anon.post("/api/mcp", data="{", content_type="application/json", **bearer(anon, token))
        assert r.json()["error"]["code"] == -32700

    def test_mcp_disabled(self, anon, token):
        Integration.objects.update(mcp_enabled=False)
        assert self.rpc(anon, token, "tools/list").status_code == 404


def test_household_fixture_is_the_solo(household):
    assert Household.objects.order_by("id").first() == household
