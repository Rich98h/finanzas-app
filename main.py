import os
import json
import time
import asyncio
import urllib.request
from datetime import datetime, timezone
from contextlib import asynccontextmanager
from threading import Lock

from fastapi import FastAPI, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from apscheduler.schedulers.background import BackgroundScheduler
from jose import jwt, JWTError

from sincronizar import sincronizar

SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET", "")
SUPABASE_URL = os.getenv("SUPABASE_URL", "")
FRONTEND_URL = os.getenv("FRONTEND_URL", "https://finanzas-app-eight-red.vercel.app")

# JWKS cache for asymmetric (ES256/RS256) Supabase JWT signing keys.
_JWKS_TTL_SECONDS = 3600
_jwks_cache = {"data": None, "fetched_at": 0.0}
_jwks_lock = Lock()

# ─── Estado global de sincronización ─────────────────────────────────────────

_sync_state = {
    "en_progreso": False,
    "ultima_vez": None,   # ISO string UTC
    "ultimo_resultado": None,  # {"guardados": N, "duplicados": N, "errores": N}
    "ultimo_error": None,
}

# ─── Helpers ──────────────────────────────────────────────────────────────────

def _escribir_si_no_existe(nombre_archivo: str, env_var: str):
    """
    Si el archivo no existe en disco, lo crea con el contenido de la variable
    de entorno. Necesario para Railway donde no se pueden subir archivos secretos.
    """
    contenido = os.getenv(env_var)
    if contenido and not os.path.exists(nombre_archivo):
        with open(nombre_archivo, "w") as f:
            f.write(contenido)


def _preparar_credenciales():
    _escribir_si_no_existe("token.json",       "GMAIL_TOKEN_JSON")
    _escribir_si_no_existe("credentials.json", "GMAIL_CREDENTIALS_JSON")


def _fetch_jwks(force: bool = False):
    """Fetches Supabase's JWKS for ES256/RS256 validation, with a 1h cache."""
    now = time.time()
    with _jwks_lock:
        if not force and _jwks_cache["data"] and (now - _jwks_cache["fetched_at"]) < _JWKS_TTL_SECONDS:
            return _jwks_cache["data"]
        if not SUPABASE_URL:
            return _jwks_cache["data"]
        url = SUPABASE_URL.rstrip("/") + "/auth/v1/.well-known/jwks.json"
        try:
            with urllib.request.urlopen(url, timeout=10) as resp:
                data = json.loads(resp.read())
            _jwks_cache["data"] = data
            _jwks_cache["fetched_at"] = now
            return data
        except Exception as e:
            print(f"[jwks] fetch failed: {e}")
            return _jwks_cache["data"]


def _find_jwk(kid: str):
    jwks = _fetch_jwks()
    if not jwks:
        return None
    keys = jwks.get("keys", [])
    match = next((k for k in keys if k.get("kid") == kid), None)
    if match is None:
        # kid not in cache — refresh once in case Supabase rotated keys
        jwks = _fetch_jwks(force=True)
        if jwks:
            match = next((k for k in jwks.get("keys", []) if k.get("kid") == kid), None)
    return match


def _decode_jwt(token: str) -> str:
    """Validates a Supabase JWT (HS256 legacy or ES256/RS256 asymmetric) and returns the user_id."""
    try:
        header = jwt.get_unverified_header(token)
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    alg = header.get("alg")

    try:
        if alg == "HS256":
            if not SUPABASE_JWT_SECRET:
                raise JWTError("SUPABASE_JWT_SECRET missing for HS256 token")
            payload = jwt.decode(
                token,
                SUPABASE_JWT_SECRET,
                algorithms=["HS256"],
                audience="authenticated",
            )
        elif alg in ("ES256", "RS256", "EdDSA"):
            kid = header.get("kid")
            jwk = _find_jwk(kid) if kid else None
            if not jwk:
                raise JWTError(f"No matching JWK for kid {kid}")
            payload = jwt.decode(
                token,
                jwk,
                algorithms=[alg],
                audience="authenticated",
            )
        else:
            raise JWTError(f"Unsupported JWT alg {alg}")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=401, detail="Token missing sub claim")
    return user_id


def _run_sync(user_id=None):
    """Runs a full Gmail sync. user_id is None for scheduled runs."""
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


# ─── Scheduler ────────────────────────────────────────────────────────────────

scheduler = BackgroundScheduler(timezone="America/Costa_Rica")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # JWT verification needs either the legacy HS256 secret OR a SUPABASE_URL to fetch the JWKS.
    has_hs256 = SUPABASE_JWT_SECRET and len(SUPABASE_JWT_SECRET) >= 32
    has_jwks = bool(SUPABASE_URL)
    if not has_hs256 and not has_jwks:
        raise RuntimeError("Neither SUPABASE_JWT_SECRET (HS256) nor SUPABASE_URL (JWKS) is configured — refusing to start")
    _preparar_credenciales()
    scheduler.add_job(lambda: _run_sync(None), "interval", hours=6,
                      id="sync_periodico", replace_existing=True)
    scheduler.start()
    print("[scheduler] Sincronización automática cada 6 horas activa.")
    yield
    scheduler.shutdown(wait=False)


# ─── App ──────────────────────────────────────────────────────────────────────

app = FastAPI(title="Finanzas Sync API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_URL],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["Authorization", "Content-Type", "apikey", "X-Client-Info"],
)


# ─── Endpoints ────────────────────────────────────────────────────────────────

@app.get("/health")
@app.head("/health")
async def health():
    return {"status": "ok"}


@app.get("/sync/status")
async def sync_status():
    return {
        "en_progreso":      _sync_state["en_progreso"],
        "ultima_vez":       _sync_state["ultima_vez"],
        "ultimo_resultado": _sync_state["ultimo_resultado"],
        "ultimo_error":     _sync_state["ultimo_error"],
    }


@app.post("/sync")
async def trigger_sync(authorization: str = Header(None)):
    """Triggers a manual sync. Requires a valid Supabase session JWT."""
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Authorization header")
    token = authorization.removeprefix("Bearer ")
    user_id = _decode_jwt(token)

    if _sync_state["en_progreso"]:
        return {"status": "en_progreso", "message": "Ya hay una sincronización en curso."}

    loop = asyncio.get_running_loop()
    loop.run_in_executor(None, _run_sync, user_id)
    return {"status": "iniciado", "message": "Sincronización iniciada."}
