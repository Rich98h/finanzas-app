# Security Overhaul Design
Date: 2026-05-13

## Context

Finanzas App CR is a personal finance PWA that reads Gmail bank emails and stores transactions in Supabase. The app is being opened to multiple users and handles real banking data. The goal is to ensure customers that their data cannot be read by the operator or any third party.

## Current State (before this work)

- Supabase RLS is disabled — anyone with the anon key can read all rows
- `POST /sync` has no authentication — anyone who knows the Render URL can trigger a Gmail sync
- `transacciones` stores `monto`, `comercio`, `tarjeta` as plaintext
- The full crypto layer (KDF, AEAD, BIP39, `encrypted-fields.js`, `useEncryption.js`) is already built but not yet wired to the data layer
- Migration `0002_multi_user.sql` is written but has not been applied

## Manual Steps Already Completed

- Migration `0002_multi_user.sql` applied in Supabase SQL Editor:
  - Added `user_id UUID REFERENCES auth.users(id)` to `transacciones`
  - Added cipher columns: `monto_cipher`, `monto_nonce`, `comercio_cipher`, `comercio_nonce`, `tarjeta_cipher`, `tarjeta_nonce`
  - Added `email_id_hash TEXT UNIQUE` for duplicate detection without storing plaintext Gmail IDs
  - Enabled RLS with four policies (SELECT / INSERT / UPDATE / DELETE scoped to `auth.uid() = user_id`)
- `SUPABASE_JWT_SECRET` added to Render environment variables (value from Supabase → Project Settings → API → JWT Secret)

## Architecture

### Threat model

The server (Render + Supabase) is considered untrusted for the purposes of data confidentiality. The encryption key is derived from the user's password and never leaves the browser. Supabase stores only ciphertext for sensitive fields. This means:

- A Supabase database breach exposes only garbled bytes for `monto`, `comercio`, `tarjeta`
- The operator cannot read customer transaction details
- Other users are blocked by RLS even if they obtain the anon key

### Data flow after this work

```
Gmail → Python backend (parses plaintext) → Supabase (inserts plaintext row, user_id set)
                                                          ↓
                                            Frontend detects unencrypted rows
                                                          ↓
                                            Encrypts monto/comercio/tarjeta with master key
                                                          ↓
                                            Writes cipher columns, nulls plaintext columns
                                                          ↓
                                            All subsequent reads: fetch ciphertext → decrypt in browser
```

**Plaintext exposure window:** A newly synced row is readable in plaintext for the seconds between the backend insert and the frontend re-encryption. This is the unavoidable trade-off of having a server-side parser — the server must read plaintext to parse email. After re-encryption the plaintext columns are null.

## Components

### 1. Database (completed manually)

Migration `0002_multi_user.sql` applied. RLS active. No code changes needed here.

### 2. Backend — JWT authentication on `/sync`

**File:** `main.py`

- `POST /sync` reads `Authorization: Bearer <token>` header
- Validates the JWT using `SUPABASE_JWT_SECRET` env var (using `python-jose[cryptography]` pip package)
- Rejects with `401` if token is missing, expired, or invalid
- Extracts `user_id` (the `sub` claim) from the validated token
- Passes `user_id` to `_run_sync(user_id)` and down to `guardar_transaccion()`

**File:** `base_datos.py`

- `guardar_transaccion(transaccion, email_id, user_id)` gains a `user_id` parameter
- Sets `user_id` in the insert payload so RLS allows the insert and rows are scoped correctly
- Duplicate detection shifts to `email_id_hash` (SHA-256 of the Gmail message ID) instead of raw `email_id`, so plaintext Gmail IDs are no longer stored

**File:** `sincronizar.py`

- `sincronizar(user_id)` gains a `user_id` parameter, threads it through to `guardar_transaccion`

**File:** `main.py` CORS

- `allow_origins` changes from `["*"]` to the Vercel frontend URL only (read from `FRONTEND_URL` env var)
- **Manual step required:** Add `FRONTEND_URL` to Render environment variables. The value is your Vercel frontend URL (e.g. `https://finanzas-app.vercel.app`). Find it in your Vercel dashboard.

### 3. Frontend — Send JWT with sync requests

**File:** `frontend/src/pages/Dashboard.jsx` — `useSyncButton` hook

- Before calling `POST /sync`, fetches the current Supabase session via `supabase.auth.getSession()`
- Sends `Authorization: Bearer <access_token>` header with the request
- `GET /sync/status` does NOT need auth — it only exposes "in progress: true/false", no user data

### 4. Frontend — Post-sync encryption

**File:** `frontend/src/lib/supabase.js`

New function `encryptPendingRows(masterKey)`:
- Queries `transacciones` where `monto_cipher IS NULL` and `user_id = auth.uid()`
- For each row, calls `encryptTransaction(masterKey, { monto, comercio, tarjeta })`
- Updates the row: writes the 6 cipher/nonce columns, sets `monto = null`, `comercio = null`, `tarjeta = null`
- Returns the count of rows encrypted

**File:** `frontend/src/pages/Dashboard.jsx` — `useSyncButton`

- After sync status transitions to `done`, calls `encryptPendingRows(getMasterKey())`
- Also calls `encryptPendingRows` inside `RequireUnlocked` (after the master key is confirmed to be in memory) so any rows that missed encryption on a previous session get encrypted on next login

### 5. Frontend — Read from cipher columns

**File:** `frontend/src/lib/supabase.js` — `fetchTransacciones`

- Selects cipher columns instead of plaintext `monto`, `comercio`, `tarjeta`
- After fetching, runs `Promise.all(rows.map(row => decryptTransaction(masterKey, row)))` to decrypt in the browser
- Client-side search filter on decrypted `comercio` replaces the `ilike` DB query
- All other filters (banco, moneda, tipo, categoria, mes) remain as DB-level filters since those columns stay plaintext

## What stays plaintext in the database

These columns are not sensitive enough to justify breaking filter/sort capabilities:

| Column | Reason kept plaintext |
|---|---|
| `banco` | Which bank, not which account |
| `moneda` | CRC or USD |
| `tipo` | COMPRA, SINPE, DEPOSITO |
| `fecha` | Date of transaction |
| `estado` | Aprobada / Rechazada |
| `categoria` | User-assigned label |
| `user_id` | Required for RLS |
| `creado_en` | Insert timestamp |

## Dependencies between components

- Component 2 (backend JWT auth) must be deployed before the frontend sends JWT headers — otherwise the backend rejects requests
- Component 3 (frontend JWT send) depends on Component 2 being live
- Component 4 (post-sync encryption) depends on Component 3 (sync must work before we encrypt results)
- Component 5 (read from cipher columns) must go live at the same time as Component 4 — deploying one without the other breaks the UI

## Testing plan

1. Sign up as a new user, complete sync, open Supabase table editor — `monto`, `comercio`, `tarjeta` columns should be `null`, cipher columns should have base64 data
2. Log in from a second browser session with a different account — that user's query should return zero rows (RLS working)
3. Call `POST /sync` from a terminal without an auth header — should get `401`
4. Call `POST /sync` with a valid but expired token — should get `401`
5. Log out, refresh page, log back in — existing encrypted transactions should decrypt and display correctly
