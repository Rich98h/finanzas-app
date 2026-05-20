import os
import sys
import time
import pytest

os.environ.setdefault("GMAIL_OAUTH_STATE_SECRET", "y" * 32)
os.environ.setdefault("GMAIL_CREDENTIALS_JSON", '{"web":{"client_id":"cid","client_secret":"cs"}}')
os.environ.setdefault("BACKEND_BASE_URL", "https://api.example.com")

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import gmail_oauth as gox


def test_state_roundtrip():
    s = gox.build_state("user-42")
    assert gox.verify_state(s) == "user-42"


def test_state_expired():
    s = gox.build_state("user-42", ttl_seconds=1)
    time.sleep(2)
    with pytest.raises(ValueError):
        gox.verify_state(s)


def test_state_signed_with_other_secret(monkeypatch):
    s = gox.build_state("user-42")
    monkeypatch.setenv("GMAIL_OAUTH_STATE_SECRET", "z" * 32)
    import importlib
    importlib.reload(gox)
    with pytest.raises(ValueError):
        gox.verify_state(s)


def test_consent_url_contains_required_params():
    url = gox.build_consent_url("STATE123")
    assert "client_id=cid" in url
    assert "scope=" in url
    assert "gmail.readonly" in url
    assert "state=STATE123" in url
    assert "access_type=offline" in url
    assert "prompt=consent" in url
    assert "response_type=code" in url


def test_state_wrong_purpose(monkeypatch):
    """If someone reuses a non-gmail_oauth state, verify_state must reject it."""
    import importlib
    importlib.reload(gox)  # ensure module uses current env secret after any prior reload
    from jose import jwt as _jwt
    import time
    payload = {"sub": "u1", "exp": int(time.time()) + 300, "purpose": "other"}
    bad = _jwt.encode(payload, gox._STATE_SECRET, algorithm="HS256")
    with pytest.raises(ValueError, match="purpose"):
        gox.verify_state(bad)
