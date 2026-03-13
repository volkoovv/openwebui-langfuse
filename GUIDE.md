# Полный гайд: что развёрнуто, где лежит, как достучаться

Один документ со всей инфраструктурой: структура проекта, Docker, эндпоинты, авторизация и MCP.

---

## 1. Архитектура

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  Хост (твой Mac)                                                             │
│                                                                              │
│   Браузер / Cursor                    Docker                                 │
│         │                                 │                                  │
│         │  localhost:3000                 │  open-webui (3000→8080)          │
│         ├────────────────────────────────►│  Open WebUI UI + API              │
│         │                                 │  volume: open-webui               │
│         │                                 │         │                        │
│         │  localhost:3100                 │         │  host.docker.internal  │
│         ├────────────────────────────────►│  langfuse-web (3100→3000)         │
│         │                                 │  Langfuse UI + API               │
│         │                                 │  + postgres, redis, clickhouse,  │
│         │                                 │    minio, langfuse-worker        │
│         │                                 │  папка: ./langfuse/              │
│         │                                 │                                  │
│         │  localhost:9099                 │  pipelines (9099)                │
│         │                                 │  Прокси + пайплайн Langfuse      │
│         └────────────────────────────────►│  volume: pipelines               │
│                                           │         │                        │
│                                           │         └──► host:3100 (Langfuse) │
│                                                                              │
│   Cursor (MCP)                                                               │
│         │  stdio                                                            │
│         ├──► mcp-servers/langfuse/   ──►  GET http://localhost:3100 (API)    │
│         ├──► mcp-servers/openwebui/  ──►  GET/POST http://localhost:3000     │
│         │    конфиг: .cursor/mcp.json                                        │
└─────────────────────────────────────────────────────────────────────────────┘
```

**Поток трейсов:** чат в Open WebUI → подключение через Pipelines (9099) → пайплайн Langfuse шлёт трейсы в Langfuse (3100).

---

## 2. Что где лежит

### 2.1 На диске (папка проекта)

| Путь | Что это |
|------|--------|
| `./` | Корень проекта (то, что открыто в Cursor). |
| `./langfuse/` | Клонированный репозиторий Langfuse: `docker-compose.yml`, `.env` (секреты), всё приложение. Запуск: `cd langfuse && docker compose up -d`. |
| `./langfuse/.env` | Секреты для Langfuse (пароли БД, NEXTAUTH_URL, SALT и т.д.). Не коммитить. |
| `./mcp-servers/langfuse/` | Официальный MCP-сервер Langfuse (Node.js). Сборка: `npm run build`. Запускает Cursor по конфигу из `.cursor/mcp.json`. |
| `./mcp-servers/openwebui/` | Наш MCP-сервер для Open WebUI (Node.js). Вызывает API Open WebUI. Запускает Cursor. |
| `./.cursor/mcp.json` | Конфиг MCP для Cursor: какие серверы поднимать и с какими ключами (env). |
| `./start-all.sh` | Скрипт: поднимает Langfuse (compose), затем контейнеры Open WebUI и Pipelines. |
| `./README.md` | Краткая инструкция по запуску и настройке. |

**Приложение Open WebUI** в виде исходников в проекте не лежит — только образ Docker. Данные Open WebUI хранятся в Docker volume (см. ниже).

### 2.2 Docker: контейнеры и тома

| Ресурс | Тип | Описание |
|--------|-----|--------|
| **open-webui** | контейнер | Образ `ghcr.io/open-webui/open-webui:main`. Порт 3000 (хост) → 8080 (внутри). |
| **open-webui** | volume | Данные Open WebUI (чаты, юзеры, настройки). Имя тома: `open-webui`. |
| **pipelines** | контейнер | Образ `ghcr.io/open-webui/pipelines:main`. Порт 9099. |
| **pipelines** | volume | Установленные пайплайны (в т.ч. Langfuse). Имя: `pipelines`. |
| **langfuse-** (несколько) | контейнеры | Из `./langfuse/docker-compose.yml`: langfuse-web, langfuse-worker, postgres, redis, clickhouse, minio. |
| **langfuse_*** | volumes | Данные Langfuse: postgres, clickhouse, redis, minio. Имена в `docker-compose.yml`. |

Проверить контейнеры и тома:

```bash
docker ps -a
docker volume ls
```

---

## 3. Сервисы: URL, эндпоинты, как достучаться

### 3.1 Open WebUI

| | |
|--|--|
| **Где** | Контейнер `open-webui`, образ из Docker Hub. |
| **URL с хоста** | **http://localhost:3000** |
| **URL из другого контейнера** | **http://host.docker.internal:3000** (Docker Desktop для Mac; на Linux нужен `--add-host=host.docker.internal:host-gateway`). |

**Авторизация:** Bearer-токен. Ключ берётся в UI: **Settings → Account → Create new API key** (префикс `sk-`).

**Основные эндпоинты (все с префиксом базового URL):**

| Метод | Путь | Описание |
|-------|------|----------|
| GET | `/api/models` | Список моделей. Заголовок: `Authorization: Bearer <API_KEY>`. |
| GET | `/api/chats` | Список чатов. |
| POST | `/api/chat/completions` | Чат в формате OpenAI: `{"model": "...", "messages": [{"role": "user", "content": "..."}]}`. |

Пример с хоста:

```bash
curl -H "Authorization: Bearer YOUR_OPEN_WEBUI_API_KEY" http://localhost:3000/api/models
```

Документация API (если включён dev): http://localhost:3000/docs .

---

### 3.2 Langfuse

| | |
|--|--|
| **Где** | Контейнеры из `./langfuse/docker-compose.yml`. Веб-интерфейс и API — сервис `langfuse-web`. |
| **URL с хоста** | **http://localhost:3100** |
| **URL из контейнера (Pipelines)** | **http://host.docker.internal:3100** (то же самое указывается в пайплайне как `LANGFUSE_HOST`). |

**Авторизация API:** Public Key + Secret Key из Langfuse UI: проект → **Project Settings → API Keys** (Create new). Public в заголовке или в URL, Secret — только в секретных полях (env пайплайна / MCP).

**Полезные эндпоинты:**

| Метод | Путь | Описание |
|-------|------|----------|
| GET | `/api/public/health` | Проверка живости (без ключа). |
| Остальные API | под `/api/...` | По [документации Langfuse](https://langfuse.com/docs); для ингреста трейсов пайплайн использует SDK/API с ключами. |

Пример проверки с хоста:

```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3100/api/public/health
# ожидается 200
```

---

### 3.3 Pipelines (Open WebUI Pipelines)

| | |
|--|--|
| **Где** | Контейнер `pipelines`. |
| **URL с хоста** | **http://localhost:9099** |
| **URL из Open WebUI (в Docker)** | **http://host.docker.internal:9099** — этот адрес указывается в Open WebUI в настройках Connections и Pipelines. |

**Авторизация:** пароль по умолчанию `0p3n-w3bu!` (в Open WebUI в настройках подключения к Pipelines указывается как пароль связи).

**Роль:** прокси между Open WebUI и бэкендами (Ollama, OpenAI и т.д.). Внутри Pipelines подключается пайплайн Langfuse, который отправляет трейсы на `LANGFUSE_HOST` (http://host.docker.internal:3100) с ключами `LANGFUSE_PUBLIC_KEY` и `LANGFUSE_SECRET_KEY`.

Прямые HTTP-эндпоинты Pipelines для «ручных» вызовов в этом гайде не перечисляются — достаточно знать базовый URL и то, что Open WebUI обращается к нему как к OpenAI-совместимому API.

---

## 4. Сводная таблица: куда стучаться

| Откуда | Open WebUI | Langfuse | Pipelines |
|--------|------------|----------|-----------|
| **Браузер / хост** | http://localhost:3000 | http://localhost:3100 | http://localhost:9099 |
| **Контейнер (напр. Pipelines)** | http://host.docker.internal:3000 | http://host.docker.internal:3100 | http://host.docker.internal:9099 |
| **Cursor (MCP)** | через MCP «Open WebUI» → по env `OPENWEBUI_BASE_URL` (обычно http://localhost:3000) | через MCP «Langfuse Prompts» → по env `LANGFUSE_BASEURL` (обычно http://localhost:3100) | не вызывается из MCP |

---

## 5. Где брать ключи и что куда подставлять

| Ключ / настройка | Где взять | Куда подставить |
|------------------|-----------|------------------|
| **Open WebUI API key** | Open WebUI → Settings → Account → Create new API key | 1) `.cursor/mcp.json` → `OPENWEBUI_API_KEY`. 2) Любые скрипты/Postman, вызывающие `/api/*` с заголовком `Authorization: Bearer <key>`. |
| **Langfuse Public Key** | Langfuse → проект → Project Settings → API Keys (Create new) | 1) Пайплайн Langfuse в Open WebUI (Settings → Pipelines). 2) `.cursor/mcp.json` → `LANGFUSE_PUBLIC_KEY`. |
| **Langfuse Secret Key** | Там же | 1) Пайплайн Langfuse. 2) `.cursor/mcp.json` → `LANGFUSE_SECRET_KEY`. |
| **Pipelines пароль** | Дефолт: `0p3n-w3bu!` | Open WebUI → Admin → Settings → Connections → связь с URL Pipelines: поле пароля. |

В пайплайне Langfuse в Open WebUI обязательно указать **LANGFUSE_HOST** = `http://host.docker.internal:3100` (без слэша в конце), чтобы контейнер Pipelines достучался до Langfuse на хосте.

---

## 6. MCP в Cursor

- **Конфиг:** `.cursor/mcp.json`.
- **Серверы:**
  - **Langfuse Prompts** — `mcp-servers/langfuse/build/index.js`, env: `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASEURL` (http://localhost:3100).
  - **Open WebUI** — `mcp-servers/openwebui/index.js`, env: `OPENWEBUI_BASE_URL` (http://localhost:3000), `OPENWEBUI_API_KEY`.

После смены ключей в `.cursor/mcp.json` перезапусти Cursor или сделай Reload Window.

Инструменты доступны в Composer (Agent): список моделей/чатов, отправка сообщения в модель (Open WebUI); список и получение промптов Langfuse (Langfuse Prompts).

---

## 7. Запуск и остановка

**Запуск всего (после установки Docker):**

```bash
./start-all.sh
```

Или по отдельности:

```bash
# Langfuse
cd langfuse && docker compose up -d && cd ..

# Open WebUI (если ещё не создан контейнер)
docker run -d -p 3000:8080 --add-host=host.docker.internal:host-gateway \
  -v open-webui:/app/backend/data --name open-webui --restart always \
  ghcr.io/open-webui/open-webui:main

# Pipelines
docker run -d -p 9099:9099 --add-host=host.docker.internal:host-gateway \
  -v pipelines:/app/pipelines --name pipelines --restart always \
  ghcr.io/open-webui/pipelines:main
```

**Остановка:**

```bash
docker stop open-webui pipelines
cd langfuse && docker compose down && cd ..
```

**Повторный старт без пересоздания:**

```bash
docker start open-webui pipelines
cd langfuse && docker compose up -d
```

---

## 8. Краткий чеклист «всё на месте»

| Проверка | Команда / действие |
|----------|--------------------|
| Open WebUI отвечает | `curl -s -o /dev/null -w "%{http_code}" http://localhost:3000` → 200 или 302 |
| Langfuse отвечает | `curl -s -o /dev/null -w "%{http_code}" http://localhost:3100/api/public/health` → 200 |
| Pipelines поднят | `docker ps \| grep pipelines` |
| Трейсы в Langfuse | В Open WebUI чат вести через подключение с URL Pipelines (9099), пайплайн Langfuse включён, ключи и LANGFUSE_HOST заданы. |
| MCP в Cursor | Ключи в `.cursor/mcp.json` подставлены, Cursor перезапущен; в Composer видны серверы Langfuse Prompts и Open WebUI. |

Если что-то из этого не сходится — смотри раздел «Если трейсы не появляются» в [README.md](README.md) и логи: `docker logs -f pipelines`, `docker logs -f open-webui`, `cd langfuse && docker compose logs -f langfuse-web`.
