# Scripts

## migrate_dev_gmail_token.py

Migra el token de Gmail del dev user a la tabla `user_gmail_tokens`. Solo se corre una vez despues de aplicar la migration de `user_gmail_tokens` (Task 1 del plan multi-tenant beta).

### Uso

```bash
# Activar venv
venv\Scripts\activate  # Windows CMD
# .\venv\Scripts\Activate.ps1  # PowerShell

# Cargar env vars (de .env local o de Render dashboard)
export SUPABASE_URL="https://dyscwafarhjjmsbvqgps.supabase.co"
export SUPABASE_KEY="<service_role key>"
export GMAIL_TOKEN_JSON='<contenido completo del env var de Render>'
export GMAIL_CREDENTIALS_JSON='<contenido completo>'
export GMAIL_TOKEN_ENCRYPTION_KEY="<generar con: openssl rand -base64 32>"

# Correr
python scripts/migrate_dev_gmail_token.py 2c8ef8d4-ea78-466a-ac56-2ca213e09b4f
```

Esperado:
```
Verifying token by calling Gmail API...
  -> Connected as: rich98h@gmail.com
Saving token for user_id=2c8ef8d4-...
OK migrated user 2c8ef8d4-... -> rich98h@gmail.com
```

### Verificar en Supabase

```sql
SELECT user_id, gmail_email, created_at FROM user_gmail_tokens;
```

Debe mostrar la fila del dev.
