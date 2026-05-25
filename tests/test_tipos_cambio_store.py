import os
import sys
from unittest.mock import MagicMock, patch
from datetime import date
import pytest

os.environ.setdefault("SUPABASE_URL", "https://x.supabase.co")
os.environ.setdefault("SUPABASE_KEY", "dummy")
os.environ.setdefault("BCCR_TOKEN", "test-token")
os.environ.setdefault("BCCR_EMAIL", "test@example.com")

_mock_client = MagicMock()
_mock_supabase = MagicMock()
_mock_supabase.create_client.return_value = _mock_client
sys.modules.setdefault("supabase", _mock_supabase)
sys.modules.setdefault("dotenv", MagicMock())

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import tipos_cambio_store as tcs


def _fake_xml_response(rates_by_date):
    """Build a fake BCCR XML response from {date: rate} dict."""
    items = "".join(
        f"<INGC011_CAT_INDICADORECONOMIC>"
        f"<COD_INDICADORINTERNO>318</COD_INDICADORINTERNO>"
        f"<DES_FECHA>{d.isoformat()}T00:00:00-06:00</DES_FECHA>"
        f"<NUM_VALOR>{v}</NUM_VALOR>"
        f"</INGC011_CAT_INDICADORECONOMIC>"
        for d, v in rates_by_date.items()
    )
    xml = (
        '<?xml version="1.0" encoding="utf-8"?>'
        f'<string xmlns="https://gee.bccr.fi.cr/Indicadores">'
        f'<![CDATA[<Datos_de_INGC011_CAT_INDICADORECONOMIC>'
        f'{items}'
        f'</Datos_de_INGC011_CAT_INDICADORECONOMIC>]]>'
        f'</string>'
    )
    cm = MagicMock()
    cm.__enter__ = MagicMock(return_value=MagicMock(read=MagicMock(return_value=xml.encode())))
    cm.__exit__ = MagicMock(return_value=False)
    return cm


def test_fetch_rates_bccr_happy_path():
    fake_rates = {date(2026, 5, 20): 455.30, date(2026, 5, 21): 455.10}
    with patch("tipos_cambio_store.urllib.request.urlopen", return_value=_fake_xml_response(fake_rates)):
        result = tcs.fetch_rates_bccr(date(2026, 5, 20), date(2026, 5, 21))
    assert result[date(2026, 5, 20)] == 455.30
    assert result[date(2026, 5, 21)] == 455.10


def test_fetch_rates_bccr_chunks_large_range():
    """Rango >365 días debe hacer múltiples requests."""
    fake_rates = {date(2025, 1, 1): 500.0}
    call_count = [0]
    def fake_urlopen(*args, **kwargs):
        call_count[0] += 1
        return _fake_xml_response(fake_rates)
    with patch("tipos_cambio_store.urllib.request.urlopen", side_effect=fake_urlopen):
        tcs.fetch_rates_bccr(date(2024, 1, 1), date(2026, 5, 21))
    # ~870 días → 3 chunks de 365
    assert call_count[0] >= 2


def test_fetch_rates_bccr_no_token_raises(monkeypatch):
    monkeypatch.setenv("BCCR_TOKEN", "")
    import importlib; importlib.reload(tcs)
    with pytest.raises(RuntimeError, match="BCCR_TOKEN"):
        tcs.fetch_rates_bccr(date(2026, 1, 1), date(2026, 1, 2))


def test_fetch_rates_bccr_http_error_returns_empty(monkeypatch):
    monkeypatch.setenv("BCCR_TOKEN", "test-token")
    monkeypatch.setenv("BCCR_EMAIL", "test@example.com")
    import importlib; importlib.reload(tcs)
    import urllib.error
    with patch("tipos_cambio_store.urllib.request.urlopen", side_effect=urllib.error.HTTPError("u", 500, "err", {}, None)):
        result = tcs.fetch_rates_bccr(date(2026, 1, 1), date(2026, 1, 2))
    assert result == {}


def test_insertar_rates_upsert():
    _mock_client.reset_mock()
    captured = []
    def fake_upsert(rows, on_conflict=None):
        captured.append((rows, on_conflict))
        return MagicMock(execute=MagicMock())
    _mock_client.table.return_value.upsert.side_effect = fake_upsert

    n = tcs.insertar_rates({date(2026, 5, 21): 455.10, date(2026, 5, 20): 455.30})
    assert n == 2
    rows, on_conflict = captured[0]
    assert on_conflict == "fecha"
    assert len(rows) == 2


def test_obtener_rates_rango():
    _mock_client.reset_mock()
    _mock_client.table.return_value.select.return_value.gte.return_value.lte.return_value.execute.return_value = MagicMock(
        data=[
            {"fecha": "2026-05-20", "venta": 455.30},
            {"fecha": "2026-05-21", "venta": 455.10},
        ]
    )
    result = tcs.obtener_rates_rango(date(2026, 5, 20), date(2026, 5, 21))
    assert result == {date(2026, 5, 20): 455.30, date(2026, 5, 21): 455.10}


def test_rate_para_fecha_exacto():
    _mock_client.reset_mock()
    _mock_client.table.return_value.select.return_value.lte.return_value.order.return_value.limit.return_value.execute.return_value = MagicMock(
        data=[{"fecha": "2026-05-21", "venta": 455.10}]
    )
    assert tcs.rate_para_fecha(date(2026, 5, 21)) == 455.10


def test_rate_para_fecha_forward_fill():
    """Sábado/domingo sin rate → busca el más reciente anterior."""
    _mock_client.reset_mock()
    # BCCR no publica sábado; el viernes anterior tiene rate
    _mock_client.table.return_value.select.return_value.lte.return_value.order.return_value.limit.return_value.execute.return_value = MagicMock(
        data=[{"fecha": "2026-05-22", "venta": 455.00}]  # viernes (sábado=23)
    )
    result = tcs.rate_para_fecha(date(2026, 5, 23))  # sábado
    assert result == 455.00


def test_rate_para_fecha_no_data():
    _mock_client.table.return_value.select.return_value.lte.return_value.order.return_value.limit.return_value.execute.return_value = MagicMock(data=[])
    assert tcs.rate_para_fecha(date(2026, 5, 21)) is None
