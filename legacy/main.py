import os
import json
import asyncio
from datetime import datetime, timezone
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from apscheduler.schedulers.background import BackgroundScheduler

from sincronizar import sincronizar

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


def _run_sync():
    """Ejecuta la sincronización completa. Bloqueante — corre en thread pool."""
    if _sync_state["en_progreso"]:
        return

    _sync_state["en_progreso"] = True
    _sync_state["ultimo_error"] = None

    try:
        _preparar_credenciales()
        resultado = sincronizar()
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
    _preparar_credenciales()
    scheduler.add_job(_run_sync, "interval", hours=6, id="sync_periodico",
                      replace_existing=True)
    scheduler.start()
    print("[scheduler] Sincronización automática cada 6 horas activa.")
    yield
    scheduler.shutdown(wait=False)


# ─── App ──────────────────────────────────────────────────────────────────────

app = FastAPI(title="Finanzas Sync API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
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
async def trigger_sync():
    """Dispara una sincronización manual. Retorna inmediatamente."""
    if _sync_state["en_progreso"]:
        return {"status": "en_progreso", "message": "Ya hay una sincronización en curso."}

    loop = asyncio.get_event_loop()
    loop.run_in_executor(None, _run_sync)

    return {"status": "iniciado", "message": "Sincronización iniciada."}
