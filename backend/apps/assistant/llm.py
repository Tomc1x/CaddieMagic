"""LLM facultatif : jamais nécessaire, l'application fonctionne entièrement sans. Ollama local par défaut si activé."""

from dataclasses import dataclass
from typing import Protocol

import httpx
from django.conf import settings

TIMEOUT_SECONDS = 60.0


class LlmError(Exception):
    """Le modèle est injoignable ou répond mal."""


class LlmAuthError(LlmError):
    """La clé est refusée : inutile d'insister."""


class LlmProvider(Protocol):
    def complete(self, prompt: str) -> str: ...


@dataclass
class Usage:
    input: int = 0
    output: int = 0

    def add(self, input_tokens: int, output_tokens: int) -> None:
        self.input += input_tokens
        self.output += output_tokens


class OpenAiCompatible:
    """Toute API compatible OpenAI : OVHcloud AI Endpoints par défaut (voir LLM_API_URL)."""

    def __init__(self, client: httpx.Client | None = None):
        self.client = client or httpx.Client(timeout=TIMEOUT_SECONDS)
        self.usage = Usage()

    def complete(self, prompt: str) -> str:
        body = {"model": settings.LLM_MODEL, "messages": [{"role": "user", "content": prompt}]}
        if settings.LLM_REASONING_EFFORT:
            body["reasoning_effort"] = settings.LLM_REASONING_EFFORT
        url = f"{settings.LLM_API_URL.rstrip('/')}/chat/completions"
        try:
            res = self.client.post(url, json=body, headers={"Authorization": f"Bearer {settings.LLM_API_KEY}"})
            if res.status_code in (401, 403):
                raise LlmAuthError(f"HTTP {res.status_code}")
            if res.status_code >= 400:
                raise LlmError(f"HTTP {res.status_code}")
            data = res.json()
            usage = data.get("usage") or {}
            self.usage.add(usage.get("prompt_tokens", 0), usage.get("completion_tokens", 0))
            return data["choices"][0]["message"]["content"].strip()
        except (httpx.HTTPError, ValueError, KeyError, IndexError, AttributeError) as e:
            # Jamais le détail de la requête : elle porte la clé.
            raise LlmError(type(e).__name__) from e


class Ollama:
    def complete(self, prompt: str) -> str:
        url = f"{settings.OLLAMA_URL.rstrip('/')}/api/generate"
        try:
            res = httpx.post(url, json={"model": settings.OLLAMA_MODEL, "prompt": prompt, "stream": False}, timeout=TIMEOUT_SECONDS)
            res.raise_for_status()
            return res.json()["response"].strip()
        except (httpx.HTTPError, ValueError, KeyError) as e:
            raise LlmError(str(e)) from e


PROVIDERS: dict[str, type[LlmProvider]] = {"ollama": Ollama, "openai": OpenAiCompatible}


def provider() -> LlmProvider | None:
    cls = PROVIDERS.get(settings.LLM_PROVIDER)
    if cls is OpenAiCompatible and not settings.LLM_API_KEY:
        return None
    return cls() if cls else None
