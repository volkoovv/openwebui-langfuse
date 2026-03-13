"""
title: OpenRouter Provider (Manifold)
description: Provider pipeline for OpenRouter — отдаёт список моделей OpenRouter через 9099.
  Установи вместе с пайплайном Langfuse: тогда модели появятся в чате и трейсы пойдут в Langfuse.
type: manifold
"""

from typing import List, Optional, Union, Generator, Iterator
from pydantic import BaseModel
import os
import requests


class Pipeline:
    class Valves(BaseModel):
        OPENROUTER_API_BASE_URL: str = "https://openrouter.ai/api/v1"
        OPENROUTER_API_KEY: str = ""

    def __init__(self):
        self.type = "manifold"
        self.name = "OpenRouter: "
        self.valves = self.Valves(
            **{
                "OPENROUTER_API_BASE_URL": os.getenv(
                    "OPENROUTER_API_BASE_URL", "https://openrouter.ai/api/v1"
                ),
                "OPENROUTER_API_KEY": os.getenv(
                    "OPENROUTER_API_KEY", "your-openrouter-api-key-here"
                ),
            }
        )
        self.pipelines = self.get_models()

    async def on_startup(self):
        print(f"on_startup:{__name__}")

    async def on_shutdown(self):
        print(f"on_shutdown:{__name__}")

    async def on_valves_updated(self):
        print(f"on_valves_updated:{__name__}")
        self.pipelines = self.get_models()

    async def inlet(self, body: dict, user: Optional[dict] = None) -> dict:
        """Open WebUI вызывает filter/inlet для модели — без inlet получается 404 и Connection closed."""
        return body

    async def outlet(self, body: dict, user: Optional[dict] = None) -> dict:
        """Аналогично outlet — просто проброс."""
        return body

    def get_models(self):
        if not self.valves.OPENROUTER_API_KEY or self.valves.OPENROUTER_API_KEY == "your-openrouter-api-key-here":
            return []
        try:
            headers = {
                "Authorization": f"Bearer {self.valves.OPENROUTER_API_KEY}",
                "Content-Type": "application/json",
            }
            r = requests.get(
                f"{self.valves.OPENROUTER_API_BASE_URL}/models",
                headers=headers,
                timeout=15,
            )
            r.raise_for_status()
            data = r.json()
            models = data.get("data", [])
            return [
                {
                    "id": m["id"],
                    "name": m.get("name") or m["id"],
                }
                for m in models
            ]
        except Exception as e:
            print(f"OpenRouter get_models Error: {e}")
            return [
                {
                    "id": "error",
                    "name": "Не удалось загрузить модели OpenRouter. Проверьте API Key в вентилях.",
                },
            ]

    def pipe(
        self, user_message: str, model_id: str, messages: List[dict], body: dict
    ) -> Union[str, Generator, Iterator]:
        print(f"pipe:{__name__}")
        headers = {
            "Authorization": f"Bearer {self.valves.OPENROUTER_API_KEY}",
            "Content-Type": "application/json",
            "HTTP-Referer": "http://localhost:3000",
        }
        payload = {**body, "model": model_id}
        for key in ("user", "chat_id", "title"):
            payload.pop(key, None)

        try:
            r = requests.post(
                url=f"{self.valves.OPENROUTER_API_BASE_URL}/chat/completions",
                json=payload,
                headers=headers,
                stream=body.get("stream", True),
                timeout=120,
            )
            r.raise_for_status()
            if body.get("stream"):
                return r.iter_lines()
            return r.json()
        except Exception as e:
            return f"Error: {e}"
