"""
Cliente de la API pública de Hacienda CR para obtener tipos de cambio CRC/USD (venta).
Persistencia en tabla `tipos_cambio` con forward-fill para fines de semana y feriados.

Endpoint: https://api.hacienda.go.cr/indicadores/tc/dolar/historico
Parámetros: d=YYYY-MM-DD (desde), h=YYYY-MM-DD (hasta)
Sin autenticación requerida.
"""
import json
import os
import urllib.error
import urllib.request
from datetime import date, timedelta

from supabase import create_client

_SUPABASE_URL = os.getenv("SUPABASE_URL", "")
_SUPABASE_KEY = os.getenv("SUPABASE_KEY", "")

_supabase = create_client(_SUPABASE_URL, _SUPABASE_KEY) if _SUPABASE_URL else None

HACIENDA_URL = "https://api.hacienda.go.cr/indicadores/tc/dolar/historico"
CHUNK_DAYS = 365


def fetch_rates_bccr(fecha_desde: date, fecha_hasta: date) -> dict:
    """
    Fetcha tipos de cambio venta CRC/USD del rango dado, en chunks de 365 días.
    Retorna {date: float}. Los chunks fallidos se omiten (log) sin lanzar excepción.
    """
    result = {}
    current = fecha_desde
    while current <= fecha_hasta:
        chunk_end = min(current + timedelta(days=CHUNK_DAYS - 1), fecha_hasta)
        chunk = _fetch_chunk(current, chunk_end)
        result.update(chunk)
        current = chunk_end + timedelta(days=1)
    return result


def _fetch_chunk(fecha_desde: date, fecha_hasta: date) -> dict:
    url = f"{HACIENDA_URL}?d={fecha_desde.isoformat()}&h={fecha_hasta.isoformat()}"
    try:
        with urllib.request.urlopen(url, timeout=30) as resp:
            raw = resp.read()
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as e:
        print(f"[hacienda] fetch error {fecha_desde} → {fecha_hasta}: {e}")
        return {}
    except Exception as e:
        print(f"[hacienda] unexpected: {type(e).__name__}: {e}")
        return {}

    return _parse_json(raw)


def _parse_json(raw: bytes) -> dict:
    """
    Response: [{"fecha": "YYYY-MM-DD 00:00:00", "compra": N, "venta": N}, ...]
    Weekends and holidays are absent from the list (forward-fill handled by callers).
    """
    try:
        records = json.loads(raw)
    except (json.JSONDecodeError, ValueError) as e:
        print(f"[hacienda] JSON parse error: {e}")
        return {}

    result = {}
    for rec in records:
        try:
            fecha = date.fromisoformat(rec["fecha"].split(" ")[0])
            valor = float(rec["venta"])
            result[fecha] = valor
        except (ValueError, TypeError, KeyError):
            continue
    return result


def insertar_rates(rates: dict) -> int:
    """UPSERT idempotente en tipos_cambio. Retorna cantidad de filas en payload."""
    if not rates:
        return 0
    rows = [{"fecha": f.isoformat(), "venta": float(v)} for f, v in rates.items()]
    _supabase.table("tipos_cambio").upsert(rows, on_conflict="fecha").execute()
    return len(rows)


def obtener_rates_rango(fecha_desde: date, fecha_hasta: date) -> dict:
    """SELECT desde DB para el rango. Retorna {date: float}."""
    res = (
        _supabase.table("tipos_cambio")
        .select("fecha, venta")
        .gte("fecha", fecha_desde.isoformat())
        .lte("fecha", fecha_hasta.isoformat())
        .execute()
    )
    result = {}
    for row in res.data or []:
        try:
            f = date.fromisoformat(row["fecha"])
            v = float(row["venta"])
            result[f] = v
        except (ValueError, TypeError, KeyError):
            continue
    return result


def rate_para_fecha(fecha: date):
    """Single-day lookup con forward-fill (retorna el rate más reciente <= fecha)."""
    res = (
        _supabase.table("tipos_cambio")
        .select("fecha, venta")
        .lte("fecha", fecha.isoformat())
        .order("fecha", desc=True)
        .limit(1)
        .execute()
    )
    data = res.data or []
    if not data:
        return None
    try:
        return float(data[0]["venta"])
    except (ValueError, TypeError, KeyError):
        return None
