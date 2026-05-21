import os
import sys
from unittest.mock import patch, MagicMock

os.environ.setdefault("SUPABASE_JWT_SECRET", "test-secret-at-least-32-chars-long!!!")
os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")
os.environ.setdefault("SUPABASE_KEY", "dummy")
os.environ.setdefault("BACKEND_BASE_URL", "https://api.test")
os.environ.setdefault("FRONTEND_URL", "https://app.test")
os.environ.setdefault("GMAIL_OAUTH_STATE_SECRET", "x" * 32)
os.environ.setdefault("GMAIL_CREDENTIALS_JSON", '{"web":{"client_id":"cid","client_secret":"cs"}}')
os.environ.setdefault("GMAIL_TOKEN_ENCRYPTION_KEY", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")

_supabase_mock = MagicMock()
_supabase_mock.create_client.return_value = MagicMock()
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
sys.modules.setdefault("bank_senders", MagicMock(
    obtener_senders_activos=MagicMock(return_value=[]),
    agregar_sender=MagicMock(),
    desactivar_sender=MagicMock(),
))
sys.modules.setdefault("llm_parser", MagicMock())

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from main import app
from fastapi.testclient import TestClient
client = TestClient(app, follow_redirects=False)


def test_oauth_start_returns_url():
    with patch("main._decode_jwt", return_value="user-1"), \
         patch("main.gox.build_state", return_value="STATE123"), \
         patch("main.gox.build_consent_url", return_value="https://accounts.google.com/o/oauth2/v2/auth?state=STATE123"):
        r = client.get("/auth/gmail/start", headers={"Authorization": "Bearer x"})
    assert r.status_code == 200
    assert "accounts.google.com" in r.json()["url"]


def test_oauth_callback_redirects_on_success():
    with patch("main.gox.verify_state", return_value="user-1"), \
         patch("main.gox.exchange_code", return_value={"refresh_token": "rt", "email": "x@y.com", "scope": "gmail.readonly"}), \
         patch("main.gts.save_token"):
        r = client.get("/auth/gmail/callback?code=abc&state=xyz")
    assert r.status_code in (302, 307)
    assert "gmail_connected=true" in r.headers["location"]


def test_oauth_callback_redirects_on_state_expired():
    with patch("main.gox.verify_state", side_effect=ValueError("expired")):
        r = client.get("/auth/gmail/callback?code=abc&state=xyz")
    assert r.status_code in (302, 307)
    assert "gmail_error=state_expired" in r.headers["location"]


def test_oauth_callback_redirects_on_scope_missing():
    with patch("main.gox.verify_state", return_value="user-1"), \
         patch("main.gox.exchange_code", return_value={"refresh_token": "rt", "email": "x@y.com", "scope": "other.scope"}):
        r = client.get("/auth/gmail/callback?code=abc&state=xyz")
    assert r.status_code in (302, 307)
    assert "gmail_error=scope_missing" in r.headers["location"]
