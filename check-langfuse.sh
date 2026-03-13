#!/usr/bin/env bash
# Быстрая проверка: почему трейсы могут не попадать в Langfuse
set -e
echo "=== Проверка окружения Langfuse + Pipelines ==="
echo ""

echo "1. Контейнеры запущены?"
(docker ps --format '{{.Names}}' | grep -E 'open-webui|pipelines' || true) | while read name; do echo "   ✓ $name"; done
if ! docker ps --format '{{.Names}}' | grep -q pipelines; then
  echo "   ✗ Контейнер 'pipelines' не запущен. Запустите: docker start pipelines"
fi
if ! docker ps --format '{{.Names}}' | grep -q open-webui; then
  echo "   ✗ Контейнер 'open-webui' не запущен."
fi
echo ""

echo "2. Langfuse доступен на порту 3100?"
code=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3100/api/public/health 2>/dev/null || echo "000")
if [ "$code" = "200" ]; then
  echo "   ✓ Langfuse отвечает (HTTP $code)"
else
  echo "   ✗ Langfuse не отвечает (код $code). Запустите: cd langfuse && docker compose up -d"
fi
echo ""

echo "3. Pipelines доступен на порту 9099?"
code=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:9099/health 2>/dev/null || echo "000")
if [ "$code" = "200" ] || [ "$code" = "000" ]; then
  echo "   ✓ Pipelines на 9099 доступен или порт открыт"
else
  echo "   ✗ Pipelines не отвечает (код $code)"
fi
echo ""

echo "4. Последние логи Pipelines (ищем Langfuse/INLET/OUTLET):"
docker logs pipelines 2>&1 | tail -30 | grep -E 'Langfuse|INLET|OUTLET|trace|auth|Failed|WARNING' || echo "   (ничего не найдено — отправьте сообщение в чат и запустите снова: docker logs --tail 50 pipelines)"
echo ""
echo "Готово. Если трейсы всё ещё не видны — см. раздел «Если трейсы не появляются в Langfuse» в README.md"
