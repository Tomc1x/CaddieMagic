"""Notifications Web Push : abonnement des appareils, envois par langue, une seule fois par alerte."""

import json
from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.core.management import call_command

from apps.accounts.models import Role, User
from apps.assistant import push
from apps.assistant.models import PushSubscription
from apps.catalog.models import Product
from apps.inventory.models import StockItem

SUB = {"endpoint": "https://push.example.com/abc", "keys": {"p256dh": "BPk", "auth": "xyz"}}


@pytest.fixture
def sent(monkeypatch, settings):
    """Clés VAPID factices ; on capture les envois au lieu de les faire (et on exécute les « on_commit »)."""
    settings.VAPID_PUBLIC_KEY, settings.VAPID_PRIVATE_KEY = "public-key", "private-key"
    calls: list[tuple[list[str], dict]] = []
    monkeypatch.setattr(push, "_dispatch", lambda subs, payload: calls.append(([i["endpoint"] for _, i in subs], json.loads(payload))))
    monkeypatch.setattr(push.transaction, "on_commit", lambda fn: fn())
    return calls


def device(user, endpoint="https://push.example.com/abc"):
    return PushSubscription.objects.create(user=user, endpoint=endpoint, p256dh="BPk", auth="xyz")


@pytest.mark.django_db
class TestSubscriptions:
    def test_key_is_hidden_without_vapid(self, member, settings):
        settings.VAPID_PUBLIC_KEY = settings.VAPID_PRIVATE_KEY = ""
        assert member.get_json("/push/key").json() == {"public_key": None}
        assert member.post_json("/push/subscriptions", SUB).status_code == 404

    def test_subscribe_then_unsubscribe(self, member, member_user, sent):
        assert member.get_json("/push/key").json() == {"public_key": "public-key"}
        assert member.post_json("/push/subscriptions", SUB).status_code == 201
        assert member.post_json("/push/subscriptions", SUB).status_code == 201  # même appareil : pas de doublon
        assert PushSubscription.objects.get().user == member_user
        assert member.delete(f"/api/push/subscriptions?endpoint={SUB['endpoint']}").status_code == 204
        assert not PushSubscription.objects.exists()

    def test_only_https_endpoints(self, member, sent):
        assert member.post_json("/push/subscriptions", {**SUB, "endpoint": "http://evil.local/x"}).status_code == 422


@pytest.mark.django_db
class TestSending:
    def test_each_member_gets_it_in_their_language(self, household, admin_user, member_user, sent):
        member_user.language = "fr"
        member_user.save()
        device(admin_user, "https://push.example.com/en")
        device(member_user, "https://push.example.com/fr")
        assert push.notify_household(household, push.text("low", name="Lait"), url="/stock/1") == 2
        by_endpoint = {endpoints[0]: payload for endpoints, payload in sent}
        assert by_endpoint["https://push.example.com/en"]["title"] == "Running low: Lait"
        assert by_endpoint["https://push.example.com/fr"]["title"] == "Bientôt épuisé : Lait"
        assert by_endpoint["https://push.example.com/fr"]["url"] == "/stock/1"

    def test_once_means_once(self, household, member_user, sent):
        device(member_user)
        assert push.notify_household(household, push.text("low", name="Lait"), once="low:1") == 1
        assert push.notify_household(household, push.text("low", name="Lait"), once="low:1") == 0
        assert len(sent) == 1

    def test_never_to_another_household(self, household, member_user, sent):
        from apps.accounts.models import Household

        other = Household.objects.create(name="Voisins")
        stranger = User.objects.create_user("x@example.com", "pw-123456789", household=other, role=Role.ADMIN)
        device(stranger, "https://push.example.com/stranger")
        device(member_user)
        push.notify_household(household, push.text("low", name="Lait"))
        assert [e for endpoints, _ in sent for e in endpoints] == ["https://push.example.com/abc"]

    def test_going_below_the_threshold_notifies(self, member, member_user, household, sent):
        device(member_user)
        p = Product.objects.create(name="Oeufs", quantity=1, unit="pc")
        item = StockItem.objects.create(household=household, product=p, quantity=Decimal(3), min_quantity=Decimal(2))
        member.post_json(f"/stock/{item.id}/adjust", {"delta": -1})
        assert [payload["title"] for _, payload in sent] == ["Running low: Oeufs"]

    def test_a_join_request_reaches_the_admins(self, settings, admin_user, household, sent):
        from apps.accounts import services

        settings.MULTI_HOUSEHOLD = True
        device(admin_user)
        loner = User.objects.create_user("loner@example.com", "pw-123456789", name="Kim")
        services.request_join(user=loner, code=household.join_code)
        assert [payload["body"] for _, payload in sent] == [f"Kim asks to join {household.name}."]


@pytest.mark.django_db
def test_daily_alerts_are_sent_once(household, member_user, sent):
    device(member_user)
    p = Product.objects.create(name="Yaourt", quantity=1, unit="pc")
    StockItem.objects.create(household=household, product=p, quantity=1, expires_on=date.today() + timedelta(days=1))
    call_command("send_alerts")
    call_command("send_alerts")
    assert [payload["title"] for _, payload in sent] == ["Use soon: Yaourt"]
