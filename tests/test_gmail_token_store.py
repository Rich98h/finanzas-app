import os
import sys
import pytest
from unittest.mock import MagicMock

# Setup env vars BEFORE importing
os.environ.setdefault("GMAIL_TOKEN_ENCRYPTION_KEY", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")  # 32 bytes (256-bit) base64
os.environ.setdefault("SUPABASE_URL", "https://example.supabase.co")
os.environ.setdefault("SUPABASE_KEY", "dummy")

# Stub supabase to avoid network
_mock_client = MagicMock()
_mock_supabase = MagicMock()
_mock_supabase.create_client.return_value = _mock_client
sys.modules.setdefault("supabase", _mock_supabase)

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import gmail_token_store as gts


def test_save_load_roundtrip():
    """save_token + load_token must return the original refresh_token."""
    _mock_client.reset_mock()
    captured = {}
    def fake_upsert(payload):
        captured.update(payload)
        return MagicMock(execute=MagicMock())
    _mock_client.table.return_value.upsert.side_effect = fake_upsert

    gts.save_token("user-1", "refresh-abc-123", "u@example.com", "gmail.readonly")
    assert captured["refresh_token_cipher"] != "refresh-abc-123"  # actually encrypted
    cipher = captured["refresh_token_cipher"]
    nonce = captured["refresh_token_nonce"]

    # Simulate load
    _mock_client.table.return_value.select.return_value.eq.return_value.is_.return_value.maybe_single.return_value.execute.return_value = MagicMock(
        data={"refresh_token_cipher": cipher, "refresh_token_nonce": nonce, "gmail_email": "u@example.com", "scope": "gmail.readonly"}
    )
    loaded = gts.load_token("user-1")
    assert loaded["refresh_token"] == "refresh-abc-123"
    assert loaded["gmail_email"] == "u@example.com"


def test_load_returns_none_if_no_row():
    _mock_client.table.return_value.select.return_value.eq.return_value.is_.return_value.maybe_single.return_value.execute.return_value = MagicMock(data=None)
    assert gts.load_token("user-2") is None


def test_load_fails_with_wrong_key(monkeypatch):
    """Cipher saved with key A must fail decryption with key B."""
    _mock_client.reset_mock()
    captured = {}
    def fake_upsert(payload):
        captured.update(payload)
        return MagicMock(execute=MagicMock())
    _mock_client.table.return_value.upsert.side_effect = fake_upsert
    gts.save_token("user-3", "abc", "x@y.com", "gmail.readonly")
    cipher = captured["refresh_token_cipher"]
    nonce = captured["refresh_token_nonce"]

    # Reload module with different key
    monkeypatch.setenv("GMAIL_TOKEN_ENCRYPTION_KEY", "ERERERERERERERERERERERERERERERERERERERERERE=")  # different 32-byte key
    import importlib
    importlib.reload(gts)
    _mock_client.table.return_value.select.return_value.eq.return_value.is_.return_value.maybe_single.return_value.execute.return_value = MagicMock(
        data={"refresh_token_cipher": cipher, "refresh_token_nonce": nonce, "gmail_email": "x@y.com", "scope": "gmail.readonly"}
    )
    with pytest.raises(Exception):
        gts.load_token("user-3")
