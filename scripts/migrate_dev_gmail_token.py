#!/usr/bin/env python
"""
One-shot migration: toma el GMAIL_TOKEN_JSON actual (del dev user) y lo
guarda en user_gmail_tokens cifrado con GMAIL_TOKEN_ENCRYPTION_KEY.

Uso:
    python scripts/migrate_dev_gmail_token.py <user_id>

Requiere env vars:
    SUPABASE_URL, SUPABASE_KEY (service_role), GMAIL_TOKEN_JSON,
    GMAIL_CREDENTIALS_JSON, GMAIL_TOKEN_ENCRYPTION_KEY

Idempotente: si la fila ya existe, hace upsert con el nuevo token.
"""
import os
import sys
import json


def _check_args_and_env():
    """Validate CLI args and required env vars before importing heavy deps."""
    if len(sys.argv) != 2:
        print("Usage: python scripts/migrate_dev_gmail_token.py <user_id>")
        sys.exit(2)

    token_json = os.getenv("GMAIL_TOKEN_JSON")
    if not token_json:
        print("ERROR: GMAIL_TOKEN_JSON not set")
        sys.exit(1)
    if not os.getenv("GMAIL_TOKEN_ENCRYPTION_KEY"):
        print("ERROR: GMAIL_TOKEN_ENCRYPTION_KEY not set")
        sys.exit(1)

    try:
        data = json.loads(token_json)
    except json.JSONDecodeError as exc:
        print(f"ERROR: GMAIL_TOKEN_JSON is not valid JSON: {exc}")
        sys.exit(1)

    refresh_token = data.get("refresh_token")
    if not refresh_token:
        print("ERROR: GMAIL_TOKEN_JSON missing refresh_token field")
        sys.exit(1)

    return sys.argv[1], refresh_token


def main():
    user_id, refresh_token = _check_args_and_env()

    # Append (not insert) project root so site-packages takes priority.
    # The local `supabase/` directory (Supabase CLI metadata) would otherwise
    # shadow the supabase Python package.
    sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

    import gmail_token_store as gts
    from gmail_connect import construir_servicio_gmail

    # Verify the token works by calling Gmail
    print("Verifying token by calling Gmail API...")
    service = construir_servicio_gmail(refresh_token)
    profile = service.users().getProfile(userId="me").execute()
    email = profile.get("emailAddress", "")
    print(f"  -> Connected as: {email}")

    print(f"Saving token for user_id={user_id}...")
    gts.save_token(user_id, refresh_token, email, "gmail.readonly")
    print(f"OK migrated user {user_id} -> {email}")


if __name__ == "__main__":
    main()
