"""LLM facultatif : jamais nécessaire, l'application fonctionne entièrement sans. Ollama local par défaut si activé."""

from typing import Protocol

import httpx
from django.conf import settings

TIMEOUT_SECONDS = 60.0


class LlmError(Exception):
    """Le modèle est injoignable ou répond mal."""


class LlmProvider(Protocol):
    def complete(self, prompt: str) -> str: ...


class Ollama:
    def complete(self, prompt: str) -> str:
        url = f"{settings.OLLAMA_URL.rstrip('/')}/api/generate"
        try:
            res = httpx.post(url, json={"model": settings.OLLAMA_MODEL, "prompt": prompt, "stream": False}, timeout=TIMEOUT_SECONDS)
            res.raise_for_status()
            return res.json()["response"].strip()
        except (httpx.HTTPError, ValueError, KeyError) as e:
            raise LlmError(str(e)) from e


PROVIDERS: dict[str, type[LlmProvider]] = {"ollama": Ollama}


def provider() -> LlmProvider | None:
    cls = PROVIDERS.get(settings.LLM_PROVIDER)
    return cls() if cls else None
