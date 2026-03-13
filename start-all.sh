#!/usr/bin/env bash
# Запуск Open WebUI + Langfuse + Pipelines (после установки Docker Desktop)
set -e
cd "$(dirname "$0")"

echo "=== 1. Langfuse (порт 3100) ==="
cd langfuse
docker compose up -d
cd ..
echo "Langfuse поднимается 2–3 минуты. Проверьте http://localhost:3100"

echo ""
echo "=== 2. Open WebUI (порт 3000) ==="
docker run -d -p 3000:8080 --add-host=host.docker.internal:host-gateway \
  -v open-webui:/app/backend/data --name open-webui --restart always \
  ghcr.io/open-webui/open-webui:main 2>/dev/null || docker start open-webui

echo ""
echo "=== 3. Pipelines (порт 9099) ==="
# Отключаем OTLP в контейнере, иначе Langfuse SDK лезет на localhost:3100 и рвёт ответ (Connection closed)
docker run -d -p 9099:9099 --add-host=host.docker.internal:host-gateway \
  -e OTEL_EXPORTER_OTLP_ENDPOINT= \
  -v pipelines:/app/pipelines --name pipelines --restart always \
  ghcr.io/open-webui/pipelines:main 2>/dev/null || docker start pipelines

echo ""
echo "Готово."
echo "  Open WebUI:  http://localhost:3000"
echo "  Langfuse:    http://localhost:3100"
echo "  Pipelines:   http://localhost:9099"
