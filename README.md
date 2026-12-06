# Aqua Community

Aqua Community is a full-stack discussion, media-feed, messaging, and long-form publishing platform built with React, Vite, Express, WebSockets, SQLite (`node:sqlite`), and Firebase Authentication.

It now includes a scoped, Bearer-authenticated **REST API v1 (`/api/v1`)** so AI assistants and automation tools can read and write articles, manage comments, and inspect public user profiles safely.

---

## Setup & Running Locally

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and set the values you need:

```bash
cp .env.example .env
```

Key environment variables:

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP server port (defaults to `3000`). |
| `APP_URL` | Base public origin (e.g. `http://localhost:3000`). |
| `AQUA_DB_PATH` | Optional SQLite file path (defaults to `data/aqua.db`). |
| `GEMINI_API_KEY` | Optional server-side Gemini API key for existing AI tools. |
| `API_V1_CORS_ORIGINS` | Comma-separated allowlist of origins permitted to make browser requests to `/api/v1` (e.g. `https://assistant.example.com,http://localhost:3000`). Wildcard `*` is rejected. |
| `API_V1_RATE_LIMIT_PER_MIN` | Default per-minute rate limit assigned to new API keys (defaults to `120`). |
| `API_V1_DEFAULT_AUTHOR_UID` | Optional fallback user UID credited when a key is not tied to a specific user (defaults to the site admin account). |
| `API_V1_DEFAULT_COMMUNITY_SLUG` | Default community slug for AI-created articles when `communitySlug` is omitted (defaults to `aqua-general`). |

### 3. Start the development server

```bash
npm run dev
```

The app runs on `http://localhost:3000`.

> **Data Store Note:** `/api/v1`, API keys, and audit logs persist in the Express SQLite database (`data/aqua.db`) because the project's Firebase project uses Starter Tier auth-only server verification without a server-side GCP service account for Firestore.

---

## Managing API Keys

All `/api/v1/*` endpoints require a `Bearer` token in the `Authorization` header. Raw keys (`aq_live_...`) are shown **only once** at creation or rotation and stored in SQLite solely as SHA-256 hashes.

Each key has one of two scopes:
- `read-only` — Allowed on `GET` endpoints only. Write methods (`POST`, `PUT`, `PATCH`, `DELETE`) return `403 Forbidden`.
- `read-write` — Allowed on all `/api/v1` read and write endpoints. Every write operation is written to `api_audit_logs`.

### Option A: CLI Tool

```bash
# Create a read-write API key (prints raw key once)
npm run api-keys -- create --name "AI Assistant" --scope read-write

# Create a read-only API key with a custom per-minute limit
npm run api-keys -- create --name "Indexer" --scope read-only --limit 60

# List all keys (metadata only — never shows raw keys)
npm run api-keys -- list

# Rotate an existing key (revokes old key and prints a replacement raw key)
npm run api-keys -- rotate --id <key_id>

# Revoke a key immediately
npm run api-keys -- revoke --id <key_id>

# Inspect recent write audit logs
npm run api-keys -- logs --limit 25
```

### Option B: Admin UI

Sign in with the site owner/admin account (`role === 'admin'`), open **Settings** (`/settings`), and scroll to **REST API Keys (AI Assistant Access)** to create, copy, rotate, or revoke keys and view recent write audit logs.

---

## OpenAPI / Swagger Documentation

When the server is running:
- **Interactive Swagger UI:** `http://localhost:3000/api/docs`
- **Raw OpenAPI 3.0.3 JSON:** `http://localhost:3000/api/openapi.json`

---

## Example `curl` Requests

Export your key once into your shell session:

```bash
export AQUA_API_KEY="aq_live_paste_your_key_here"
```

### List articles (with pagination, search, author, tag, and date filters)

```bash
curl -sS "http://localhost:3000/api/v1/articles?page=1&limit=10&q=reef&tag=guide" \
  -H "Authorization: Bearer $AQUA_API_KEY"
```

### Get a single article by ID or slug (includes author & approved comments)

```bash
curl -sS "http://localhost:3000/api/v1/articles/my-article-slug" \
  -H "Authorization: Bearer $AQUA_API_KEY"
```

### Create a new article (`read-write` scope required)

```bash
curl -sS -X POST "http://localhost:3000/api/v1/articles" \
  -H "Authorization: Bearer $AQUA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Getting Started with Aqua Telemetry",
    "body": "Here is how to stream live reef water quality readings.",
    "tags": ["telemetry", "guide"],
    "status": "published"
  }'
```

### Update an article (`PATCH` or `PUT`)

```bash
curl -sS -X PATCH "http://localhost:3000/api/v1/articles/<article_id>" \
  -H "Authorization: Bearer $AQUA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Updated Aqua Telemetry Guide",
    "tags": ["telemetry", "updated"]
  }'
```

### Unpublish or soft-delete an article

```bash
# Unpublish (move to draft without deleting)
curl -sS -X DELETE "http://localhost:3000/api/v1/articles/<article_id>?mode=unpublish" \
  -H "Authorization: Bearer $AQUA_API_KEY"

# Soft-delete (default; retains row in database)
curl -sS -X DELETE "http://localhost:3000/api/v1/articles/<article_id>" \
  -H "Authorization: Bearer $AQUA_API_KEY"
```

### List, create, and moderate comments

```bash
# List comments for an article
curl -sS "http://localhost:3000/api/v1/comments?articleId=<article_id>&status=approved" \
  -H "Authorization: Bearer $AQUA_API_KEY"

# Create a comment
curl -sS -X POST "http://localhost:3000/api/v1/comments" \
  -H "Authorization: Bearer $AQUA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "articleId": "<article_id>",
    "body": "Great write-up!"
  }'

# Moderate a comment (approve, hide, or soft_delete)
curl -sS -X PATCH "http://localhost:3000/api/v1/comments/<comment_id>" \
  -H "Authorization: Bearer $AQUA_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "action": "hide",
    "reason": "Off-topic reply"
  }'
```

### List public user profiles

```bash
curl -sS "http://localhost:3000/api/v1/users?page=1&limit=20" \
  -H "Authorization: Bearer $AQUA_API_KEY"
```

---

## Running Automated Tests

```bash
npm test
```

This runs `tests/apiV1.test.ts` against an isolated in-memory SQLite database covering key hashing, missing/invalid/revoked keys, `read-only` scope enforcement (`403`), article and comment CRUD, XSS sanitization, soft-deletes, public-only user projection, explicit CORS, OpenAPI JSON, key rotation, and rate limiting.
