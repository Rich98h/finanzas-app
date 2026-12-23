# Finanzas CR

A personal finance app for Costa Rica. It reads bank notification emails from Gmail, turns them into categorized transactions, and shows monthly spending in colones and dollars. The frontend is a mobile-first PWA, and its interface is in Spanish.

![React](https://img.shields.io/badge/React_18-20232A?logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white)
![Python](https://img.shields.io/badge/Python_3.11-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)

<p align="center">
  <img src="docs/screenshots/dashboard.png" width="250" alt="Dashboard with monthly totals in colones and dollars and top merchants">
  <img src="docs/screenshots/movimientos.png" width="250" alt="Transaction list grouped by day, with search and month filters">
  <img src="docs/screenshots/categorias.png" width="250" alt="Spending broken down by category">
</p>
<p align="center"><sub>Screenshots use made-up data.</sub></p>

## Why

Costa Rican banks email a notification for each card purchase or SINPE transfer, but every bank uses its own format. This project collects those emails in one place, so tracking expenses doesn't depend on typing them in by hand.

## Features

- **Six bank email formats** parsed with dedicated rules: BAC (card and SINPE), BCR (card, account transfers and SINPE) and CrediSiman.
- **LLM fallback** for other senders, or when a parser fails, with a cap of 200 calls per sync.
- **Automatic categories**, with rules each user can define and re-apply.
- **CRC and USD totals**, combined using the exchange rate published by Costa Rica's Ministry of Finance.
- **Manual transactions**, editing, bulk recategorization, and the option to exclude items from totals.
- **Encrypted amounts, merchants and card numbers**, with a 12-word recovery phrase.
- **Installable PWA** with light and dark themes.

## How it works

```mermaid
flowchart LR
    G[Gmail API<br/>read-only] --> B[FastAPI backend]
    B --> P{Known sender?}
    P -- yes --> R[Bank parser]
    P -- no --> L[LLM via OpenRouter]
    R -. parse fails .-> L
    R --> D[(Supabase<br/>Postgres + RLS)]
    L --> D
    D <--> W[React PWA<br/>encrypts and decrypts]
```

1. The user starts a sync. The backend searches Gmail for messages from that user's bank senders.
2. Each email goes to its bank's parser, or to the LLM if there isn't one or it fails. LLM output is validated before it is saved.
3. A category is assigned in this order: the user's rules, the LLM's suggestion, then built-in rules.
4. A SHA-256 hash of the Gmail message ID prevents duplicates without storing the ID itself.
5. The browser encrypts new rows and derives every view from the decrypted data.

## Security and privacy

| Area | Approach |
|---|---|
| Transaction data | AES-256-GCM in the browser. A random master key is wrapped with a key derived from the password (Argon2id, with PBKDF2 as fallback) and kept only in memory. |
| Gmail access | Read-only scope. Refresh tokens are encrypted with AES-GCM before they are stored. |
| Data isolation | Row Level Security policies on user tables, plus JWT validation on private endpoints. |
| Prompt injection | Email text is delimited as untrusted input, and the LLM's result is checked before it is used. |

**Known limits.** This is not end-to-end encryption. The backend reads the emails and saves new transactions in plain text; the browser encrypts them the next time the app is unlocked. Emails handled by the fallback are sent to OpenRouter.

## Project structure

```
├── main.py                 # FastAPI app and endpoints
├── sincronizar.py          # Sync pipeline: parser first, LLM as fallback
├── parsers.py              # One parser per bank email format
├── llm_parser.py           # LLM extraction and validation
├── categorizador.py        # Built-in category rules
├── gmail_*.py              # OAuth, API client and encrypted token storage
├── tipos_cambio_store.py   # Exchange rates
├── tests/                  # Backend tests (pytest)
├── supabase/migrations/    # Database schema and RLS policies
└── frontend/src/
    ├── crypto/             # Encryption, key derivation, recovery phrase
    ├── hooks/              # Data fetching and derived state
    ├── components/
    └── pages/
```

## Running locally

You need Python 3.11, Node.js, a Supabase project and a Google Cloud OAuth client with the Gmail API enabled.

> **Note:** the migrations in this repo don't yet cover the full schema (see [Status](#status)), so a new Supabase project needs those tables created by hand.

**Backend**

```bash
git clone https://github.com/Rich98h/finanzas-app.git
cd finanzas-app
python -m venv venv
venv\Scripts\activate          # macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --env-file .env
```

`.env` in the project root:

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_KEY` | `service_role` key. Backend only, never expose it |
| `SUPABASE_JWT_SECRET` | Only for projects with legacy HS256 tokens |
| `GMAIL_CREDENTIALS_JSON` | Google OAuth client, as JSON |
| `GMAIL_TOKEN_ENCRYPTION_KEY` | 32 bytes in base64 (`openssl rand -base64 32`) |
| `GMAIL_OAUTH_STATE_SECRET` | Random string, 32 characters or more |
| `BACKEND_BASE_URL` | `http://localhost:8000` |
| `FRONTEND_URL` | `http://localhost:5173` |
| `OPENROUTER_API_KEY` | Optional. Enables the LLM fallback |

**Frontend**

```bash
cd frontend
npm install
npm run dev
```

`frontend/.env.local`:

| Variable | Purpose |
|---|---|
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_KEY` | Public anon key |
| `VITE_API_URL` | `http://localhost:8000` |

**Tests**

```bash
pip install pytest
python -m pytest tests/ -q
```

## Status

A personal project under active development. Next up:

- [ ] Screens for connecting Gmail and managing bank senders (the API endpoints already exist)
- [ ] Migrations for `user_gmail_tokens`, `user_bank_senders`, `sync_runs` and `tipos_cambio`, and for the `excluido` column
- [ ] Use the live exchange rate in every chart (some still use a fixed one)
- [ ] Frontend tests

## Author

**Ricardo Herrera** · [@Rich98h](https://github.com/Rich98h)
