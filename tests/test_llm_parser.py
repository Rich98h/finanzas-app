import os
import sys
import json
from unittest.mock import MagicMock, patch
import pytest

# Setup env vars BEFORE importing
os.environ.setdefault("OPENROUTER_API_KEY", "test-key-123")
os.environ.setdefault("OPENROUTER_MODEL", "google/gemini-3.5-flash-lite")
os.environ.setdefault("FRONTEND_URL", "https://test.app")

# Stub bs4 (sistema puede no tenerlo)
class _StubSoup:
    def __init__(self, html, parser):
        self._html = html
    def get_text(self, separator=" ", strip=True):
        return self._html
sys.modules["bs4"] = MagicMock(BeautifulSoup=_StubSoup)

# Ensure we load the real llm_parser, not any stub installed by another test file
sys.modules.pop("llm_parser", None)
import llm_parser as lp


@pytest.fixture(autouse=True)
def _restore_llm_parser_in_sys_modules():
    """
    Ensure sys.modules["llm_parser"] == lp before each test,
    so that importlib.reload(lp) works even if another test file
    replaced sys.modules["llm_parser"] with a stub.
    """
    sys.modules["llm_parser"] = lp
    yield


def _fake_response(body_dict, status=200):
    """Build a fake urllib response context manager."""
    cm = MagicMock()
    cm.__enter__ = MagicMock(return_value=MagicMock(read=MagicMock(return_value=json.dumps(body_dict).encode())))
    cm.__exit__ = MagicMock(return_value=False)
    cm.status = status
    return cm


def test_no_api_key_lanza_error(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "")
    import importlib; importlib.reload(lp)
    with pytest.raises(lp.ErrorLLM):
        lp.extraer_con_llm("dummy")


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


def test_http_error_lanza_error():
    import importlib; importlib.reload(lp)
    import urllib.error
    with patch("llm_parser.urllib.request.urlopen", side_effect=urllib.error.HTTPError("url", 404, "Not Found", {}, None)), \
         pytest.raises(lp.ErrorLLM):
        lp.extraer_con_llm("<html>x</html>")


def test_malformed_json_lanza_error():
    import importlib; importlib.reload(lp)
    bad_response = {"choices": [{"message": {"content": "not valid json {{{"}}]}
    with patch("llm_parser.urllib.request.urlopen", return_value=_fake_response(bad_response)), \
         pytest.raises(lp.ErrorLLM):
        lp.extraer_con_llm("<html>x</html>")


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


def test_prompt_contains_email_content_delimiters():
    """The prompt must envelope the email body in XML delimiters."""
    assert "<email_content>" in lp.PROMPT_TEMPLATE
    assert "</email_content>" in lp.PROMPT_TEMPLATE
    assert "{texto}" in lp.PROMPT_TEMPLATE
    lines = lp.PROMPT_TEMPLATE.splitlines()
    open_idx  = next(i for i, l in enumerate(lines) if "<email_content>" in l)
    close_idx = next(i for i, l in enumerate(lines) if "</email_content>" in l)
    texto_idx = next(i for i, l in enumerate(lines) if "{texto}" in l)
    assert open_idx < texto_idx < close_idx


def test_validar_resultado_rechaza_monto_fuera_de_rango():
    r = {"es_transaccion": True, "monto": 2_000_000_000, "moneda": "CRC"}
    assert lp._validar_resultado(r) is False


def test_validar_resultado_rechaza_moneda_invalida():
    r = {"es_transaccion": True, "monto": 100, "moneda": "EUR"}
    assert lp._validar_resultado(r) is False


def test_validar_resultado_acepta_resultado_valido():
    r = {"es_transaccion": True, "monto": 5000, "moneda": "CRC", "categoria": "Supermercado"}
    assert lp._validar_resultado(r) is True


def test_extraer_con_llm_devuelve_none_si_monto_invalido():
    import importlib; importlib.reload(lp)
    llm_response = {
        "choices": [{"message": {"content": json.dumps({
            "es_transaccion": True,
            "comercio": "HACK", "monto": 9_999_999_999, "moneda": "CRC",
            "tarjeta": "0000", "fecha": "01/01/2026",
            "tipo": "COMPRA", "categoria": "Supermercado",
        })}}]
    }
    with patch("llm_parser.urllib.request.urlopen", return_value=_fake_response(llm_response)):
        result = lp.extraer_con_llm("compra en tienda por 5000 colones")
    assert result is None
