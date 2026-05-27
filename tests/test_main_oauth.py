import os
import sys
from unittest.mock import patch, MagicMock

# conftest.py installs supabase + dotenv stubs and env vars before this runs.
# All local modules import cleanly — no stubs needed here.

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
