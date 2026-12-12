"""Serveur MCP minimal (JSON-RPC sur HTTP) : stock, listes et planning pour n'importe quel assistant compatible."""

import json
from datetime import date, timedelta

from apps.inventory.models import StockItem
from apps.recipes.models import MealSlot
from apps.shopping.models import ListItem, ShoppingList

from . import services

DEFAULT_VERSION = "2025-06-18"
_INT = {"type": "integer"}
_STR = {"type": "string"}


def _schema(properties: dict | None = None, required: list[str] | None = None) -> dict:
    return {"type": "object", "properties": properties or {}, "required": required or []}


TOOLS = {
    "get_stock": ("Liste ce que le foyer a en stock, avec quantités, emplacement et péremption.", _schema()),
    "get_lists": ("Liste les listes de courses actives.", _schema()),
    "get_list": ("Donne les articles d'une liste de courses.", _schema({"list_id": _INT}, ["list_id"])),
    "add_to_list": ("Ajoute un article libre à une liste de courses.", _schema({"list_id": _INT, "label": _STR}, ["list_id", "label"])),
    "get_meal_plan": ("Donne les repas prévus pour les 7 jours à venir.", _schema()),
    "suggest_next_trip": ("Suggère la date, le magasin et la liste des prochaines courses.", _schema()),
}


class ToolError(Exception):
    pass


def _get_list(household, list_id: int) -> ShoppingList:
    lst = ShoppingList.objects.filter(id=list_id, household=household).first()
    if lst is None:
        raise ToolError("List not found.")
    return lst


def _call(household, name: str, args: dict):
    if name == "get_stock":
        return [
            {
                "name": s.product.name,
                "quantity": float(s.quantity),
                "place": s.place,
                "expires_on": s.expires_on.isoformat() if s.expires_on else None,
            }
            for s in StockItem.objects.filter(household=household).select_related("product")
        ]
    if name == "get_lists":
        return [{"id": x.id, "name": x.name} for x in ShoppingList.objects.filter(household=household, archived=False)]
    if name == "get_list":
        items = _get_list(household, args["list_id"]).items.select_related("product")
        return [{"name": i.name, "quantity": float(i.quantity), "checked": i.checked} for i in items]
    if name == "add_to_list":
        label = str(args["label"]).strip()
        if not label:
            raise ToolError("A label is required.")
        lst = _get_list(household, args["list_id"])
        ListItem.objects.create(list=lst, label=label[:200])
        lst.save(update_fields=["updated_at"])
        return {"added": label, "list": lst.name}
    if name == "get_meal_plan":
        today = date.today()
        slots = MealSlot.objects.select_related("recipe").filter(household=household, day__gte=today, day__lt=today + timedelta(days=7))
        return [{"day": s.day.isoformat(), "meal": s.meal, "name": s.name, "people": s.people} for s in slots]
    s = services.suggest(household)
    return {
        "date": s.day.isoformat() if s.day else None,
        "store": s.store.name if s.store else None,
        "estimated_total": s.total,
        "items": [{"name": i.name, "quantity": float(i.quantity), "reason": i.reason} for i in s.items],
    }


def handle(household, message: dict) -> dict | None:
    """Réponse JSON-RPC à un message ; `None` pour une notification, qui n'attend pas de réponse."""
    method, params, rid = message.get("method"), message.get("params") or {}, message.get("id")
    if rid is None:
        return None

    def ok(result: dict) -> dict:
        return {"jsonrpc": "2.0", "id": rid, "result": result}

    def err(code: int, text: str) -> dict:
        return {"jsonrpc": "2.0", "id": rid, "error": {"code": code, "message": text}}

    if method == "initialize":
        return ok(
            {
                "protocolVersion": params.get("protocolVersion", DEFAULT_VERSION),
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "caddiemagic", "version": "0.1.0"},
            }
        )
    if method == "ping":
        return ok({})
    if method == "tools/list":
        return ok({"tools": [{"name": n, "description": d, "inputSchema": s} for n, (d, s) in TOOLS.items()]})
    if method == "tools/call":
        name = params.get("name")
        if name not in TOOLS:
            return err(-32602, f"Unknown tool: {name}")
        try:
            text = json.dumps(_call(household, name, params.get("arguments") or {}), ensure_ascii=False)
        except (ToolError, KeyError, TypeError, ValueError) as e:
            return ok({"content": [{"type": "text", "text": str(e)}], "isError": True})
        return ok({"content": [{"type": "text", "text": text}], "isError": False})
    return err(-32601, f"Unknown method: {method}")
