from datetime import date
from decimal import Decimal

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from apps.catalog.models import PriceReading, Product
from apps.core.testing import home, make_store
from apps.inventory.models import StockItem, StockMovement
from apps.receipts import ocr
from apps.receipts.models import Receipt, ReceiptAlias
from apps.shopping.models import ListItem, ShoppingList

pytestmark = pytest.mark.django_db

TICKET = """NUTELLA 400G 3,19 A
LAIT 1/2 ECR 1,15 A
COCA COLA 33CL 2 X 0,85 1,70
BEURRE DOUX 2,45
SNICKERS 50G 0,95
TOTAL 9,44
"""
IMAGE = b"\x89PNG\r\n\x1a\n fake"


def product(name, **over):
    base = {"name": name, "quantity": Decimal("1"), "unit": "pc"}
    base.update(over)
    return Product.objects.create(**base)


@pytest.fixture
def world(household):
    """Liste : Nutella coché, lait non coché, coca non coché, chips coché (pas sur le ticket). Beurre connu mais hors liste."""
    store = make_store(name="Carrefour Market")
    lst = ShoppingList.objects.create(household=home(), name="Saturday shop", store=store)
    nutella, milk, coca, chips = product("Nutella"), product("Lait demi-écrémé"), product("Coca-Cola Original"), product("Chips nature")
    butter = product("Beurre doux")
    ListItem.objects.create(list=lst, product=nutella, label="Nutella", checked=True)
    ListItem.objects.create(list=lst, product=milk, label="Lait demi-écrémé", checked=False)
    ListItem.objects.create(list=lst, product=coca, label="Coca", quantity=Decimal("1"), checked=False)
    ListItem.objects.create(list=lst, product=chips, label="Chips", checked=True)
    return type("W", (), {"store": store, "lst": lst, "nutella": nutella, "milk": milk, "coca": coca, "chips": chips, "butter": butter})


@pytest.fixture
def read(monkeypatch):
    monkeypatch.setattr("apps.receipts.api.read_image", lambda data: TICKET)


def upload(member, lst, data=IMAGE, name="ticket.png", ctype="image/png"):
    return member.post(f"/api/lists/{lst.id}/receipts", {"image": SimpleUploadedFile(name, data, content_type=ctype)})


def by_label(r):
    return {x["label"]: x for x in r["lines"]}


class TestCompare:
    def test_requires_authentication(self, anon, world):
        assert upload(anon, world.lst).status_code == 401

    def test_compares_the_receipt_with_the_list(self, member, world, read):
        r = upload(member, world.lst)
        assert r.status_code == 201
        b = r.json()
        lines = by_label(b)
        assert lines["NUTELLA 400G"]["state"] == "on_list"
        assert lines["LAIT 1/2 ECR"]["state"] == "to_check" and lines["LAIT 1/2 ECR"]["list_item_name"] == "Lait demi-écrémé"
        assert lines["COCA COLA 33CL"]["state"] == "to_check" and lines["COCA COLA 33CL"]["quantity"] == 2.0
        assert lines["BEURRE DOUX"]["state"] == "known" and lines["BEURRE DOUX"]["product"]["name"] == "Beurre doux"
        assert lines["SNICKERS 50G"]["state"] == "unknown" and lines["SNICKERS 50G"]["product"] is None
        assert b["total"] == 9.44 and b["lines_total"] == 9.44
        assert [x["name"] for x in b["checked_not_on_receipt"]] == ["Chips nature"]
        assert b["store_id"] == world.store.id and b["list_id"] == world.lst.id and b["status"] == "draft"

    def test_nothing_changes_before_the_confirmation(self, member, world, read):
        upload(member, world.lst)
        assert StockItem.objects.count() == 0 and PriceReading.objects.count() == 0
        assert world.lst.items.filter(checked=True).count() == 2

    def test_a_learned_receipt_label_is_recognised_next_time(self, member, world, read):
        ReceiptAlias.objects.create(household=home(), text="snickers", product=product("Snickers barre"))
        assert by_label(upload(member, world.lst).json())["SNICKERS 50G"]["state"] == "known"

    def test_a_different_size_is_not_the_item_of_the_list(self, member, world, read):
        small = product("Nutella", quantity=Decimal("400"), unit="g")
        world.nutella.quantity, world.nutella.unit = Decimal("1"), "kg"
        world.nutella.save()
        line = by_label(upload(member, world.lst).json())["NUTELLA 400G"]
        assert line["list_item_id"] is None and line["state"] == "known" and line["product"]["id"] == small.id

    def test_rejects_what_is_not_an_image(self, member, world, read):
        assert upload(member, world.lst, b"hello", "a.txt", "text/plain").status_code == 422

    def test_rejects_too_large_images(self, member, world, read, settings):
        settings.RECEIPT_MAX_BYTES = 4
        assert upload(member, world.lst).status_code == 422

    def test_unknown_list(self, member, read):
        lst = type("L", (), {"id": 9999})
        assert upload(member, lst).status_code == 404

    def test_ocr_unavailable_is_explained(self, member, world, monkeypatch):
        def down(data):
            raise ocr.OcrUnavailable

        monkeypatch.setattr("apps.receipts.api.read_image", down)
        r = upload(member, world.lst)
        assert r.status_code == 503 and "reading" in r.json()["detail"]
        assert Receipt.objects.count() == 0

    def test_an_unreadable_photo_gives_an_empty_draft(self, member, world, monkeypatch):
        monkeypatch.setattr("apps.receipts.api.read_image", lambda data: "~~~")
        b = upload(member, world.lst).json()
        assert b["lines"] == [] and b["total"] is None and b["purchased_on"] == date.today().isoformat()

    def test_manual_receipt_without_ocr(self, member, world):
        r = member.post_json(f"/lists/{world.lst.id}/receipts/manual")
        assert r.status_code == 201 and r.json()["lines"] == []


class TestReview:
    def draft(self, member, world):
        return upload(member, world.lst).json()

    def test_accept_a_proposal(self, member, world, read):
        b = self.draft(member, world)
        line = by_label(b)["LAIT 1/2 ECR"]
        r = member.put_json(f"/receipts/{b['id']}/lines/{line['id']}", {"decision": "accepted"})
        assert r.status_code == 200 and r.json()["state"] == "on_list"

    def test_scanning_the_product_of_an_unknown_line(self, member, world, read):
        b = self.draft(member, world)
        snickers = product("Snickers")
        line = by_label(b)["SNICKERS 50G"]
        r = member.put_json(f"/receipts/{b['id']}/lines/{line['id']}", {"product_id": snickers.id})
        assert r.json()["state"] == "added" and r.json()["product"]["id"] == snickers.id

    def test_marking_as_secondary(self, member, world, read):
        b = self.draft(member, world)
        line = by_label(b)["SNICKERS 50G"]
        assert member.put_json(f"/receipts/{b['id']}/lines/{line['id']}", {"decision": "secondary"}).json()["state"] == "secondary"

    def test_correcting_a_misread_line_links_it_to_a_list_item(self, member, world, read):
        b = self.draft(member, world)
        item = world.lst.items.get(product=world.milk)
        line = by_label(b)["SNICKERS 50G"]
        other = by_label(b)["LAIT 1/2 ECR"]
        member.put_json(f"/receipts/{b['id']}/lines/{other['id']}", {"list_item_id": None})
        r = member.put_json(f"/receipts/{b['id']}/lines/{line['id']}", {"label": "LAIT", "price": 1.2, "quantity": 2, "list_item_id": item.id})
        o = r.json()
        assert (o["label"], o["price"], o["quantity"], o["state"]) == ("LAIT", 1.2, 2.0, "to_check")

    def test_a_list_item_from_another_list_is_refused(self, member, world, read):
        b = self.draft(member, world)
        other = ShoppingList.objects.create(household=home(), name="Other")
        item = ListItem.objects.create(list=other, label="x")
        line = by_label(b)["SNICKERS 50G"]
        assert member.put_json(f"/receipts/{b['id']}/lines/{line['id']}", {"list_item_id": item.id}).status_code == 422

    def test_add_and_delete_a_line(self, member, world, read):
        b = self.draft(member, world)
        r = member.post_json(f"/receipts/{b['id']}/lines", {"label": "Chips", "quantity": 1, "price": 1.5})
        assert r.status_code == 201
        assert r.json()["list_item_name"] == "Chips nature" and r.json()["state"] == "on_list"
        assert member.delete_json(f"/receipts/{b['id']}/lines/{r.json()['id']}").status_code == 204

    def test_change_store_and_date(self, member, world, read):
        b = self.draft(member, world)
        other = make_store(name="Bio & Co")
        r = member.put_json(f"/receipts/{b['id']}", {"store_id": other.id, "purchased_on": "2026-11-01"})
        assert (r.json()["store_id"], r.json()["purchased_on"]) == (other.id, "2026-11-01")

    @pytest.mark.parametrize("payload", [{"price": -1}, {"quantity": 0}, {"decision": "nope"}])
    def test_line_validation(self, member, world, read, payload):
        b = self.draft(member, world)
        assert member.put_json(f"/receipts/{b['id']}/lines/{b['lines'][0]['id']}", payload).status_code == 422

    def test_discard_a_draft(self, member, world, read):
        b = self.draft(member, world)
        assert member.delete_json(f"/receipts/{b['id']}").status_code == 204
        assert Receipt.objects.count() == 0


class TestConfirm:
    def confirmed(self, member, world):
        b = upload(member, world.lst).json()
        lines = by_label(b)
        snickers = product("Snickers")
        member.put_json(f"/receipts/{b['id']}/lines/{lines['LAIT 1/2 ECR']['id']}", {"decision": "accepted"})
        member.put_json(f"/receipts/{b['id']}/lines/{lines['BEURRE DOUX']['id']}", {"decision": "accepted"})
        # coca laissé sans réponse ; snickers refusé
        member.put_json(f"/receipts/{b['id']}/lines/{lines['SNICKERS 50G']['id']}", {"decision": "secondary"})
        return b, snickers, member.post_json(f"/receipts/{b['id']}/confirm")

    def test_updates_the_list_and_the_stock(self, member, world, read):
        _, _, r = self.confirmed(member, world)
        assert r.status_code == 200
        stocked = {i.product.name: i.quantity for i in StockItem.objects.select_related("product")}
        assert stocked == {"Nutella": 1, "Lait demi-écrémé": 1, "Chips nature": 1, "Beurre doux": 1}
        assert r.json() == {"moved": 3, "added": 1, "prices": 3, "secondary": 2}

    def test_unanswered_proposals_stay_on_the_list_unchecked(self, member, world, read):
        self.confirmed(member, world)
        assert [i.label for i in world.lst.items.all()] == ["Coca"]
        assert world.lst.items.get().checked is False

    def test_a_secondary_product_never_enters_the_stock(self, member, world, read):
        self.confirmed(member, world)
        assert not StockItem.objects.filter(product__name="Snickers").exists()

    def test_the_receipt_quantity_wins_for_list_items(self, member, world, read):
        b = upload(member, world.lst).json()
        line = by_label(b)["COCA COLA 33CL"]
        member.put_json(f"/receipts/{b['id']}/lines/{line['id']}", {"decision": "accepted"})
        member.post_json(f"/receipts/{b['id']}/confirm")
        assert StockItem.objects.get(product=world.coca).quantity == 2

    def test_records_unit_prices_from_the_receipt(self, member, world, read):
        b = upload(member, world.lst).json()
        line = by_label(b)["COCA COLA 33CL"]
        member.put_json(f"/receipts/{b['id']}/lines/{line['id']}", {"decision": "accepted"})
        member.post_json(f"/receipts/{b['id']}/confirm")
        p = PriceReading.objects.get(product=world.coca)
        assert (p.price, p.source, p.store) == (Decimal("0.85"), "receipt", world.store)

    def test_no_store_means_no_price_but_everything_else_works(self, member, world, read):
        world.lst.store = None
        world.lst.save()
        b = upload(member, world.lst).json()
        assert b["store_id"] is None
        assert member.post_json(f"/receipts/{b['id']}/confirm").json()["prices"] == 0

    def test_learns_the_receipt_label(self, member, world, read):
        b = upload(member, world.lst).json()
        snickers = product("Barre chocolatée")
        line = by_label(b)["SNICKERS 50G"]
        member.put_json(f"/receipts/{b['id']}/lines/{line['id']}", {"product_id": snickers.id})
        member.post_json(f"/receipts/{b['id']}/confirm")
        assert ReceiptAlias.objects.get(text="snickers").product == snickers
        assert StockItem.objects.get(product=snickers).quantity == 1
        assert StockMovement.objects.get(item__product=snickers).reason == "receipt"

    def test_free_items_are_checked_but_stay_out_of_the_stock(self, member, world, read):
        ListItem.objects.create(list=world.lst, label="Beurre", checked=False)
        b = upload(member, world.lst).json()
        line = by_label(b)["BEURRE DOUX"]
        assert line["state"] == "to_check"
        member.put_json(f"/receipts/{b['id']}/lines/{line['id']}", {"decision": "accepted"})
        member.post_json(f"/receipts/{b['id']}/confirm")
        assert world.lst.items.get(label="Beurre").checked is True
        assert not StockItem.objects.filter(product=world.butter).exists()

    def test_cannot_be_confirmed_or_edited_twice(self, member, world, read):
        b, _, _ = self.confirmed(member, world)
        assert member.post_json(f"/receipts/{b['id']}/confirm").status_code == 409
        assert member.put_json(f"/receipts/{b['id']}/lines/{b['lines'][0]['id']}", {"decision": "secondary"}).status_code == 409
        assert member.delete_json(f"/receipts/{b['id']}").status_code == 409
        assert StockMovement.objects.filter(reason="receipt").count() == 1

    def test_works_after_the_list_was_deleted(self, member, world, read):
        b = upload(member, world.lst).json()
        world.lst.delete()
        assert member.post_json(f"/receipts/{b['id']}/confirm").status_code == 200

    def test_listing_shows_recent_receipts(self, member, world, read):
        self.confirmed(member, world)
        r = member.get_json("/receipts").json()
        assert len(r) == 1 and r[0]["status"] == "confirmed" and r[0]["amount"] == 9.44 and r[0]["store_name"] == "Carrefour Market"


class TestSpending:
    def confirmed(self, member, world, on="2026-11-02"):
        b = upload(member, world.lst).json()
        member.put_json(f"/receipts/{b['id']}", {"purchased_on": on})
        lines = by_label(b)
        member.put_json(f"/receipts/{b['id']}/lines/{lines['SNICKERS 50G']['id']}", {"decision": "secondary"})
        member.post_json(f"/receipts/{b['id']}/confirm")

    def test_month_totals_by_store_and_secondary_share(self, member, world, read):
        self.confirmed(member, world)
        self.confirmed(member, world, on="2026-10-15")
        r = member.get_json("/spending", month="2026-11").json()
        assert r["month"] == "2026-11" and r["total"] == 9.44 and r["previous_total"] == 9.44
        assert r["secondary_total"] == 6.25  # tout ce qui n'a pas été accepté
        assert r["by_store"] == [{"store_id": world.store.id, "name": "Carrefour Market", "total": 9.44}]
        assert [m["total"] for m in r["months"]][-2:] == [9.44, 9.44]
        assert len(r["months"]) == 6

    def test_drafts_do_not_count(self, member, world, read):
        upload(member, world.lst)
        assert member.get_json("/spending", month="2026-11").json()["total"] == 0

    def test_budget(self, member, world):
        assert member.get_json("/spending", month="2026-11").json()["budget"] is None
        assert member.put_json("/spending/budget", {"amount": 400}).json() == {"amount": 400.0}
        assert member.get_json("/spending", month="2026-11").json()["budget"] == 400.0
        assert member.put_json("/spending/budget", {"amount": None}).json() == {"amount": None}
        assert member.put_json("/spending/budget", {"amount": -5}).status_code == 422

    def test_bad_month(self, member):
        assert member.get_json("/spending", month="2026-13").status_code == 422


class TestSpendingInsights:
    """Répartition par rayon et économies : à partir des tickets validés du mois."""

    def _line(self, receipt, product, price, qty="1"):
        from apps.receipts.models import ReceiptLine

        return ReceiptLine.objects.create(receipt=receipt, label=product.name if product else "Divers", quantity=Decimal(qty),
                                          price=Decimal(price), product=product, decision="accepted")  # fmt: skip

    def test_by_aisle_with_a_fallback_and_unknown_last(self, member, household):
        from apps.stores.models import Aisle, ProductAisle

        north, south = make_store(name="Nord"), make_store(name="Sud")
        milk, cola, soap = product("Lait"), product("Cola"), product("Savon")
        dairy = Aisle.objects.create(store=north, name="Crèmerie", position=1)
        drinks = Aisle.objects.create(store=south, name="Boissons", position=1)
        ProductAisle.objects.create(store=north, product=milk, aisle=dairy)
        ProductAisle.objects.create(store=south, product=cola, aisle=drinks)  # rayon connu ailleurs seulement
        r = Receipt.objects.create(household=home(), store=north, purchased_on=date(2026, 11, 3), status="confirmed")
        self._line(r, milk, "3.00"), self._line(r, cola, "2.00"), self._line(r, soap, "1.50"), self._line(r, None, "0.50")
        rows = member.get_json("/spending", month="2026-11").json()["by_category"]
        assert rows == [{"name": "Crèmerie", "total": 3.0}, {"name": "Boissons", "total": 2.0}, {"name": None, "total": 2.0}]

    def test_savings_against_your_other_stores(self, member, household):
        north, south, far = make_store(name="Nord"), make_store(name="Sud"), make_store(name="Loin")
        pasta = product("Pâtes")
        PriceReading.objects.create(product=pasta, store=south, price=Decimal("1.50"), observed_on=date(2026, 10, 30))
        PriceReading.objects.create(product=pasta, store=far, price=Decimal("1.30"), observed_on=date(2026, 10, 30))
        PriceReading.objects.create(product=pasta, store=south, price=Decimal("0.10"), observed_on=date(2026, 12, 1))  # après l'achat : ignoré
        r = Receipt.objects.create(household=home(), store=north, purchased_on=date(2026, 11, 3), status="confirmed")
        self._line(r, pasta, "2.00", qty="2")  # 1,00 € l'unité, contre 1,40 € en moyenne ailleurs
        body = member.get_json("/spending", month="2026-11").json()
        assert body["savings"] == 0.8 and body["savings_lines"] == 1

    def test_no_savings_without_comparison(self, member, household):
        north = make_store(name="Nord")
        r = Receipt.objects.create(household=home(), store=north, purchased_on=date(2026, 11, 3), status="confirmed")
        self._line(r, product("Riz"), "2.00")
        body = member.get_json("/spending", month="2026-11").json()
        assert body["savings"] == 0 and body["savings_lines"] == 0
