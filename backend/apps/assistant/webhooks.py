"""Webhooks sortants vers n8n. Envoyés en arrière-plan : un n8n éteint ne doit jamais ralentir le foyer."""

import logging
import threading

import httpx
from django.db.models.signals import post_save
from django.dispatch import receiver

from apps.inventory.models import StockMovement

from . import push
from .models import Integration

log = logging.getLogger(__name__)
TIMEOUT_SECONDS = 4.0


def _send(url: str, body: dict) -> None:
    try:
        httpx.post(url, json=body, timeout=TIMEOUT_SECONDS)
    except httpx.HTTPError as e:
        log.warning("Webhook n8n en échec : %r", e)


def _dispatch(url: str, body: dict) -> None:
    threading.Thread(target=_send, args=(url, body), daemon=True).start()


def emit(household, event: str, data: dict) -> None:
    settings = Integration.objects.filter(household=household).first()
    if settings is None:
        return
    if settings.n8n_enabled and settings.n8n_url:
        _dispatch(settings.n8n_url, {"event": event, "data": data})


@receiver(post_save, sender=StockMovement)
def _low_stock(sender, instance: StockMovement, created: bool, **kwargs) -> None:
    """Prévient une seule fois, au moment où la quantité passe sous le seuil."""
    item = instance.item
    if not created or instance.delta >= 0 or item.min_quantity <= 0:
        return
    before = item.quantity - instance.delta
    if item.quantity <= item.min_quantity < before:
        data = {"name": item.product.name, "quantity": float(item.quantity), "min_quantity": float(item.min_quantity)}
        emit(item.household_id, "low_stock", data)
        push.notify_household(
            item.household,
            push.text("low", name=item.product.name),
            url=f"/stock/{item.id}", tag=f"low:{item.id}",
        )  # fmt: skip
