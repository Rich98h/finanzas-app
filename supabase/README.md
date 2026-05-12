# Supabase — schema y migraciones

## Aplicar migraciones

Con [Supabase CLI](https://supabase.com/docs/guides/cli) instalado y la variable
`SUPABASE_DB_URL` apuntando a la base remota:

```bash
supabase db push
```

Alternativa: pegar el contenido de cada `migrations/*.sql` en el SQL Editor
del dashboard en orden numérico.

## Orden

| Migración | Qué hace |
|---|---|
| `0001_init.sql` | Schema legacy (single-user, sin RLS). Solo para repos fresh. |
| `0002_multi_user.sql` | Agrega `user_id`, RLS, columnas cifradas. **DESTRUCTIVO** sobre columnas plaintext. |
| `0003_user_keys.sql` | Tabla `user_keys` (salt + encrypted_data_key + KDF params). |
| `0004_gmail_credentials.sql` | Tokens OAuth Gmail cifrados por usuario. |
| `0005_recovery_phrases.sql` | Backup opcional de data_key cifrada con frase BIP39. |

## Backfill desde el schema legacy (single-user)

Si ya tenés datos en el schema viejo y querés conservarlos:

1. Antes de correr `0002`, exportá a CSV:
   ```sql
   copy (select * from transacciones) to stdout with csv header;
   ```
2. Corré `0002` (vacía las columnas plaintext).
3. Hacé signup del owner en la nueva app → genera `user_keys`.
4. Importá las transacciones via la UI (botón **Importar CSV**) — el cliente
   cifra los campos sensibles antes de subirlos.

Si lo más práctico es empezar limpio, basta con `truncate transacciones` y
dejar que el sync inicial desde Gmail re-popule la tabla cifrando todo.
