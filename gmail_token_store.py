"""
Stores per-user Gmail OAuth refresh tokens, encrypted at rest with AES-GCM.

The encryption key (GMAIL_TOKEN_ENCRYPTION_KEY env var, 32 bytes base64) is
held only by the backend. Compromise of the Supabase DB alone doesn't expose
the tokens — the attacker also needs the env var.
"""
import os
import base64
import datetime as dt
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from supabase import create_client

_SUPABASE_URL = os.getenv("SUPABASE_URL", "")
_SUPABASE_KEY = os.getenv("SUPABASE_KEY", "")
_KEY_B64 = os.getenv("GMAIL_TOKEN_ENCRYPTION_KEY", "")

_supabase = create_client(_SUPABASE_URL, _SUPABASE_KEY) if _SUPABASE_URL else None
_key_bytes = base64.b64decode(_KEY_B64) if _KEY_B64 else None
_aead = AESGCM(_key_bytes) if _key_bytes else None


def _check_ready():
    if _aead is None:
        raise RuntimeError("GMAIL_TOKEN_ENCRYPTION_KEY not configured")
    if _supabase is None:
        raise RuntimeError("Supabase client not configured")


def save_token(user_id: str, refresh_token: str, gmail_email: str, scope: str) -> None:
    """Encrypt + upsert. Clears revoked_at if the token is being refreshed."""
    _check_ready()
    nonce = os.urandom(12)
    cipher = _aead.encrypt(nonce, refresh_token.encode("utf-8"), None)
    _supabase.table("user_gmail_tokens").upsert({
        "user_id": user_id,
        "refresh_token_cipher": base64.b64encode(cipher).decode("ascii"),
        "refresh_token_nonce":  base64.b64encode(nonce).decode("ascii"),
        "gmail_email": gmail_email,
        "scope": scope,
        "revoked_at": None,
    }).execute()


def load_token(user_id: str) -> dict | None:
    """Returns {refresh_token, gmail_email, scope} or None if not connected."""
    _check_ready()
    res = _supabase.table("user_gmail_tokens") \
        .select("refresh_token_cipher, refresh_token_nonce, gmail_email, scope") \
        .eq("user_id", user_id) \
        .is_("revoked_at", None) \
        .maybe_single() \
        .execute()
    row = res.data if res else None
    if not row:
        return None
    cipher = base64.b64decode(row["refresh_token_cipher"])
    nonce  = base64.b64decode(row["refresh_token_nonce"])
    refresh_token = _aead.decrypt(nonce, cipher, None).decode("utf-8")
    return {
        "refresh_token": refresh_token,
        "gmail_email":   row["gmail_email"],
        "scope":         row["scope"],
    }


def revoke(user_id: str) -> None:
    _check_ready()
    _supabase.table("user_gmail_tokens") \
        .update({"revoked_at": dt.datetime.now(dt.timezone.utc).isoformat()}) \
        .eq("user_id", user_id) \
        .execute()


def is_connected(user_id: str) -> bool:
    return load_token(user_id) is not None


def touch_last_sync(user_id: str) -> None:
    _check_ready()
    _supabase.table("user_gmail_tokens") \
        .update({"last_sync_at": dt.datetime.now(dt.timezone.utc).isoformat()}) \
        .eq("user_id", user_id) \
        .execute()
