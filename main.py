import os
import base64
import json
import time
import datetime as dt
import urllib.request
from contextlib import asynccontextmanager
from threading import Lock

from datetime import date, timedelta

from fastapi import FastAPI, HTTPException, Header, Query
from fastapi.responses import RedirectResponse
from fastapi.middleware.cors import CORSMiddleware
from jose import jwt, JWTError
from supabase import create_client

import gmail_token_store as gts
import gmail_oauth as gox
from gmail_connect import construir_servicio_gmail
from sincronizar import sincronizar
import bank_senders as bs
import tipos_cambio_store as tcs

# ─── Env ──────────────────────────────────────────────────────────────────────
SUPABASE_URL        = os.getenv("SUPABASE_URL", "")
SUPABASE_KEY        = os.getenv("SUPABASE_KEY", "")
SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET", "")
FRONTEND_URL        = os.getenv("FRONTEND_URL", "https://finanzas-app-eight-red.vercel.app")
BACKEND_BASE_URL    = os.getenv("BACKEND_BASE_URL", "")

CR_BANK_DOMAINS_KNOWN = [
    "bancobcr.com", "notificacionesbaccr.com", "bancopopular.fi.cr",
    "bn.fi.cr", "bncr.fi.cr", "davivienda.cr", "lafise.com",
    "promerica.fi.cr", "scotiabank.com", "bct.fi.cr", "simaninternet.net",
]

TRANSACTION_KEYWORDS = [
    "transacción", "compra", "débito", "tarjeta",
    "SINPE", "notificación", "movimiento",
]

MAX_EMAILS_TO_SCAN = 100

_supabase = create_client(SUPABASE_URL, SUPABASE_KEY) if SUPABASE_URL else None

# ─── JWKS cache for asymmetric (ES256/RS256) Supabase JWT signing keys ────────
_JWKS_TTL_SECONDS = 3600
_jwks_cache = {"data": None, "fetched_at": 0.0}
_jwks_lock = Lock()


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


def _require_user(authorization):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing Authorization header")
    return _decode_jwt(authorization.removeprefix("Bearer "))


def _es_token_gmail_vencido(e: Exception) -> bool:
    return "invalid_grant" in str(e).lower() or "RefreshError" in type(e).__name__


def _es_limite_de_gmail(e: Exception) -> bool:
    return "ratelimitexceeded" in str(e).lower()


# Un sync de varios meses espera la cuota de Gmail y puede llevar minutos.
SYNC_MAX_SEGUNDOS = 15 * 60


def _ultimo_run(user_id: str):
    res = _supabase.table("sync_runs") \
        .select("started_at, finished_at, result_json, error_text") \
        .eq("user_id", user_id) \
        .order("started_at", desc=True) \
        .limit(1) \
        .execute()
    return res.data[0] if res.data else None


def _run_en_progreso(row) -> bool:
    """Sin terminar y reciente. Si es más viejo, el proceso murió a mitad de camino."""
    if not row or row["finished_at"] is not None:
        return False
    started = dt.datetime.fromisoformat(row["started_at"].replace("Z", "+00:00"))
    return (dt.datetime.now(dt.timezone.utc) - started).total_seconds() <= SYNC_MAX_SEGUNDOS


# ─── Lifespan ────────────────────────────────────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    has_hs256 = SUPABASE_JWT_SECRET and len(SUPABASE_JWT_SECRET) >= 32
    has_jwks  = bool(SUPABASE_URL)
    if not has_hs256 and not has_jwks:
        raise RuntimeError("Neither SUPABASE_JWT_SECRET nor SUPABASE_URL is configured")

    try:
        _key_bytes = base64.b64decode(os.getenv("GMAIL_TOKEN_ENCRYPTION_KEY", ""))
        if len(_key_bytes) != 32:
            raise ValueError
    except Exception:
        raise RuntimeError(
            "GMAIL_TOKEN_ENCRYPTION_KEY debe ser exactamente 32 bytes en base64"
        )

    if len(os.getenv("GMAIL_OAUTH_STATE_SECRET", "")) < 32:
        raise RuntimeError(
            "GMAIL_OAUTH_STATE_SECRET ausente o < 32 chars — "
            "abortando arranque (CSRF de cuenta posible)"
        )

    if not BACKEND_BASE_URL:
        print("[warn] BACKEND_BASE_URL not set — OAuth callback URL will be wrong")
    yield


# ─── App ──────────────────────────────────────────────────────────────────────
app = FastAPI(title="Finanzas Sync API", version="2.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_URL],
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "apikey", "X-Client-Info"],
)


# ─── Endpoints ────────────────────────────────────────────────────────────────
@app.get("/health")
@app.head("/health")
async def health():
    return {"status": "ok"}


@app.get("/tipos-cambio")
async def tipos_cambio(
    from_: str = Query(alias="from"),
    to:    str = Query(...),
    authorization: str = Header(None),
):
    """
    Retorna rates CRC/USD para el rango [from, to] inclusive.
    Query params: from=YYYY-MM-DD, to=YYYY-MM-DD.
    Lazy fetch del BCCR para fechas hábiles faltantes.
    Forward-fill para weekends/holidays.
    """
    _require_user(authorization)
    try:
        fecha_desde = date.fromisoformat(from_)
        fecha_hasta = date.fromisoformat(to)
    except ValueError:
        raise HTTPException(status_code=400, detail={"error": "invalid_date_format", "hint": "use YYYY-MM-DD"})
    if fecha_hasta < fecha_desde:
        raise HTTPException(status_code=400, detail={"error": "to_before_from"})

    rates_db = tcs.obtener_rates_rango(fecha_desde, fecha_hasta)

    # Detectar fechas hábiles faltantes (lun=0 a vie=4 en datetime)
    faltantes_habiles = []
    d = fecha_desde
    while d <= fecha_hasta:
        if d.weekday() < 5 and d not in rates_db:
            faltantes_habiles.append(d)
        d += timedelta(days=1)

    if faltantes_habiles:
        nuevos = tcs.fetch_rates_bccr(min(faltantes_habiles), max(faltantes_habiles))
        if nuevos:
            tcs.insertar_rates(nuevos)
            rates_db = tcs.obtener_rates_rango(fecha_desde, fecha_hasta)

    # Forward-fill para todas las fechas del rango (incluye weekends)
    result = {}
    last_rate = None
    # Pre-cargar rate previo a fecha_desde si no hay nada en rates_db para el inicio
    if fecha_desde not in rates_db:
        last_rate = tcs.rate_para_fecha(fecha_desde)

    d = fecha_desde
    while d <= fecha_hasta:
        if d in rates_db:
            last_rate = rates_db[d]
        if last_rate is not None:
            result[d.isoformat()] = last_rate
        d += timedelta(days=1)

    return result


@app.get("/auth/gmail/start")
async def gmail_oauth_start(authorization: str = Header(None)):
    user_id = _require_user(authorization)
    state = gox.build_state(user_id)
    return {"url": gox.build_consent_url(state)}


@app.get("/auth/gmail/callback")
async def gmail_oauth_callback(code: str = None, state: str = None):
    if not code or not state:
        return RedirectResponse(url=f"{FRONTEND_URL}/onboarding?gmail_error=missing_params", status_code=302)
    try:
        user_id = gox.verify_state(state)
    except Exception:
        return RedirectResponse(url=f"{FRONTEND_URL}/onboarding?gmail_error=state_expired", status_code=302)
    try:
        result = gox.exchange_code(code)
    except Exception as e:
        print(f"[oauth] exchange_code failed: {e}")
        return RedirectResponse(url=f"{FRONTEND_URL}/onboarding?gmail_error=exchange_failed", status_code=302)
    if "gmail.readonly" not in result["scope"]:
        return RedirectResponse(url=f"{FRONTEND_URL}/onboarding?gmail_error=scope_missing", status_code=302)
    gts.save_token(user_id, result["refresh_token"], result["email"], result["scope"])
    return RedirectResponse(url=f"{FRONTEND_URL}/onboarding?gmail_connected=true", status_code=302)


@app.delete("/auth/gmail")
async def gmail_disconnect(authorization: str = Header(None)):
    user_id = _require_user(authorization)
    gts.revoke(user_id)
    return {"status": "revoked"}


@app.get("/scan-bank-senders")
async def scan_bank_senders(authorization=Header(None)):
    import re as _re
    user_id = _require_user(authorization)
    token = gts.load_token(user_id)
    if not token:
        raise HTTPException(status_code=412, detail={"error": "gmail_not_connected"})

    service = construir_servicio_gmail(token["refresh_token"])

    subject_query = " OR ".join(f"subject:{kw}" for kw in TRANSACTION_KEYWORDS)
    query = f"({subject_query}) -in:promotions -in:spam newer_than:90d"

    senders_count = {}
    page_token = None
    fetched = 0

    while fetched < MAX_EMAILS_TO_SCAN:
        kwargs = {"userId": "me", "q": query, "maxResults": 100}
        if page_token:
            kwargs["pageToken"] = page_token
        try:
            result = service.users().messages().list(**kwargs).execute()
        except Exception as e:
            if _es_token_gmail_vencido(e):
                gts.revoke(user_id)
                raise HTTPException(status_code=401, detail={"error": "gmail_token_expired"})
            print(f"[scan] Gmail list failed: {e}")
            raise HTTPException(status_code=502, detail={"error": "gmail_scan_failed"})

        for msg in result.get("messages", []):
            try:
                msg_full = service.users().messages().get(
                    userId="me", id=msg["id"], format="metadata", metadataHeaders=["From"]
                ).execute()
                from_header = next(
                    (h["value"] for h in msg_full["payload"]["headers"] if h["name"] == "From"),
                    ""
                )
                m = _re.search(r"<([^>]+)>", from_header)
                email = (m.group(1) if m else from_header).strip().lower()
                if email:
                    senders_count[email] = senders_count.get(email, 0) + 1
            except Exception as e:
                print(f"[scan] msg.get failed for {msg.get('id')}: {e}")
                continue
            fetched += 1
            if fetched >= MAX_EMAILS_TO_SCAN:
                break
        page_token = result.get("nextPageToken")
        if not page_token:
            break

    # Gmail se compara en minúsculas; hay senders guardados con mayúsculas.
    activos = {s["email"].lower() for s in bs.obtener_senders_activos(user_id)}
    sugerencias = []
    for email, count in sorted(senders_count.items(), key=lambda x: -x[1])[:15]:
        if email in activos:
            continue
        domain = email.split("@")[-1] if "@" in email else ""
        is_known_bank_domain = any(d in domain for d in CR_BANK_DOMAINS_KNOWN)
        suggested_label = domain.split(".")[0].upper() if domain else email
        sugerencias.append({
            "email": email,
            "count": count,
            "high_confidence": is_known_bank_domain,
            "suggested_label": suggested_label,
        })

    return {"sugerencias": sugerencias}


@app.post("/bank-senders")
async def add_bank_sender(body: dict, authorization=Header(None)):
    user_id = _require_user(authorization)
    sender = (body.get("sender_email") or "").strip().lower()
    label = (body.get("label") or "").strip()
    if not sender or "@" not in sender or "." not in sender.split("@")[-1] or not label:
        raise HTTPException(status_code=400, detail="sender_email y label requeridos (email valido)")
    # Sin esto, agregar un banco antes del primer sync dejaría al user sin los
    # defaults: el sync solo los siembra si no hay ninguna fila.
    if not bs.tiene_senders(user_id):
        bs.seed_senders_defaults(user_id)
    bs.agregar_sender(user_id, sender, label)
    return {"status": "ok"}


@app.delete("/bank-senders/{sender_email}")
async def remove_bank_sender(sender_email: str, authorization=Header(None)):
    user_id = _require_user(authorization)
    # Tal cual está guardado: pasarlo a minúsculas hacía que no encontrara
    # BCRNotificacion@bancobcr.com y respondiera "ok" sin quitar nada.
    bs.desactivar_sender(user_id, sender_email.strip())
    return {"status": "ok"}


# "def" y no "async def": FastAPI la corre en otro hilo. Con async, el sync
# bloqueaba todo el servidor, incluidos /sync/status y /health.
@app.post("/sync")
def trigger_sync(body: dict = None, authorization: str = Header(None)):
    user_id = _require_user(authorization)
    token = gts.load_token(user_id)
    if not token:
        raise HTTPException(status_code=412, detail={"error": "gmail_not_connected"})

    if _run_en_progreso(_ultimo_run(user_id)):
        raise HTTPException(status_code=409, detail={"error": "sync_en_curso"})

    # Rango opcional YYYY-MM-DD: [since, until). Sin rango, desde el último sync.
    since, until = (body or {}).get("since"), (body or {}).get("until")
    try:
        for f in (since, until):
            if f:
                date.fromisoformat(f)
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail={"error": "invalid_date_format"})

    run_res = _supabase.table("sync_runs").insert({"user_id": user_id}).execute()
    run_id = run_res.data[0]["id"]

    try:
        service = construir_servicio_gmail(token["refresh_token"])
        result = sincronizar(user_id, service, since=since, until=until)
        gts.touch_last_sync(user_id)
        _supabase.table("sync_runs").update({
            "finished_at": dt.datetime.now(dt.timezone.utc).isoformat(),
            "result_json": result,
        }).eq("id", run_id).execute()
        return result
    except Exception as e:
        msg = str(e)
        if _es_token_gmail_vencido(e):
            gts.revoke(user_id)
            _supabase.table("sync_runs").update({
                "finished_at": dt.datetime.now(dt.timezone.utc).isoformat(),
                "error_text": "gmail_token_expired",
            }).eq("id", run_id).execute()
            raise HTTPException(status_code=401, detail={"error": "gmail_token_expired"})
        if _es_limite_de_gmail(e):
            print(f"[sync] cuota de Gmail agotada: {msg}")
            _supabase.table("sync_runs").update({
                "finished_at": dt.datetime.now(dt.timezone.utc).isoformat(),
                "error_text": "gmail_rate_limited",
            }).eq("id", run_id).execute()
            raise HTTPException(status_code=429, detail={"error": "gmail_rate_limited"})
        _supabase.table("sync_runs").update({
            "finished_at": dt.datetime.now(dt.timezone.utc).isoformat(),
            "error_text": msg,
        }).eq("id", run_id).execute()
        raise HTTPException(status_code=500, detail={"error": "sync_failed", "message": msg})


@app.get("/sync/status")
async def sync_status(authorization: str = Header(None)):
    user_id = _require_user(authorization)
    row = _ultimo_run(user_id)
    if not row:
        return {"en_progreso": False, "ultima_vez": None, "ultimo_resultado": None, "ultimo_error": None, "stalled": False}
    en_progreso = _run_en_progreso(row)
    return {
        "en_progreso":      en_progreso,
        "ultima_vez":       row["finished_at"] or row["started_at"],
        "ultimo_resultado": row["result_json"],
        "ultimo_error":     row["error_text"],
        "stalled":          row["finished_at"] is None and not en_progreso,
    }
