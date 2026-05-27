import pytest
import sys
import os
from unittest.mock import patch, MagicMock

# conftest.py installs supabase + dotenv stubs and env vars before this runs.
# No local module stubs needed here — all local modules import cleanly with supabase mocked.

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
