"""
Google OAuth 2.0 flow for Gmail read-only access.

Uses a HS256 JWT for the OAuth `state` param to prevent CSRF and to attribute
the callback to the right user_id without storing pending sessions server-side.
"""
import os
import json
import urllib.parse
import urllib.request
from jose import jwt, JWTError

_STATE_SECRET = os.getenv("GMAIL_OAUTH_STATE_SECRET", "")
_CREDS_JSON = os.getenv("GMAIL_CREDENTIALS_JSON", "{}")
_BACKEND_BASE = os.getenv("BACKEND_BASE_URL", "")

_creds = json.loads(_CREDS_JSON)
_web = _creds.get("web") or _creds.get("installed") or {}
_CLIENT_ID = _web.get("client_id", "")
_CLIENT_SECRET = _web.get("client_secret", "")
_REDIRECT_URI = f"{_BACKEND_BASE.rstrip('/')}/auth/gmail/callback"

SCOPES = "https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/userinfo.email"


def build_state(user_id: str, ttl_seconds: int = 300) -> str:
    import time
    payload = {"sub": user_id, "exp": int(time.time()) + ttl_seconds, "purpose": "gmail_oauth"}
    return jwt.encode(payload, _STATE_SECRET, algorithm="HS256")


def verify_state(token: str) -> str:
    try:
        payload = jwt.decode(token, _STATE_SECRET, algorithms=["HS256"])
    except JWTError as e:
        raise ValueError(f"invalid state: {e}")
    if payload.get("purpose") != "gmail_oauth":
        raise ValueError("wrong state purpose")
    return payload["sub"]


def build_consent_url(state: str) -> str:
    params = {
        "client_id":     _CLIENT_ID,
        "redirect_uri":  _REDIRECT_URI,
        "response_type": "code",
        "scope":         SCOPES,
        "access_type":   "offline",
        "prompt":        "consent",
        "state":         state,
    }
    return "https://accounts.google.com/o/oauth2/v2/auth?" + urllib.parse.urlencode(params)


def exchange_code(code: str) -> dict:
    """Exchanges authorization code for tokens; fetches userinfo to get email."""
    token_req = urllib.parse.urlencode({
        "code":          code,
        "client_id":     _CLIENT_ID,
        "client_secret": _CLIENT_SECRET,
        "redirect_uri":  _REDIRECT_URI,
        "grant_type":    "authorization_code",
    }).encode("utf-8")
    req = urllib.request.Request("https://oauth2.googleapis.com/token", data=token_req, method="POST")
    with urllib.request.urlopen(req, timeout=15) as resp:
        tokens = json.loads(resp.read())
    refresh_token = tokens.get("refresh_token")
    if not refresh_token:
        raise ValueError("Google did not return refresh_token (user may not have granted offline access)")
    access_token = tokens["access_token"]
    scope = tokens.get("scope", "")

    userinfo_req = urllib.request.Request(
        "https://www.googleapis.com/oauth2/v2/userinfo",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    with urllib.request.urlopen(userinfo_req, timeout=15) as resp:
        userinfo = json.loads(resp.read())
    email = userinfo.get("email", "")

    return {"refresh_token": refresh_token, "email": email, "scope": scope}
