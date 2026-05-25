import os, sys
from unittest.mock import patch, MagicMock
from datetime import date

os.environ.setdefault("SUPABASE_JWT_SECRET", "test-secret-at-least-32-chars-long!!!")
os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")
os.environ.setdefault("SUPABASE_KEY", "dummy")
os.environ.setdefault("BACKEND_BASE_URL", "https://api.test")
os.environ.setdefault("FRONTEND_URL", "https://app.test")
os.environ.setdefault("GMAIL_OAUTH_STATE_SECRET", "x" * 32)
os.environ.setdefault("GMAIL_CREDENTIALS_JSON", '{"web":{"client_id":"cid","client_secret":"cs"}}')
os.environ.setdefault("GMAIL_TOKEN_ENCRYPTION_KEY", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
os.environ.setdefault("OPENROUTER_API_KEY", "test")
os.environ.setdefault("BCCR_TOKEN", "test-token")
os.environ.setdefault("BCCR_EMAIL", "test@example.com")

_supabase_mock = MagicMock(); _supabase_mock.create_client.return_value = MagicMock()
sys.modules.setdefault("supabase", _supabase_mock)
sys.modules.setdefault("gmail_connect", MagicMock())
sys.modules.setdefault("leer_emails", MagicMock())
sys.modules.setdefault("parsers", MagicMock())
sys.modules.setdefault("base_datos", MagicMock())
sys.modules.setdefault("categorizador", MagicMock())
sys.modules.setdefault("dotenv", MagicMock())
sys.modules.setdefault("sincronizar", MagicMock())
sys.modules.setdefault("gmail_token_store", MagicMock())
sys.modules.setdefault("gmail_oauth", MagicMock())
sys.modules.setdefault("bank_senders", MagicMock(obtener_senders_activos=MagicMock(return_value=[])))
sys.modules.setdefault("llm_parser", MagicMock())
sys.modules.setdefault("bs4", MagicMock())
sys.modules.setdefault("tipos_cambio_store", MagicMock())

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from main import app
from fastapi.testclient import TestClient
client = TestClient(app, follow_redirects=False)


def test_tipos_cambio_requires_jwt():
    r = client.get("/tipos-cambio?from=2026-01-01&to=2026-01-02")
    assert r.status_code == 401


def test_tipos_cambio_400_if_invalid_date():
    with patch("main._decode_jwt", return_value="user-1"):
        r = client.get("/tipos-cambio?from=NOPE&to=2026-01-02", headers={"Authorization": "Bearer x"})
    assert r.status_code == 400


def test_tipos_cambio_happy_all_in_db():
    """Todas las fechas en DB, no se llama a BCCR."""
    rates_db = {date(2026, 5, 20): 455.30, date(2026, 5, 21): 455.10}
    with patch("main._decode_jwt", return_value="user-1"), \
         patch("main.tcs.obtener_rates_rango", return_value=rates_db), \
         patch("main.tcs.fetch_rates_bccr") as mock_fetch:
        r = client.get("/tipos-cambio?from=2026-05-20&to=2026-05-21", headers={"Authorization": "Bearer x"})
    assert r.status_code == 200
    data = r.json()
    assert data["2026-05-20"] == 455.30
    assert data["2026-05-21"] == 455.10
    mock_fetch.assert_not_called()


def test_tipos_cambio_lazy_fetch_when_missing():
    """Si falta una fecha hábil, fetcha del BCCR."""
    # DB tiene solo 5-20; falta 5-21 (jueves, hábil)
    db_initial = {date(2026, 5, 20): 455.30}
    db_after = {date(2026, 5, 20): 455.30, date(2026, 5, 21): 455.10}
    call_count = [0]
    def fake_obtener(*args):
        call_count[0] += 1
        return db_initial if call_count[0] == 1 else db_after
    with patch("main._decode_jwt", return_value="user-1"), \
         patch("main.tcs.obtener_rates_rango", side_effect=fake_obtener), \
         patch("main.tcs.fetch_rates_bccr", return_value={date(2026, 5, 21): 455.10}) as mock_fetch, \
         patch("main.tcs.insertar_rates"):
        r = client.get("/tipos-cambio?from=2026-05-20&to=2026-05-21", headers={"Authorization": "Bearer x"})
    assert r.status_code == 200
    mock_fetch.assert_called_once()
    data = r.json()
    assert data["2026-05-21"] == 455.10


def test_tipos_cambio_weekends_forward_fill():
    """Sábado/domingo sin rate → usa rate del viernes anterior."""
    # 2026-05-22 viernes, 23 sábado, 24 domingo
    db_rates = {date(2026, 5, 22): 455.00}  # solo viernes
    with patch("main._decode_jwt", return_value="user-1"), \
         patch("main.tcs.obtener_rates_rango", return_value=db_rates), \
         patch("main.tcs.fetch_rates_bccr", return_value={}), \
         patch("main.tcs.insertar_rates"):
        r = client.get("/tipos-cambio?from=2026-05-22&to=2026-05-24", headers={"Authorization": "Bearer x"})
    assert r.status_code == 200
    data = r.json()
    assert data["2026-05-22"] == 455.00
    assert data["2026-05-23"] == 455.00  # forward-fill desde viernes
    assert data["2026-05-24"] == 455.00


def test_tipos_cambio_to_before_from():
    with patch("main._decode_jwt", return_value="user-1"):
        r = client.get("/tipos-cambio?from=2026-05-24&to=2026-05-20", headers={"Authorization": "Bearer x"})
    assert r.status_code == 400
