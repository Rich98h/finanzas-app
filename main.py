import os
import json
import asyncio
from datetime import datetime, timezone
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from apscheduler.schedulers.background import BackgroundScheduler
from jose import jwt, JWTError

from sincronizar import sincronizar

SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET", "")
FRONTEND_URL = os.getenv("FRONTEND_URL", "https://finanzas-app-eight-red.vercel.app")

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


def _decode_jwt(token: str) -> str:
    """Validates a Supabase JWT and returns the user_id (sub claim). Raises HTTP 401 on failure."""
    try:
        payload = jwt.decode(
            token,
            SUPABASE_JWT_SECRET,
            algorithms=["HS256"],
            audience="authenticated",
        )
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
    if not SUPABASE_JWT_SECRET or len(SUPABASE_JWT_SECRET) < 32:
        raise RuntimeError("SUPABASE_JWT_SECRET is not set or too short — refusing to start")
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
