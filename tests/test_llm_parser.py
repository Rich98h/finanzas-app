import os
import sys
import json
from unittest.mock import MagicMock, patch
import pytest

# Setup env vars BEFORE importing
os.environ.setdefault("OPENROUTER_API_KEY", "test-key-123")
os.environ.setdefault("OPENROUTER_MODEL", "google/gemini-2.5-flash")
os.environ.setdefault("FRONTEND_URL", "https://test.app")

# Stub bs4 (sistema puede no tenerlo)
class _StubSoup:
    def __init__(self, html, parser):
        self._html = html
    def get_text(self, separator=" ", strip=True):
        return self._html
sys.modules.setdefault("bs4", MagicMock(BeautifulSoup=_StubSoup))

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import llm_parser as lp


def _fake_response(body_dict, status=200):
    """Build a fake urllib response context manager."""
    cm = MagicMock()
    cm.__enter__ = MagicMock(return_value=MagicMock(read=MagicMock(return_value=json.dumps(body_dict).encode())))
    cm.__exit__ = MagicMock(return_value=False)
    cm.status = status
    return cm


def test_no_api_key_returns_none(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "")
    import importlib; importlib.reload(lp)
    assert lp.extraer_con_llm("dummy") is None


def test_happy_path():
    import importlib; importlib.reload(lp)
    llm_response = {
        "choices": [{"message": {"content": json.dumps({
            "es_transaccion": True,
            "comercio": "SUPERMERCADO X",
            "monto": 12500.50,
            "moneda": "CRC",
            "tarjeta": "1234",
            "fecha": "15/05/2026",
            "tipo": "COMPRA",
            "categoria": "Supermercado",
        })}}]
    }
    with patch("llm_parser.urllib.request.urlopen", return_value=_fake_response(llm_response)):
        result = lp.extraer_con_llm("<html>some email</html>")
    assert result is not None
    assert result["comercio"] == "SUPERMERCADO X"
    assert result["monto"] == "12500.5"
    assert result["moneda"] == "CRC"
    assert result["tarjeta"] == "****1234"
    assert result["fecha"] == "15/05/2026"
    assert result["tipo"] == "COMPRA"
    assert result["categoria_llm"] == "Supermercado"
    assert result["banco"] == "LLM"


def test_es_transaccion_false_returns_none():
    import importlib; importlib.reload(lp)
    llm_response = {
        "choices": [{"message": {"content": json.dumps({
            "es_transaccion": False,
            "comercio": "N/A", "monto": "N/A", "moneda": "N/A",
        })}}]
    }
    with patch("llm_parser.urllib.request.urlopen", return_value=_fake_response(llm_response)):
        assert lp.extraer_con_llm("<html>login notification</html>") is None


def test_http_error_returns_none():
    import importlib; importlib.reload(lp)
    import urllib.error
    with patch("llm_parser.urllib.request.urlopen", side_effect=urllib.error.HTTPError("url", 429, "rate limit", {}, None)):
        assert lp.extraer_con_llm("<html>x</html>") is None


def test_malformed_json_returns_none():
    import importlib; importlib.reload(lp)
    bad_response = {"choices": [{"message": {"content": "not valid json {{{"}}]}
    with patch("llm_parser.urllib.request.urlopen", return_value=_fake_response(bad_response)):
        assert lp.extraer_con_llm("<html>x</html>") is None


def test_tarjeta_na_no_asterisks():
    import importlib; importlib.reload(lp)
    llm_response = {
        "choices": [{"message": {"content": json.dumps({
            "es_transaccion": True,
            "comercio": "SINPE Móvil",
            "monto": 5000,
            "moneda": "CRC",
            "tarjeta": "N/A",
            "fecha": "10/05/2026",
            "tipo": "SINPE",
            "categoria": "Transferencia",
        })}}]
    }
    with patch("llm_parser.urllib.request.urlopen", return_value=_fake_response(llm_response)):
        result = lp.extraer_con_llm("<html>sinpe</html>")
    assert result["tarjeta"] == "N/A"
