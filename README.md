# Open WebUI + Langfuse локально

Локальный запуск Open WebUI с пайплайном Langfuse для трейсинга. Langfuse тоже поднят локально (self-hosted).

## Что нужно до старта

1. **Docker Desktop** — [скачать для Mac](https://www.docker.com/products/docker-desktop/). Установить, запустить и дождаться, пока Docker в меню покажет, что запущен.
2. Проверка в терминале:
   ```bash
   docker --version
   docker compose version
   ```

## Запуск всего одной командой

```bash
chmod +x start-all.sh
./start-all.sh
```

Или по шагам:

### 1. Langfuse (трейсинг)

```bash
cd langfuse
docker compose up -d
cd ..
```

Через 2–3 минуты откройте **http://localhost:3100** — зарегистрируйтесь, создайте проект, в настройках проекта создайте **API Keys** (Public Key и Secret Key). Они понадобятся для пайплайна в Open WebUI.

### 2. Open WebUI

```bash
docker run -d -p 3000:8080 --add-host=host.docker.internal:host-gateway \
  -v open-webui:/app/backend/data --name open-webui --restart always \
  ghcr.io/open-webui/open-webui:main
```

Откройте **http://localhost:3000**, при первом заходе создайте админ-аккаунт.

### 3. Pipelines

```bash
docker run -d -p 9099:9099 --add-host=host.docker.internal:host-gateway \
  -v pipelines:/app/pipelines --name pipelines --restart always \
  ghcr.io/open-webui/pipelines:main
```

## Настройка пайплайна Langfuse в Open WebUI

1. В Open WebUI: **Admin Panel → Settings** → новая связь типа **OpenAI API**:
   - **URL:** `http://host.docker.internal:9099`
   - **Password:** `0p3n-w3bu!`
   - Сохранить.

2. **Admin Panel → Settings → Pipelines**:
   - Адрес Pipelines: `http://host.docker.internal:9099`
   - **Провайдер (чтобы в чате появились модели с 9099):** нажмите «Загрузить конвейер» и выберите файл **`openrouter_manifold_pipeline.py`** из этого репозитория (или загрузите его из папки с проектом). В вентилях провайдера укажите **OPENROUTER_API_KEY** (ключ с [openrouter.ai](https://openrouter.ai)) и сохраните. После этого в списке моделей появятся модели OpenRouter **через 9099**.
   - **Пайплайн Langfuse (трейсы):** загрузите **`langfuse_v3_filter_pipeline.py`** из этого репозитория (или Install from GitHub URL с оригиналом, затем замените на локальный файл с исправлениями). В вентилях укажите **LANGFUSE_PUBLIC_KEY**, **LANGFUSE_SECRET_KEY** и **LANGFUSE_HOST** (`http://host.docker.internal:3100` или `http://192.168.65.254:3100` при Connection refused). Сохранить и включить.
   - В итоге на 9099 должны быть: один **provider** (OpenRouter) — даёт модели, и один **filter** (Langfuse) — пишет трейсы.

3. В чате в выборе модели выберите модель из **подключения 9099** (например «OpenRouter: …»). Пиши в чат как обычно — запрос пойдёт через Pipelines (Langfuse + OpenRouter), трейсы появятся в http://localhost:3100 в разделе Traces.

## Если трейсы не появляются в Langfuse

Проверьте по шагам:

1. **Трафик идёт через Pipelines**
   - В чате должно быть выбрано именно то подключение, у которого **URL = `http://host.docker.internal:9099`** (то же, что в Settings → Connections).
   - Если выбрана связь с другим URL (например, напрямую к OpenAI), пайплайн и Langfuse запросов не видят.

2. **Пайплайн включён**
   - **Admin Panel → Settings → Pipelines** — пайплайн "Langfuse Filter" должен быть **включён** (toggle on).

3. **Ключи и хост Langfuse**
   - В настройках пайплайна:
     - **LANGFUSE_HOST:** `http://host.docker.internal:3100` (без слэша в конце).
     - **LANGFUSE_PUBLIC_KEY** и **LANGFUSE_SECRET_KEY** — из Langfuse: http://localhost:3100 → проект → **Project Settings** → **API Keys** (Create new key, скопировать Public и Secret).
   - Ошибка авторизации приводит к тому, что пайплайн не инициализирует клиент и трейсы не отправляются.

4. **Логи Pipelines (режим отладки)**
   - В настройках пайплайна включите **DEBUG_MODE:** `true`, сохраните.
   - В терминале: `docker logs -f pipelines`
   - Отправьте одно сообщение в чат. В логах должны появиться строки вида:
     - `Langfuse Filter INLET called` / `Langfuse Filter OUTLET called`
     - `Successfully created trace for chat_id: ...` или `Langfuse client not initialized` / `Auth check failed` при проблемах.

5. **Доступность Langfuse из контейнера Pipelines**
   - Из хоста: `curl -s -o /dev/null -w "%{http_code}" http://localhost:3100/api/public/health` — должен вернуть 200.
   - Если Pipelines на Linux без `host.docker.internal`, запускайте контейнер с `--add-host=host.docker.internal:host-gateway` (как в `start-all.sh`).
   - **Если в логах `Connection refused` при `host.docker.internal`:** контейнер может обращаться по IPv6, а Langfuse слушает только IPv4. В поле **LANGFUSE_HOST** укажите явный IPv4 хоста, например на Docker Desktop для Mac: `http://192.168.65.254:3100` (IP можно проверить: `docker exec pipelines getent hosts host.docker.internal` — возьмите IPv4-адрес из вывода).

6. **Перезапуск после смены настроек**
   - После смены ключей или LANGFUSE_HOST сохраните настройки пайплайна и при необходимости перезапустите контейнер: `docker restart pipelines`.

7. **В чате «Connection closed» при отправке сообщения**
   - В логах Pipelines видно попытку подключения к `localhost:3100` (OTLP) и Connection refused. Нужно отключить OTLP в контейнере Pipelines. Пересоздайте контейнер с переменной окружения:  
     `docker stop pipelines && docker rm pipelines`  
     затем снова запустите (см. шаг 3 в «Запуск» или в `start-all.sh`). В `start-all.sh` уже добавлено `-e OTEL_EXPORTER_OTLP_ENDPOINT=`. Если контейнер создавали вручную, добавьте при запуске:  
     `-e OTEL_EXPORTER_OTLP_ENDPOINT=`

## Порты

| Сервис     | URL                    |
| ---------- | ---------------------- |
| Open WebUI | http://localhost:3000  |
| Langfuse   | http://localhost:3100  |
| Pipelines  | http://localhost:9099  |

## MCP для Cursor (управление из IDE)

В проекте настроены два MCP‑сервера, чтобы из Cursor можно было вызывать Open WebUI и Langfuse.

- **Файл конфигурации:** [.cursor/mcp.json](.cursor/mcp.json)

### Что нужно сделать

1. **Подставить ключи в `.cursor/mcp.json`:**
   - **Langfuse Prompts:**  
     `LANGFUSE_PUBLIC_KEY` и `LANGFUSE_SECRET_KEY` взять в Langfuse: http://localhost:3100 → проект → Project Settings → API Keys.  
     `LANGFUSE_BASEURL` уже указан как `http://localhost:3100`.
   - **Open WebUI:**  
     `OPENWEBUI_API_KEY` взять в Open WebUI: http://localhost:3000 → Settings → Account → Create new API key.  
     `OPENWEBUI_BASE_URL` уже указан как `http://localhost:3000`.

2. **Перезапустить Cursor** (или перезагрузить окно), чтобы подхватился обновлённый MCP.

### Инструменты в Cursor

- **Langfuse Prompts:** список промптов (`get-prompts`), получение и компиляция промпта по имени (`get-prompt`). Доступны только промпты с меткой `production`.
- **Open WebUI:**  
  - `openwebui_list_models` — список моделей в Open WebUI;  
  - `openwebui_list_chats` — список последних чатов;  
  - `openwebui_chat` — отправить сообщение модели (аргументы: `model`, `message`).

Использование: в Composer (Agent) инструменты появятся в списке MCP; можно вызывать по имени или описывать задачу словами.

---

## Остановка

```bash
docker stop open-webui pipelines
cd langfuse && docker compose down && cd ..
```

При необходимости снова запустить контейнеры Open WebUI и Pipelines: `docker start open-webui pipelines`. Langfuse: `cd langfuse && docker compose up -d`.
