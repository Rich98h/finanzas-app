"""
Construye servicios Gmail per-request usando refresh tokens cifrados de cada
usuario. Reemplaza el modelo singleton anterior que leía token.json del FS.

`conectar_gmail()` queda como wrapper deprecated solo para el script de
migración del dev user.
"""
import os
import json
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build

SCOPES = ["https://www.googleapis.com/auth/gmail.readonly"]


def _client_info() -> tuple[str, str]:
    raw = os.getenv("GMAIL_CREDENTIALS_JSON", "{}")
    data = json.loads(raw)
    web = data.get("web") or data.get("installed") or {}
    return web.get("client_id", ""), web.get("client_secret", "")


def construir_servicio_gmail(refresh_token: str):
    """Build a Gmail API service for a specific user's refresh token."""
    client_id, client_secret = _client_info()
    creds = Credentials(
        token=None,
        refresh_token=refresh_token,
        token_uri="https://oauth2.googleapis.com/token",
        client_id=client_id,
        client_secret=client_secret,
        scopes=SCOPES,
    )
    return build("gmail", "v1", credentials=creds, cache_discovery=False)


# ─── Deprecated ──────────────────────────────────────────────────────────────
def conectar_gmail():
    """DEPRECATED: usar construir_servicio_gmail(refresh_token) per-user.
    Mantenido solo para scripts/migrate_dev_gmail_token.py."""
    token_json = os.getenv("GMAIL_TOKEN_JSON")
    if not token_json:
        raise RuntimeError("GMAIL_TOKEN_JSON not set — refactor pending")
    data = json.loads(token_json)
    return construir_servicio_gmail(data["refresh_token"])
