import pytest
import sys
import os
from unittest.mock import patch, MagicMock

# Set required env vars before importing the app so it doesn't crash on startup
os.environ.setdefault("SUPABASE_JWT_SECRET", "test-secret-key-at-least-32-chars-long!!")
os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")
os.environ.setdefault("SUPABASE_KEY", "dummy")
os.environ.setdefault("GMAIL_TOKEN_ENCRYPTION_KEY", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
os.environ.setdefault("BACKEND_BASE_URL", "https://api.test")

# Stub out heavy third-party modules so the test doesn't need them installed
# and so the local 'supabase/' CLI directory doesn't shadow the package.

# Supabase mock (local supabase/ dir shadows the real package)
_supabase_mock = MagicMock()
_supabase_mock.create_client.return_value = MagicMock()
sys.modules.setdefault("supabase", _supabase_mock)

# Stub out the entire gmail / leer_emails / sincronizar import chain
sys.modules.setdefault("gmail_connect", MagicMock())
sys.modules.setdefault("leer_emails", MagicMock())
sys.modules.setdefault("parsers", MagicMock())
sys.modules.setdefault("base_datos", MagicMock())
sys.modules.setdefault("categorizador", MagicMock())
sys.modules.setdefault("dotenv", MagicMock())
sys.modules.setdefault("sincronizar", MagicMock())
sys.modules.setdefault("gmail_token_store", MagicMock(load_token=MagicMock(return_value=None)))
sys.modules.setdefault("gmail_oauth", MagicMock())
sys.modules.setdefault("bank_senders", MagicMock(
    obtener_senders_activos=MagicMock(return_value=[]),
    agregar_sender=MagicMock(),
    desactivar_sender=MagicMock(),
))
sys.modules.setdefault("llm_parser", MagicMock())

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from main import app
from fastapi.testclient import TestClient

client = TestClient(app)


def test_sync_without_token_returns_401():
    response = client.post("/sync")
    assert response.status_code == 401


def test_sync_with_invalid_token_returns_401():
    response = client.post(
        "/sync",
        headers={"Authorization": "Bearer not.a.valid.jwt.token"}
    )
    assert response.status_code == 401


def test_sync_without_gmail_connection_returns_412():
    fake_user_id = "00000000-0000-0000-0000-000000000001"
    with patch("main._decode_jwt", return_value=fake_user_id), \
         patch("main.gts.load_token", return_value=None):
        response = client.post("/sync", headers={"Authorization": "Bearer valid.jwt.token"})
    assert response.status_code == 412
    assert response.json()["detail"]["error"] == "gmail_not_connected"


def test_sync_with_correctly_signed_token_returns_412():
    """Verifies the actual JWT validation path; /sync now requires Gmail connection so expect 412."""
    from jose import jwt as jose_jwt
    secret = os.environ["SUPABASE_JWT_SECRET"]
    token = jose_jwt.encode(
        {"sub": "00000000-0000-0000-0000-000000000001", "aud": "authenticated"},
        secret,
        algorithm="HS256",
    )
    # JWT is valid but no Gmail token — so 412 is correct
    with patch("main.gts.load_token", return_value=None):
        response = client.post(
            "/sync",
            headers={"Authorization": f"Bearer {token}"},
        )
    assert response.status_code == 412
