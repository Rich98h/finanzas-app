import os, sys
from unittest.mock import patch, MagicMock

os.environ.setdefault("SUPABASE_JWT_SECRET", "test-secret-at-least-32-chars-long!!!")
os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")
os.environ.setdefault("SUPABASE_KEY", "dummy")
os.environ.setdefault("BACKEND_BASE_URL", "https://api.test")
os.environ.setdefault("FRONTEND_URL", "https://app.test")
os.environ.setdefault("GMAIL_OAUTH_STATE_SECRET", "x" * 32)
os.environ.setdefault("GMAIL_CREDENTIALS_JSON", '{"web":{"client_id":"cid","client_secret":"cs"}}')
os.environ.setdefault("GMAIL_TOKEN_ENCRYPTION_KEY", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
os.environ.setdefault("OPENROUTER_API_KEY", "test")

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
sys.modules.setdefault("bank_senders", MagicMock(
    obtener_senders_activos=MagicMock(return_value=[]),
    agregar_sender=MagicMock(),
    desactivar_sender=MagicMock(),
))
sys.modules.setdefault("llm_parser", MagicMock())
sys.modules.setdefault("bs4", MagicMock())

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from main import app
from fastapi.testclient import TestClient
client = TestClient(app, follow_redirects=False)


def test_post_bank_senders_happy_path():
    with patch("main._decode_jwt", return_value="user-1"), \
         patch("main.bs.agregar_sender") as mock_add:
        r = client.post("/bank-senders", json={"sender_email": "x@bank.cr", "label": "Bank"},
                        headers={"Authorization": "Bearer x"})
    assert r.status_code == 200
    mock_add.assert_called_once_with("user-1", "x@bank.cr", "Bank")


def test_post_bank_senders_400_if_no_email():
    with patch("main._decode_jwt", return_value="user-1"):
        r = client.post("/bank-senders", json={"label": "X"},
                        headers={"Authorization": "Bearer x"})
    assert r.status_code == 400


def test_post_bank_senders_400_if_malformed_email():
    with patch("main._decode_jwt", return_value="user-1"):
        r = client.post("/bank-senders", json={"sender_email": "not-an-email", "label": "X"},
                        headers={"Authorization": "Bearer x"})
    assert r.status_code == 400


def test_post_bank_senders_400_if_no_dot_in_domain():
    with patch("main._decode_jwt", return_value="user-1"):
        r = client.post("/bank-senders", json={"sender_email": "x@localhost", "label": "X"},
                        headers={"Authorization": "Bearer x"})
    assert r.status_code == 400


def test_delete_bank_senders_happy_path():
    with patch("main._decode_jwt", return_value="user-1"), \
         patch("main.bs.desactivar_sender") as mock_del:
        r = client.delete("/bank-senders/x@bank.cr", headers={"Authorization": "Bearer x"})
    assert r.status_code == 200
    mock_del.assert_called_once_with("user-1", "x@bank.cr")


def test_scan_412_if_gmail_not_connected():
    with patch("main._decode_jwt", return_value="user-1"), \
         patch("main.gts.load_token", return_value=None):
        r = client.get("/scan-bank-senders", headers={"Authorization": "Bearer x"})
    assert r.status_code == 412


def test_scan_returns_sugerencias():
    fake_service = MagicMock()
    fake_service.users.return_value.messages.return_value.list.return_value.execute.return_value = {
        "messages": [{"id": "m1"}, {"id": "m2"}],
    }
    def fake_get(userId, id, format, metadataHeaders):
        from_header = "<notif@bancopopular.fi.cr>" if id == "m1" else "<unknown@randomsite.com>"
        m = MagicMock()
        m.execute.return_value = {"payload": {"headers": [{"name": "From", "value": from_header}]}}
        return m
    fake_service.users.return_value.messages.return_value.get.side_effect = fake_get

    with patch("main._decode_jwt", return_value="user-1"), \
         patch("main.gts.load_token", return_value={"refresh_token": "rt", "gmail_email": "x", "scope": "x"}), \
         patch("main.construir_servicio_gmail", return_value=fake_service), \
         patch("main.bs.obtener_senders_activos", return_value=[]):
        r = client.get("/scan-bank-senders", headers={"Authorization": "Bearer x"})

    assert r.status_code == 200
    data = r.json()
    sugerencias = data["sugerencias"]
    popular_sug = next((s for s in sugerencias if "popular" in s["email"]), None)
    assert popular_sug is not None
    assert popular_sug["high_confidence"] is True
