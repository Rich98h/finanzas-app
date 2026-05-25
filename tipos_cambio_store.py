"""
Cliente del BCCR para obtener tipos de cambio CRC/USD (venta).
Persistencia en tabla `tipos_cambio` con forward-fill para weekends.

Endpoint BCCR oficial:
  https://gee.bccr.fi.cr/Indicadores/Suscripciones/WS/wsindicadoreseconomicos.asmx/ObtenerIndicadoresEconomicosXML
Requiere registro en gee.bccr.fi.cr para obtener Token.
Indicador 318 = venta USD/CRC.
"""
import os
import urllib.parse
import urllib.request
import urllib.error
import xml.etree.ElementTree as ET
from datetime import date, timedelta
from supabase import create_client

_SUPABASE_URL = os.getenv("SUPABASE_URL", "")
_SUPABASE_KEY = os.getenv("SUPABASE_KEY", "")
_BCCR_TOKEN = os.getenv("BCCR_TOKEN", "")
_BCCR_EMAIL = os.getenv("BCCR_EMAIL", "")
_BCCR_NAME = os.getenv("BCCR_NAME", "Finanzas App CR")

_supabase = create_client(_SUPABASE_URL, _SUPABASE_KEY) if _SUPABASE_URL else None

BCCR_URL = "https://gee.bccr.fi.cr/Indicadores/Suscripciones/WS/wsindicadoreseconomicos.asmx/ObtenerIndicadoresEconomicosXML"
INDICADOR_VENTA_USD = "318"
CHUNK_DAYS = 365


def fetch_rates_bccr(fecha_desde: date, fecha_hasta: date) -> dict:
    """
    Fetcha rates del BCCR para el rango. Chunks de 365 días.
    Retorna {date: float}. Si falla, retorna {} (log).
    """
    if not _BCCR_TOKEN or not _BCCR_EMAIL:
        raise RuntimeError("BCCR_TOKEN and BCCR_EMAIL must be set")

    result = {}
    current = fecha_desde
    while current <= fecha_hasta:
        chunk_end = min(current + timedelta(days=CHUNK_DAYS - 1), fecha_hasta)
        chunk = _fetch_chunk(current, chunk_end)
        result.update(chunk)
        current = chunk_end + timedelta(days=1)
    return result


def _fetch_chunk(fecha_desde: date, fecha_hasta: date) -> dict:
    params = {
        "Indicador":          INDICADOR_VENTA_USD,
        "FechaInicio":        fecha_desde.strftime("%d/%m/%Y"),
        "FechaFinal":         fecha_hasta.strftime("%d/%m/%Y"),
        "Nombre":             _BCCR_NAME,
        "SubNiveles":         "N",
        "CorreoElectronico":  _BCCR_EMAIL,
        "Token":              _BCCR_TOKEN,
    }
    url = BCCR_URL + "?" + urllib.parse.urlencode(params)
    try:
        with urllib.request.urlopen(url, timeout=30) as resp:
            raw = resp.read()
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as e:
        print(f"[bccr] fetch error {fecha_desde} → {fecha_hasta}: {e}")
        return {}
    except Exception as e:
        print(f"[bccr] unexpected: {type(e).__name__}: {e}")
        return {}

    return _parse_xml(raw)


def _parse_xml(raw: bytes) -> dict:
    """
    El BCCR retorna <string>...XML embebido...</string>. El contenido suele venir
    con CDATA; ET.fromstring se lo come bien. Items son
    <INGC011_CAT_INDICADORECONOMIC> con <DES_FECHA> y <NUM_VALOR>.
    """
    try:
        root = ET.fromstring(raw)
        # El text del root es el XML embebido (sin namespace dentro)
        inner_text = root.text or ""
        if not inner_text.strip():
            # A veces el wrapper no embebe; intentar parsear root directo
            items = root.findall(".//INGC011_CAT_INDICADORECONOMIC")
        else:
            inner = ET.fromstring(inner_text)
            items = inner.findall(".//INGC011_CAT_INDICADORECONOMIC")

        result = {}
        for item in items:
            fecha_el = item.find("DES_FECHA")
            valor_el = item.find("NUM_VALOR")
            if fecha_el is None or valor_el is None:
                continue
            # DES_FECHA viene como '2026-05-21T00:00:00-06:00'
            fecha_str = (fecha_el.text or "").split("T")[0]
            try:
                fecha = date.fromisoformat(fecha_str)
                valor = float(valor_el.text)
                result[fecha] = valor
            except (ValueError, TypeError):
                continue
        return result
    except ET.ParseError as e:
        print(f"[bccr] XML parse error: {e}")
        return {}


def insertar_rates(rates: dict) -> int:
    """UPSERT idempotente. Returns count de filas en payload."""
    if not rates:
        return 0
    rows = [{"fecha": f.isoformat(), "venta": float(v)} for f, v in rates.items()]
    _supabase.table("tipos_cambio").upsert(rows, on_conflict="fecha").execute()
    return len(rows)


def obtener_rates_rango(fecha_desde: date, fecha_hasta: date) -> dict:
    """SELECT desde DB. Retorna {date: float}."""
    res = _supabase.table("tipos_cambio") \
        .select("fecha, venta") \
        .gte("fecha", fecha_desde.isoformat()) \
        .lte("fecha", fecha_hasta.isoformat()) \
        .execute()
    result = {}
    for row in (res.data or []):
        try:
            f = date.fromisoformat(row["fecha"])
            v = float(row["venta"])
            result[f] = v
        except (ValueError, TypeError, KeyError):
            continue
    return result


def rate_para_fecha(fecha: date):
    """Single-day lookup con forward-fill (busca el más reciente <= fecha)."""
    res = _supabase.table("tipos_cambio") \
        .select("fecha, venta") \
        .lte("fecha", fecha.isoformat()) \
        .order("fecha", desc=True) \
        .limit(1) \
        .execute()
    data = res.data or []
    if not data:
        return None
    try:
        return float(data[0]["venta"])
    except (ValueError, TypeError, KeyError):
        return None
