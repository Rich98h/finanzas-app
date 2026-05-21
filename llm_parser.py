"""
Fallback parser usando OpenRouter (gemini-2.5-flash).
Llamado cuando los regex parsers fallan O cuando el sender es desconocido.
"""
import os
import json
import urllib.request
import urllib.error
from bs4 import BeautifulSoup

OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY", "")
OPENROUTER_MODEL = os.getenv("OPENROUTER_MODEL", "google/gemini-2.5-flash")
APP_URL = os.getenv("FRONTEND_URL", "https://finanzas-app-eight-red.vercel.app")

CATEGORIAS_VALIDAS = [
    "Supermercado", "Restaurantes", "Servicios", "Transporte",
    "Educación", "Salud", "Entretenimiento", "Retiro SINPE",
    "Transferencia", "Ingresos", "Otros",
]

PROMPT_TEMPLATE = """Eres un extractor de datos bancarios costarricenses extremadamente preciso.
Analiza el texto de un email de notificación bancaria y extrae la información como JSON.

Categorías válidas: {categorias}

Esquema JSON requerido:
{{
  "es_transaccion": true | false,
  "comercio": "string o N/A",
  "monto": número o "N/A",
  "moneda": "CRC" | "USD" | "N/A",
  "tarjeta": "últimos 4 dígitos como string, o N/A",
  "fecha": "DD/MM/YYYY o N/A",
  "tipo": "COMPRA" | "SINPE" | "DEPOSITO" | "OTRO",
  "categoria": "una de las categorías válidas"
}}

Si el email NO es una transacción real (login, OTP, saldo informativo, promoción),
pon es_transaccion: false y los demás campos en N/A.

Texto del email:
{texto}
"""


def _http_post_json(url: str, headers: dict, body: dict, timeout: int = 20) -> dict:
    data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(url, data=data, method="POST")
    for k, v in headers.items():
        req.add_header(k, v)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read())


def extraer_con_llm(html_o_texto: str) -> dict | None:
    """
    Extrae transacción de un email usando el LLM.
    Retorna dict compatible con parsers regex (mismas keys), o None si falla.
    """
    if not OPENROUTER_API_KEY:
        print("[llm_parser] OPENROUTER_API_KEY missing — skipping fallback")
        return None

    # Texto limpio (HTML -> plaintext, cap a 4000 chars para controlar costo)
    soup = BeautifulSoup(html_o_texto, "html.parser")
    texto = soup.get_text(separator=" ", strip=True)[:4000]

    prompt = PROMPT_TEMPLATE.format(
        categorias=", ".join(CATEGORIAS_VALIDAS),
        texto=texto,
    )

    try:
        result = _http_post_json(
            url="https://openrouter.ai/api/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {OPENROUTER_API_KEY}",
                "Content-Type": "application/json",
                "HTTP-Referer": APP_URL,
                "X-Title": "Finanzas App CR",
            },
            body={
                "model": OPENROUTER_MODEL,
                "messages": [{"role": "user", "content": prompt}],
                "response_format": {"type": "json_object"},
            },
            timeout=20,
        )
        content = result["choices"][0]["message"]["content"]
        parsed = json.loads(content)
    except urllib.error.HTTPError as e:
        print(f"[llm_parser] HTTP {e.code}: {e.reason}")
        return None
    except json.JSONDecodeError as e:
        print(f"[llm_parser] malformed JSON: {e}")
        return None
    except Exception as e:
        print(f"[llm_parser] error: {type(e).__name__}: {e}")
        return None

    if not parsed.get("es_transaccion"):
        return None

    # Normalizar a formato compatible con parsers regex
    tarjeta_raw = parsed.get("tarjeta")
    tarjeta = f"****{tarjeta_raw}" if tarjeta_raw and tarjeta_raw != "N/A" else "N/A"

    monto = parsed.get("monto")
    monto_str = str(monto) if monto not in (None, "N/A") else "N/A"

    return {
        "banco":          "LLM",
        "comercio":       parsed.get("comercio") or "N/A",
        "monto":          monto_str,
        "moneda":         parsed.get("moneda") or "CRC",
        "fecha":          parsed.get("fecha") or "N/A",
        "tipo":           parsed.get("tipo") or "COMPRA",
        "tarjeta":        tarjeta,
        "estado":         "Aprobada",
        "categoria_llm":  parsed.get("categoria"),
    }
