# Security Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers-extended-cc:subagent-driven-development (recommended) or superpowers-extended-cc:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Secure transaction data end-to-end: authenticate `/sync` with Supabase JWTs, lock CORS to the Vercel domain, stamp every row with the owner's `user_id`, encrypt sensitive fields (`monto`, `comercio`, `tarjeta`) client-side with AES-256-GCM, and decrypt them in the browser on every read.

**Architecture:** The Python backend gains JWT validation via `python-jose` — it rejects unauthenticated syncs, extracts the caller's `user_id`, and sets it on every inserted row (using a SHA-256 hash of the Gmail message ID for deduplication instead of the raw ID). After sync, the React frontend runs a post-sync encryption pass: it fetches any rows where `monto_cipher IS NULL`, encrypts them with the in-memory master key using the already-built `encryptTransaction` helper, writes the ciphertext back, and nulls the plaintext columns. All reads go through `decryptTransaction`. Search moves from a DB-level `ilike` to a client-side filter on decrypted values.

**Tech Stack:** Python 3 (FastAPI, `python-jose[cryptography]`), React + Vite (Supabase JS v2, Web Crypto API via existing `encrypted-fields.js`), Supabase (RLS active from migration 0002, `user_keys` table with per-user master keys)

---

> **Deploy note for Tasks 3 and 4:** These two tasks must be pushed to Vercel in the same deployment. Task 3 writes ciphertext; Task 4 reads it. Deploying either alone will break the UI.

---

### Task 0: Database — change cipher columns from bytea to text

**Goal:** The cipher/nonce columns created in migration 0002 are `bytea`, but the JavaScript crypto layer stores base64 strings. This migration changes them to `text` so PostgREST does not mangle the base64 values on insert/read.

**Files:**
- Create: `supabase/migrations/0006_cipher_columns_text.sql`

**Acceptance Criteria:**
- [ ] All six cipher/nonce columns (`monto_cipher`, `monto_nonce`, `comercio_cipher`, `comercio_nonce`, `tarjeta_cipher`, `tarjeta_nonce`) are `text` type in Supabase
- [ ] `email_id_hash` is `text` (already correct in migration 0002, just verify)

**Verify:** In Supabase dashboard → Table Editor → transacciones → click a column name → confirm Type shows `text` for the cipher columns.

**Steps:**

- [ ] **Step 1: Create the migration file**

Create `supabase/migrations/0006_cipher_columns_text.sql`:
```sql
-- Cipher and nonce columns store base64-encoded strings, not raw binary.
-- Changing from bytea to text avoids PostgREST base64/hex encoding conflicts.
alter table transacciones
  alter column monto_cipher    type text using encode(monto_cipher, 'base64'),
  alter column monto_nonce     type text using encode(monto_nonce, 'base64'),
  alter column comercio_cipher type text using encode(comercio_cipher, 'base64'),
  alter column comercio_nonce  type text using encode(comercio_nonce, 'base64'),
  alter column tarjeta_cipher  type text using encode(tarjeta_cipher, 'base64'),
  alter column tarjeta_nonce   type text using encode(tarjeta_nonce, 'base64');
```

- [ ] **Step 2: Run migration in Supabase**

> **Manual step:** Go to Supabase dashboard → SQL Editor → paste the SQL above → click Run.
>
> If the columns are already empty (no data in them yet), this simpler version also works:
> ```sql
> alter table transacciones
>   alter column monto_cipher    type text,
>   alter column monto_nonce     type text,
>   alter column comercio_cipher type text,
>   alter column comercio_nonce  type text,
>   alter column tarjeta_cipher  type text,
>   alter column tarjeta_nonce   type text;
> ```

- [ ] **Step 3: Commit the migration file**

```bash
git add supabase/migrations/0006_cipher_columns_text.sql
git commit -m "migration: change cipher columns from bytea to text"
```

---

### Task 1: Backend — JWT auth, CORS lockdown, user_id threading, email_id_hash

**Goal:** `/sync` rejects requests without a valid Supabase JWT; every inserted row carries the caller's `user_id`; CORS is restricted to the Vercel frontend; Gmail message IDs are stored only as SHA-256 hashes.

**Files:**
- Modify: `requirements.txt`
- Modify: `main.py`
- Modify: `sincronizar.py`
- Modify: `base_datos.py`
- Create: `tests/__init__.py`
- Create: `tests/test_auth.py`

**Acceptance Criteria:**
- [ ] `POST /sync` without `Authorization` header returns `401`
- [ ] `POST /sync` with a malformed token returns `401`
- [ ] `POST /sync` with a valid token returns `200`
- [ ] Inserted rows have `user_id` set and `email_id` null, `email_id_hash` set to the SHA-256 of the Gmail message ID
- [ ] CORS only allows `https://finanzas-app-eight-red.vercel.app`

**Verify:** `python -m pytest tests/test_auth.py -v` → 3 passed

**Steps:**

- [ ] **Step 1: Install python-jose**

Add to `requirements.txt` (after the `fastapi` line):
```
python-jose[cryptography]==3.3.0
```

Install locally:
```bash
pip install "python-jose[cryptography]==3.3.0"
```

- [ ] **Step 2: Write the failing tests**

Create `tests/__init__.py` (empty file).

Create `tests/test_auth.py`:
```python
import pytest
from fastapi.testclient import TestClient
from unittest.mock import patch, MagicMock
import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

# Set a dummy JWT secret before importing the app so it doesn't crash
os.environ.setdefault("SUPABASE_JWT_SECRET", "test-secret-key-at-least-32-chars-long!!")

from main import app

client = TestClient(app)


def test_sync_without_token_returns_401():
    response = client.post("/sync")
    assert response.status_code == 401


def test_sync_with_invalid_token_returns_401():
    response = client.post(
        "/sync",
        headers={"Authorization": "Bearer not.a.valid.jwt.token"}
    )
    assert response.status_code == 401


def test_sync_with_valid_token_returns_200():
    fake_user_id = "00000000-0000-0000-0000-000000000001"
    with patch("main._run_sync"), \
         patch("main._decode_jwt", return_value=fake_user_id):
        response = client.post(
            "/sync",
            headers={"Authorization": "Bearer any.token.here"}
        )
    assert response.status_code == 200
    assert response.json()["status"] in ("iniciado", "en_progreso")
```

- [ ] **Step 3: Run tests — expect FAIL**

```bash
python -m pytest tests/test_auth.py -v
```
Expected: all three tests FAIL (endpoint does not validate tokens yet).

- [ ] **Step 4: Add JWT helpers and CORS config to main.py**

At the top of `main.py`, add to the existing imports:
```python
from fastapi import HTTPException, Header
from jose import jwt, JWTError
```

After the existing `import os` line, add:
```python
SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET", "")
FRONTEND_URL = os.getenv("FRONTEND_URL", "https://finanzas-app-eight-red.vercel.app")
```

Add this function anywhere before the route definitions:
```python
def _decode_jwt(token: str) -> str:
    """Validates a Supabase JWT and returns the user_id (sub claim). Raises HTTP 401 on failure."""
    try:
        payload = jwt.decode(
            token,
            SUPABASE_JWT_SECRET,
            algorithms=["HS256"],
            audience="authenticated",
        )
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Token missing sub claim")
        return user_id
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
```

- [ ] **Step 5: Lock down CORS**

Replace the existing `app.add_middleware(CORSMiddleware, ...)` block with:
```python
app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_URL],
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type", "apikey", "X-Client-Info"],
)
```

- [ ] **Step 6: Add user_id to _run_sync and update the scheduler**

Replace the existing `_run_sync` function with:
```python
def _run_sync(user_id: str | None = None):
    """Runs a full Gmail sync. user_id is None for scheduled runs (no per-user targeting yet)."""
    if _sync_state["en_progreso"]:
        return
    _sync_state["en_progreso"] = True
    _sync_state["ultimo_error"] = None
    try:
        _preparar_credenciales()
        resultado = sincronizar(user_id)
        _sync_state["ultima_vez"] = datetime.now(timezone.utc).isoformat()
        _sync_state["ultimo_resultado"] = resultado
    except Exception as e:
        _sync_state["ultimo_error"] = str(e)
        print(f"[sync] Error: {e}")
    finally:
        _sync_state["en_progreso"] = False
```

In the `lifespan` function, update the scheduler line to:
```python
scheduler.add_job(lambda: _run_sync(None), "interval", hours=6,
                  id="sync_periodico", replace_existing=True)
```

- [ ] **Step 7: Update the /sync endpoint**

Replace the existing `trigger_sync` function with:
```python
@app.post("/sync")
async def trigger_sync(authorization: str = Header(None)):
    """Triggers a manual sync. Requires a valid Supabase session JWT."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Authorization header")
    token = authorization.removeprefix("Bearer ")
    user_id = _decode_jwt(token)

    if _sync_state["en_progreso"]:
        return {"status": "en_progreso", "message": "Ya hay una sincronización en curso."}

    loop = asyncio.get_event_loop()
    loop.run_in_executor(None, _run_sync, user_id)
    return {"status": "iniciado", "message": "Sincronización iniciada."}
```

- [ ] **Step 8: Update sincronizar.py to accept and forward user_id**

Change the function signature from `def sincronizar():` to:
```python
def sincronizar(user_id=None):
```

In the same file, find the line `resultado = guardar_transaccion(transaccion, email_id)` and change it to:
```python
resultado = guardar_transaccion(transaccion, email_id, user_id)
```

- [ ] **Step 9: Update base_datos.py to use user_id and email_id_hash**

Add `import hashlib` at the top of `base_datos.py` (after the existing imports).

Add this helper function before `guardar_transaccion`:
```python
def _hash_email_id(email_id: str) -> str:
    """SHA-256 of the Gmail message ID — used for dedup without storing plaintext IDs."""
    return hashlib.sha256(email_id.encode()).hexdigest()
```

Replace the `guardar_transaccion` function with:
```python
def guardar_transaccion(transaccion, email_id, user_id=None):
    """
    Guarda una transacción en la base de datos.
    Usa email_id_hash (SHA-256) para detectar duplicados sin guardar el ID en texto claro.
    user_id asocia la fila al usuario que disparó el sync.
    """
    try:
        tipo = transaccion.get('tipo', 'COMPRA')
        categoria = categorizar(transaccion.get('comercio', ''), tipo)

        registro = {
            'banco':          transaccion['banco'],
            'comercio':       transaccion['comercio'],
            'monto':          float(transaccion['monto']) if transaccion['monto'] != 'N/A' else 0,
            'moneda':         transaccion['moneda'],
            'fecha':          transaccion['fecha'],
            'tipo':           tipo,
            'tarjeta':        transaccion.get('tarjeta', 'N/A'),
            'estado':         transaccion.get('estado', 'Aprobada'),
            'email_id':       None,
            'email_id_hash':  _hash_email_id(email_id),
            'categoria':      categoria,
        }
        if user_id:
            registro['user_id'] = user_id

        supabase.table('transacciones').insert(registro).execute()
        return True

    except Exception as e:
        if 'duplicate' in str(e).lower() or 'unique' in str(e).lower():
            return False
        print(f"Error al guardar: {e}")
        return False
```

- [ ] **Step 10: Run tests — expect PASS**

```bash
python -m pytest tests/test_auth.py -v
```
Expected:
```
PASSED tests/test_auth.py::test_sync_without_token_returns_401
PASSED tests/test_auth.py::test_sync_with_invalid_token_returns_401
PASSED tests/test_auth.py::test_sync_with_valid_token_returns_200
3 passed
```

- [ ] **Step 11: Add FRONTEND_URL to Render environment variables**

> **Manual step:** Go to Render dashboard → your service → Environment → Add variable:
> - Key: `FRONTEND_URL`
> - Value: `https://finanzas-app-eight-red.vercel.app`
>
> Render will redeploy automatically after saving.

- [ ] **Step 12: Commit**

```bash
git add requirements.txt main.py sincronizar.py base_datos.py tests/
git commit -m "feat: JWT auth on /sync, CORS lockdown, user_id + email_id_hash on transactions"
```

---

### Task 2: Frontend — send JWT header with sync request

**Goal:** The `useSyncButton` hook sends the caller's Supabase session token in the `Authorization` header when triggering a sync, and shows an error state if no session is available.

**Files:**
- Modify: `frontend/src/pages/Dashboard.jsx`

**Acceptance Criteria:**
- [ ] `POST /sync` from the frontend includes `Authorization: Bearer <token>` header
- [ ] If `getSession()` returns no session, the sync stops and shows error state
- [ ] `GET /sync/status` polling is unchanged (no auth header needed)

**Verify:** In browser DevTools (F12) → Network tab → click Sync → find the POST to `/sync` → Headers tab → confirm `Authorization: Bearer eyJ...` is present.

**Steps:**

- [ ] **Step 1: Add supabase import to Dashboard.jsx**

At the top of `frontend/src/pages/Dashboard.jsx`, add:
```javascript
import { supabase } from '../lib/supabase'
```

- [ ] **Step 2: Update the sincronizar function inside useSyncButton**

Find the `sincronizar` function inside `useSyncButton` (around line 58) and replace it:
```javascript
const sincronizar = async () => {
  if (estado === 'syncing') return
  setEstado('syncing')
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) {
      setEstado('error')
      setTimeout(() => setEstado('idle'), 3000)
      return
    }
    const res = await fetch(`${API_URL}/sync`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${session.access_token}` },
    })
    if (!res.ok) {
      setEstado('error')
      setTimeout(() => setEstado('idle'), 3000)
      return
    }
    iniciarPoll()
  } catch {
    setEstado('error')
    setTimeout(() => setEstado('idle'), 3000)
  }
}
```

- [ ] **Step 3: Verify in browser**

```bash
cd frontend && npm run dev
```
Log in, open DevTools → Network tab. Click the Sync button. Find the POST request to your backend URL. Under Headers → Request Headers, confirm `Authorization: Bearer eyJ...` is present.

- [ ] **Step 4: Commit**

```bash
git add frontend/src/pages/Dashboard.jsx
git commit -m "feat: send Supabase JWT with /sync request"
```

---

### Task 3: Frontend — post-sync encryption and startup encryption pass

**Goal:** After sync finishes, and on every login, the frontend encrypts any plaintext rows in Supabase using the in-memory master key; after encryption, the plaintext `monto`/`comercio`/`tarjeta` columns are set to null.

**Files:**
- Modify: `frontend/src/lib/supabase.js`
- Modify: `frontend/src/pages/Dashboard.jsx`
- Modify: `frontend/src/components/RequireUnlocked.jsx`

**Acceptance Criteria:**
- [ ] After triggering a sync, new rows in Supabase have `monto = null`, `comercio = null`, `tarjeta = null`, and non-null values in `monto_cipher`, `comercio_cipher`, `tarjeta_cipher`
- [ ] On login, any pre-existing unencrypted rows are encrypted automatically within a few seconds
- [ ] If the master key is not in memory, `encryptPendingRows` is never called

**Verify:** Trigger a sync from the app. Then go to Supabase dashboard → Table Editor → transacciones. The most recent rows should show null for `monto`/`comercio`/`tarjeta` and base64 strings in the cipher columns.

**Steps:**

- [ ] **Step 1: Add encryptPendingRows to supabase.js**

Add these imports at the top of `frontend/src/lib/supabase.js`:
```javascript
import { encryptTransaction } from '../crypto/encrypted-fields.js'
```

Add this function at the end of `frontend/src/lib/supabase.js`:
```javascript
export async function encryptPendingRows(masterKey) {
  if (!masterKey) return 0
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return 0

  const { data: rows, error } = await supabase
    .from('transacciones')
    .select('id, monto, comercio, tarjeta')
    .eq('user_id', user.id)
    .is('monto_cipher', null)
    .limit(500)

  if (error || !rows?.length) return 0

  let count = 0
  for (const row of rows) {
    try {
      const encrypted = await encryptTransaction(masterKey, {
        monto:    row.monto    ?? 0,
        comercio: row.comercio ?? '',
        tarjeta:  row.tarjeta  ?? '',
      })
      await supabase
        .from('transacciones')
        .update({ ...encrypted, monto: null, comercio: null, tarjeta: null })
        .eq('id', row.id)
      count++
    } catch (e) {
      console.error('[encryptPendingRows] failed on row', row.id, e)
    }
  }
  return count
}
```

- [ ] **Step 2: Call encryptPendingRows after sync in Dashboard.jsx**

At the top of `frontend/src/pages/Dashboard.jsx`, add these imports:
```javascript
import { encryptPendingRows } from '../lib/supabase'
import { getMasterKey } from '../crypto/keys'
```

Inside `iniciarPoll`, in the `if (!data.en_progreso)` block, add the encryption call right after `setEstado('done')` and before `queryClient.invalidateQueries`:
```javascript
setEstado('done')
// Encrypt any plaintext rows the backend just inserted
encryptPendingRows(getMasterKey()).catch(console.error)
queryClient.invalidateQueries({ queryKey: ['transacciones'] })
```

- [ ] **Step 3: Call encryptPendingRows in RequireUnlocked**

Replace the entire contents of `frontend/src/components/RequireUnlocked.jsx` with:
```javascript
import { useEffect } from 'react'
import { Navigate } from 'react-router-dom'
import { isUnlocked, getMasterKey } from '../crypto/keys.js'
import { encryptPendingRows } from '../lib/supabase.js'

export default function RequireUnlocked({ children }) {
  useEffect(() => {
    encryptPendingRows(getMasterKey()).catch(console.error)
  }, [])

  if (!isUnlocked()) return <Navigate to="/login" state={{ motivo: 'sesion_expirada' }} replace />
  return children
}
```

- [ ] **Step 4: Commit**

```bash
git add frontend/src/lib/supabase.js frontend/src/pages/Dashboard.jsx frontend/src/components/RequireUnlocked.jsx
git commit -m "feat: post-sync and login encryption pass for plaintext rows"
```

---

### Task 4: Frontend — read from cipher columns, client-side decrypt and search

**Goal:** `fetchTransacciones` selects the cipher columns instead of plaintext sensitive fields, decrypts them in the browser, and filters by `comercio` client-side; the plaintext `monto`/`comercio`/`tarjeta` columns are never read from the database.

**Files:**
- Modify: `frontend/src/lib/supabase.js`
- Modify: `frontend/src/hooks/useTransacciones.js`
- Modify: `frontend/src/hooks/useDashboard.js`

**Acceptance Criteria:**
- [ ] The Supabase query for transactions does NOT select `monto`, `comercio`, or `tarjeta` plaintext columns
- [ ] All transactions display correct values for amount, merchant name, and card in the UI
- [ ] Searching by merchant name in the Transacciones page still works
- [ ] The Dashboard (totals, top merchants, charts) shows correct figures based on decrypted amounts

**Verify:** DevTools → Network → find the Supabase fetch for `transacciones` → Response tab: the JSON should contain `monto_cipher` but no `monto` field (or `monto` should be absent from the SELECT list).

**Steps:**

- [ ] **Step 1: Add decryptTransaction import to supabase.js**

Add to the existing import at the top of `frontend/src/lib/supabase.js`:
```javascript
import { encryptTransaction, decryptTransaction } from '../crypto/encrypted-fields.js'
```
(Replace the import added in Task 3 that only imported `encryptTransaction`.)

- [ ] **Step 2: Replace fetchTransacciones in supabase.js**

Replace the entire `fetchTransacciones` function with:
```javascript
export async function fetchTransacciones({ mes, banco, moneda, tipo, categoria, busqueda } = {}, masterKey = null) {
  let q = supabase
    .from('transacciones')
    .select([
      'id', 'banco', 'moneda', 'fecha', 'tipo', 'estado', 'categoria',
      'creado_en', 'user_id',
      'monto_cipher', 'monto_nonce',
      'comercio_cipher', 'comercio_nonce',
      'tarjeta_cipher', 'tarjeta_nonce',
    ].join(','))
    .order('creado_en', { ascending: false })
    .limit(10000)

  if (banco)     q = q.eq('banco', banco)
  if (moneda)    q = q.eq('moneda', moneda)
  if (tipo)      q = q.eq('tipo', tipo)
  if (categoria) q = q.eq('categoria', categoria)

  const { data, error } = await q
  if (error) throw error

  let rows = data || []

  // Decrypt sensitive fields using the in-memory master key
  if (masterKey) {
    rows = await Promise.all(
      rows.map(row =>
        row.monto_cipher
          ? decryptTransaction(masterKey, row)
          : row
      )
    )
  }

  // Client-side search on decrypted comercio (replaces DB-level ilike)
  if (busqueda) {
    const term = busqueda.toLowerCase()
    rows = rows.filter(r => (r.comercio || '').toLowerCase().includes(term))
  }

  // Client-side month filter (fecha stored as formatted text, not a DB date)
  if (mes) {
    const [year, month] = mes.split('-').map(Number)
    rows = rows.filter(row => {
      const d = parseFecha(row.fecha)
      if (!d) return false
      return d.getFullYear() === year && d.getMonth() + 1 === month
    })
  }

  rows.sort((a, b) => {
    const da = parseFecha(a.fecha)
    const db = parseFecha(b.fecha)
    if (!da && !db) return 0
    if (!da) return 1
    if (!db) return -1
    return db - da
  })

  return rows
}
```

- [ ] **Step 3: Update fetchTransaccionesMes to forward masterKey**

Find `fetchTransaccionesMes` in `supabase.js` and replace it:
```javascript
export async function fetchTransaccionesMes(mesStr, masterKey = null) {
  return fetchTransacciones({ mes: mesStr }, masterKey)
}
```

- [ ] **Step 4: Pass getMasterKey in useTransacciones.js**

Add this import to `frontend/src/hooks/useTransacciones.js`:
```javascript
import { getMasterKey } from '../crypto/keys'
```

Find the `useQuery` call that calls `fetchTransacciones(filtros)` and update it:
```javascript
queryFn: () => fetchTransacciones(filtros, getMasterKey()),
```

- [ ] **Step 5: Pass getMasterKey in useDashboard.js**

Add this import to `frontend/src/hooks/useDashboard.js`:
```javascript
import { getMasterKey } from '../crypto/keys'
```

Find both `fetchTransaccionesMes(mesActual)` and `fetchTransaccionesMes(mesAnterior)` calls and update them:
```javascript
queryFn: () => fetchTransaccionesMes(mesActual, getMasterKey()),
// ...
queryFn: () => fetchTransaccionesMes(mesAnterior, getMasterKey()),
```

- [ ] **Step 6: Verify the full app**

```bash
cd frontend && npm run dev
```

Log in and check:
1. Dashboard loads — totals, charts, and top merchants show correct values
2. Transacciones page loads — merchant names and amounts are visible
3. Search bar filters results correctly when you type a merchant name
4. DevTools → Network → Supabase request for `transacciones` → Response: confirm `monto_cipher` is present and `monto` is absent from the payload

- [ ] **Step 7: Remove categorizarTodas from supabase.js**

The `categorizarTodas` function reads the plaintext `comercio` column to auto-categorize. After encryption that column is null, so the function would incorrectly mark all transactions as 'Otros'. Auto-categorization now happens at insert time in the Python backend (`categorizador.py`), so this function is no longer needed.

Delete the `categorizarTodas` export from `frontend/src/lib/supabase.js`. If it is imported anywhere else (search the codebase with `grep -r "categorizarTodas" frontend/src`), remove those imports and usages too.

- [ ] **Step 8: Commit**

```bash
git add frontend/src/lib/supabase.js frontend/src/hooks/useTransacciones.js frontend/src/hooks/useDashboard.js
git commit -m "feat: client-side decrypt and search on encrypted transaction fields"
```

---

## End-to-End Test Checklist

After all four tasks are deployed (backend to Render, frontend to Vercel):

1. **RLS:** Log into Supabase with a second test account (create one via `/signup`). Open the Supabase Table Editor as that user — they should see zero rows in `transacciones`.

2. **JWT enforcement:** Open a terminal and run:
   ```bash
   curl -X POST https://finanzas-app-cm4j.onrender.com/sync
   ```
   Expected: `{"detail":"Missing Authorization header"}` with HTTP 401.

3. **Encryption at rest:** Trigger a sync from the app. Then open Supabase Table Editor → transacciones. The newest rows should show:
   - `monto`: null
   - `comercio`: null
   - `tarjeta`: null
   - `monto_cipher`: a long base64 string like `AB3cXyz...`

4. **App still works:** The UI should show correct amounts and merchant names after decryption.
