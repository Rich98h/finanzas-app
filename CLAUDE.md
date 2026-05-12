# Finanzas App CR — Contexto del Proyecto

## Qué es
App de finanzas personales para Costa Rica. **PWA 100% client-side** que lee
emails bancarios de Gmail directamente desde el browser, los parsea y los guarda
**cifrados** en Supabase. Instalable en iPhone como app nativa.

## Arquitectura (v2.0 — E2E)

```
┌─────────────────────────────────────────────────────────────┐
│  Cliente (PWA en iPhone / browser) — única zona de trust    │
│                                                              │
│  password ─Argon2id→ master_key ─AES→ data_key (memoria)    │
│                                              │               │
│  Gmail API ←OAuth─ token client (GIS)        │               │
│       │                                      │               │
│       ▼                                      ▼               │
│  parsers/* (BAC, BCR, CrediSiman) ──→  cifra(monto,         │
│                                          comercio,           │
│                                          tarjeta)            │
└────────────────────────────────┬─────────────────────────────┘
                                 │ (solo ciphertext + metadata)
                                 ▼
┌─────────────────────────────────────────────────────────────┐
│  Supabase (untrusted)                                       │
│  - auth.users (email/password gestionado por Supabase)      │
│  - transacciones (campos sensibles cifrados, RLS por user)  │
│  - user_keys (salt + encrypted_data_key)                    │
│  - gmail_credentials (tokens cifrados, no usables server)   │
│  - recovery_phrases (data_key cifrada con frase BIP39)      │
└─────────────────────────────────────────────────────────────┘
```

**No hay backend Python.** El antiguo está archivado en `legacy/` como
referencia. Ya no se despliega en Render.

## Stack

### Frontend (React PWA)
- `frontend/src/auth/AuthContext.jsx` — sesión + dataKey en memoria
- `frontend/src/crypto/` — Argon2id KDF, AES-256-GCM, HMAC, BIP39
- `frontend/src/parsers/` — parsers bancarios (BAC, BCR, CrediSiman)
- `frontend/src/lib/gmail.js` — cliente Gmail OAuth en browser (GIS)
- `frontend/src/sync/index.js` — orquestador del sync
- `frontend/src/hooks/useSync.js` — dispara sync on-open + throttle 60s
- `frontend/src/pages/{Signup,Login,Unlock,RecoverAccount}.jsx`

### Supabase
- `supabase/migrations/*.sql` versionado (ver `supabase/README.md`)
- RLS estricto: `auth.uid() = user_id` en cada tabla

## Variables de entorno (Vercel)

| Variable | Descripción |
|---|---|
| `VITE_SUPABASE_URL` | URL de Supabase |
| `VITE_SUPABASE_KEY` | Anon key de Supabase |
| `VITE_GOOGLE_CLIENT_ID` | OAuth client_id de Google Cloud (Web application) |

**Render.com ya no se usa.** `VITE_API_URL` queda obsoleto.

## Base de datos (Supabase)

Esquema E2E — ver `supabase/migrations/*.sql`. Campos cifrados:
`monto_cipher/nonce`, `comercio_cipher/nonce`, `tarjeta_cipher/nonce`,
`notas_cipher/nonce`. Campos en claro (necesarios para agregados):
`banco`, `fecha`, `moneda`, `tipo`, `categoria`, `estado`, `creado_en`.
Detección de duplicados: `email_id_hash` = HMAC(emailId, dataKey) truncado.

## Bancos integrados

| Clave | Remitente Gmail |
|---|---|
| BAC | notificacion@notificacionesbaccr.com |
| BAC_SINPE | sinpe@notificacionesbaccr.com |
| BCR | bcrtarjestcta@bancobcr.com |
| BCR_DEBITO | BCRNotificacion@bancobcr.com |
| BCR_SINPE | mensajero@bancobcr.com |
| CrediSiman | no-reply@simaninternet.net |

## Cómo correr localmente

```bash
cd frontend
npm install
npm run dev
```

Solo frontend. Ya no hay backend Python que iniciar.

## Decisiones técnicas importantes (v2.0)

- **E2E client-side**: parseo y cifrado en el browser. El servidor (Supabase)
  nunca ve plaintext. Promesa cumplida: "ni siquiera yo (owner del backend)
  puedo ver tus datos".
- **Sync on-open**: el usuario abre la PWA → `useSync` dispara sync
  automáticamente (2-5s). Throttle de 60s. No usamos push notifications para
  sync porque en iOS PWA Apple obliga a mostrar UI visible.
- **Frase de recuperación BIP39**: única forma de recuperar acceso si el
  usuario olvida el password. Generada al signup. Si la pierde + olvida
  password → datos irrecuperables (es el costo del E2E).
- **Argon2id puro JS** (`@noble/hashes`): funciona en iOS PWA Safari sin
  bridge WASM problemático.
- **Web Crypto API** para AES-GCM: nativo en todos los browsers modernos.
- **Una sola rama (`main`)**: ya no hay split master/main porque desapareció
  el backend.

## Problemas conocidos / pendientes

- Migración del schema legacy (single-user) al nuevo es destructiva sobre
  columnas plaintext. Ver `supabase/README.md` para el procedimiento.
- Falta UI para configurar Gmail OAuth la primera vez (botón "Conectar Gmail").
  Por ahora se dispara implícitamente al primer sync.
- Sin tests todavía. Prioridad alta agregar tests de `crypto/` con vectores
  conocidos antes de invitar usuarios externos.
