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
