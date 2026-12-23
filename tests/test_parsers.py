import os
import sys
import base64
import pytest
from unittest.mock import MagicMock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# parsers.py imports bs4 — stub it if not installed
try:
    import bs4  # noqa
except ImportError:
    sys.modules['bs4'] = MagicMock()

from parsers import decodificar_contenido


def test_decodificar_contenido_tolera_bytes_no_utf8():
    bad_bytes = b"texto bancario \xff\xfe SINPE 5000"
    b64_data = base64.urlsafe_b64encode(bad_bytes).decode('ascii')
    fake_email = {
        "payload": {
            "body": {"data": b64_data},
            "mimeType": "text/plain",
        }
    }
    result = decodificar_contenido(fake_email)
    assert result is not None
    assert "SINPE" in result
    assert "5000" in result


def test_decodificar_contenido_normal_utf8_unaffected():
    normal_bytes = b"Estimado cliente: su compra fue aprobada por CRC 15,000.00"
    b64_data = base64.urlsafe_b64encode(normal_bytes).decode('ascii')
    fake_email = {
        "payload": {
            "body": {"data": b64_data},
            "mimeType": "text/plain",
        }
    }
    result = decodificar_contenido(fake_email)
    assert result == "Estimado cliente: su compra fue aprobada por CRC 15,000.00"


def _email_bcr_debito(monto):
    import base64
    html = (f"<p>Transferencia realizada el 05/12/2026. Entidad Origen: BANCO DEMO Monto: {monto} "
            "Descripción: Pago demo Esta transacción fue procesada</p>")
    data = base64.urlsafe_b64encode(html.encode("utf-8")).decode()
    return {"payload": {"mimeType": "text/html", "body": {"data": data}}}


def test_bcr_debito_lee_monto_y_fecha():
    from parsers import parsear_bcr_debito
    t = parsear_bcr_debito(_email_bcr_debito("12,500.00 Colones"))
    assert (t["monto"], t["fecha"], t["moneda"]) == ("12500.00", "05/12/2026", "CRC")


def test_bcr_debito_cede_al_llm_si_no_entiende_el_monto():
    from parsers import parsear_bcr_debito
    assert parsear_bcr_debito(_email_bcr_debito("25.00 Dólares")) is None
