# Finanzas App CR — Contexto del Proyecto

## Qué es
App de finanzas personales para Costa Rica. Lee emails bancarios de Gmail, los parsea y los guarda en Supabase. El frontend es una PWA instalada en iPhone.

## Arquitectura

```
GitHub (Rich98h/finanzas-app)
├── Backend Python  → Render.com (auto-deploy desde rama master)
└── Frontend React  → Vercel (auto-deploy desde rama main)
```

**IMPORTANTE:** Hay dos ramas activas:
- `master` → backend Python, hace deploy en Render
- `main` → frontend React, hace deploy en Vercel
- Para subir cambios al frontend: `git push origin master:main --force`
- Para subir cambios al backend: `git push` (va a master)

## Cómo trabajar en este repo
- Hacé lo que pedí. Si ves otra mejora que valga la pena, anotala al final y no la toqués.
- Backend: corré una vez los tests de lo que cambiaste (`python -m pytest tests/test_<modulo>.py -q`) y, al terminar, una vez la suite completa (`python -m pytest tests/ -q`).
- Frontend: no tiene tests. Al terminar, corré `npm run build` una vez desde `frontend/` y decime qué debería revisar yo a mano en el iPhone.
- No repitás tests que ya pasaron, ni hagás benchmarks o comparaciones entre versión vieja y nueva, salvo que lo pida.
- Excepción: si el bug es difícil de reproducir o el cambio es riesgoso (migraciones de Supabase, RLS, cifrado, tokens de Gmail, dedup), verificá todo lo que haga falta.
- Al final, decime qué quedó débil o sin verificar.

## URLs en producción
- **Backend API:** `https://finanzas-app-cm4j.onrender.com`
- **Frontend:** Vercel (ver dashboard de Vercel)
- **Health check:** `https://finanzas-app-cm4j.onrender.com/health`
- **Estado sync:** `https://finanzas-app-cm4j.onrender.com/sync/status`

## Stack

### Backend (Python)
- `main.py` — FastAPI; sin scheduler (sync 100% manual via JWT). Endpoints: `/sync`, `/sync/status`, `/auth/gmail/start`, `/auth/gmail/callback`, `DELETE /auth/gmail`, `/scan-bank-senders`, `/bank-senders` (POST/DELETE)
- `sincronizar.py` — orquestador per-user; router regex→LLM fallback; retorna `{guardados, duplicados, ignorados, errores, pendientes, fallos_ia, llm_calls}`
- `leer_emails.py` — recibe `senders` dinámicos (per-user, no hardcoded); devuelve `sender` por email
- `gmail_connect.py` — `construir_servicio_gmail(refresh_token)` per-request (no singleton)
- `gmail_token_store.py` — cifra/descifra refresh tokens con AES-GCM (`GMAIL_TOKEN_ENCRYPTION_KEY`)
- `gmail_oauth.py` — OAuth flow per-user con state JWT (`GMAIL_OAUTH_STATE_SECRET`)
- `bank_senders.py` — helpers para `user_bank_senders` (lista per-usuario, seed lazy de 6 defaults)
- `llm_parser.py` — fallback LLM via OpenRouter (`google/gemini-3.5-flash-lite`) para senders desconocidos o regex fallidos; auto-categoriza
- `parsers.py` — 6 parsers regex bancarios (BAC, BAC_SINPE, BCR, BCR_DEBITO, BCR_SINPE, CrediSiman) — fast path para senders conocidos
- `base_datos.py` — cliente Supabase; `guardar_transaccion(t, email_id, user_id)` con user_id requerido; usa `categoria_llm` si vino del LLM y es válida, sino `categorizador.py`
- `scripts/migrate_dev_gmail_token.py` — script one-shot que migró el token desktop del dev

### Frontend (React)
- `frontend/src/pages/Dashboard.jsx` — totales, gráficos y SyncButton
- `frontend/src/pages/Transacciones.jsx`, `Categorias.jsx` — lista con filtros, transacciones manuales, categorías y reglas del usuario
- `frontend/src/pages/Onboarding.jsx` (`/onboarding`) — conectar/reconectar Gmail + primer sync. Acá redirige el callback de OAuth
- `frontend/src/pages/Settings.jsx` (`/settings`) — estado de Gmail, desconectar, agregar/quitar/buscar bancos
- `frontend/src/pages/Login.jsx`, `Signup.jsx`, `RecoverAccount.jsx` — auth y recuperación con frase de 12 palabras
- `frontend/src/crypto/` — AES-GCM, Argon2id, clave maestra en memoria
- `frontend/src/hooks/useAllTransacciones.js` — query única; todas las vistas derivan de acá
- `frontend/src/lib/api.js` — único punto de entrada al backend: siempre manda el token y lanza `ApiError` con código. No usar `fetch` directo
- `frontend/src/lib/sync.js` + `hooks/useSync.js` — sync, cifrado de filas nuevas y refresco. El resultado es la respuesta de `POST /sync`; `/sync/status` solo se usa si se corta la conexión
- `frontend/src/lib/totales.js` — qué cuenta como gasto y conversión a CRC. Toda pantalla que sume montos usa estas funciones y `useTipoCambio()`
- `frontend/vercel.json` — manda todas las rutas a `index.html`; sin esto, entrar directo a `/onboarding` da 404
- `frontend/src/hooks/useDashboard.js` — datos del dashboard via TanStack Query
- `frontend/src/lib/supabase.js` — cliente Supabase + queries + categorización + cifrado client-side

## Variables de entorno

### Render (backend)
| Variable | Descripción |
|---|---|
| `SUPABASE_URL` | URL de Supabase |
| `SUPABASE_KEY` | **`service_role` key** de Supabase (NO el anon key). Necesario para bypasear RLS en inserts. Nunca exponer al frontend. |
| `SUPABASE_JWT_SECRET` | Legacy HS256 secret (opcional si se valida vía JWKS con SUPABASE_URL) |
| `GMAIL_CREDENTIALS_JSON` | Web OAuth client de Google (`{"web":{"client_id":..., "client_secret":..., "redirect_uris":[...]}}`). Compartido para todos los users. |
| `GMAIL_TOKEN_ENCRYPTION_KEY` | 32 bytes base64 (`openssl rand -base64 32`). Cifra refresh tokens en `user_gmail_tokens`. Si se pierde, todos los users tienen que reconectar Gmail. |
| `GMAIL_OAUTH_STATE_SECRET` | 32 bytes random para firmar el JWT del state param del OAuth flow |
| `BACKEND_BASE_URL` | `https://finanzas-app-cm4j.onrender.com` — usado para construir el redirect URI |
| `FRONTEND_URL` | URL de Vercel — usado en CORS y en redirects OAuth post-callback |
| `OPENROUTER_API_KEY` | API key para el LLM parser fallback (`google/gemini-3.5-flash-lite`). Modelo configurable via `OPENROUTER_MODEL` (default ya en código). |

### Vercel (frontend)
| Variable | Descripción |
|---|---|
| `VITE_SUPABASE_URL` | URL de Supabase |
| `VITE_SUPABASE_KEY` | Anon key (publishable) de Supabase |
| `VITE_API_URL` | `https://finanzas-app-cm4j.onrender.com` |

## Base de datos (Supabase)

**Tabla `transacciones`** (campos relevantes):
`id, banco, comercio, monto, moneda, fecha, tipo, tarjeta, estado, categoria, creado_en, user_id, excluido, email_id, email_id_hash, monto_cipher/nonce, comercio_cipher/nonce, tarjeta_cipher/nonce`

**Tabla `user_gmail_tokens`** (1 fila por user):
`user_id (PK), refresh_token_cipher, refresh_token_nonce, gmail_email, scope, last_sync_at, revoked_at, created_at`
RLS: el user solo puede leer (SELECT) su fila — nunca INSERT/UPDATE/DELETE; solo service_role escribe.

**Tabla `sync_runs`** (historial):
`id (bigserial), user_id, started_at, finished_at, result_json, error_text`
RLS: SELECT propio.

**Tabla `user_bank_senders`** (lista per-usuario):
`id, user_id, sender_email, label, active, created_at` con UNIQUE `(user_id, sender_email)`
RLS: SELECT/INSERT/UPDATE/DELETE propios. Lazy-seedeada con 6 defaults al primer sync o al agregar el primer banco, solo si el user nunca tuvo filas.

**Notas:**
- **RLS habilitado** en todas: policy `auth.uid() = user_id`.
- **Dedup transacciones**: índice único parcial `(user_id, email_id_hash) WHERE email_id_hash IS NOT NULL` (SHA-256 del Gmail message ID). Filas viejas tienen plaintext `email_id` (legacy); nuevas dejan `email_id=NULL`.
- **Encriptación client-side**: `monto`, `comercio`, `tarjeta` se almacenan en `*_cipher` + `*_nonce` (AES-GCM con master key derivada de password). Plaintext se setea a NULL después de encriptar.
- **Migraciones**: `0001`–`0008` crean todo lo que usa la app. Producción tiene además `budgets`, `presupuestos` y `user_subscription_overrides`, sin migración porque el código no las usa. No correr `supabase db push` contra producción sin revisar antes qué migraciones figuran como aplicadas: varias no son idempotentes.
- **PostgREST cap**: 1000 filas/request. Paginar con `.range()` para más.

## React Query
Hay una sola query de transacciones: `['transacciones', isUnlocked()]`. Cualquier mutación que las afecte debe invalidar `['transacciones']`.

## Bancos integrados

**Fast path (regex parser, hardcoded en `sincronizar.py:SENDERS_CON_REGEX`):**
| Clave | Remitente Gmail |
|---|---|
| BAC | notificacion@notificacionesbaccr.com |
| BAC_SINPE | sinpe@notificacionesbaccr.com |
| BCR | bcrtarjestcta@bancobcr.com |
| BCR_DEBITO | bcrnotificacion@bancobcr.com |
| BCR_SINPE | mensajero@bancobcr.com |
| CrediSiman | no-reply@simaninternet.net |

**Slow path (LLM via OpenRouter):** cualquier otro sender que el user agregue a `user_bank_senders` desde `/settings`. El LLM extrae transacción + categoría auto. Cap por sync: `MAX_LLM_CALLS_PER_SYNC = 200`; los que lo pasan se cuentan en `pendientes` y se recuperan importando ese mes desde `/settings` (`POST /sync` con `since` y `until`).

**Wizard de detección:** `GET /scan-bank-senders` busca en los últimos 90 días de Gmail (cap `MAX_EMAILS_TO_SCAN = 100`) emails con keywords transaccionales, agrupa por sender, marca `high_confidence` si el dominio matchea `CR_BANK_DOMAINS_KNOWN`, sugiere top 15 (filtrando los ya activos).

## Cómo correr localmente
```bash
# Backend
cd finanzas-app
venv\Scripts\activate        # Windows CMD
python -m uvicorn main:app --reload

# Frontend (otra terminal)
cd frontend
npm run dev
```

## Decisiones técnicas importantes
- **Render en vez de Railway**: Railway no detectaba Python correctamente por el frontend/package.json en el mismo repo.
- **Dos ramas (master/main)**: Surgió por tener frontend y backend en el mismo repo con dos plataformas distintas.
- **Sin scheduler**: el sync de cada 6h fue eliminado en el refactor multi-tenant. Sync es 100% manual via JWT. Razón: cada user tiene su propio Gmail token (no compartido). Posible scheduler multi-tenant en fase 2.
- **Cuota de Gmail**: hay un límite por minuto y usuario. `leer_emails.py` usa `execute(num_retries=...)` para esperar y seguir, así que un sync con meses atrasados tarda minutos. Por eso `/sync` es `def` (corre en otro hilo) y no `async def`. Los emails se descargan todos antes de guardar: guardar de a poco movería el lookback y se perderían los más viejos si el sync se corta.
- **Lookback de 7 días**: `obtener_fecha_ultimo_email(user_id)` busca desde 7 días antes de la última transacción del user.
- **UptimeRobot**: Pinguea `/health` cada 5 min para mantener Render despierto (Free tier se duerme tras 15 min).
- **Google OAuth en modo Testing**: Refresh tokens expiran cada 7 días. Cuando pasa, Inicio muestra el aviso "Reconectá tu Gmail". Para production sin warning, pedir Google verification (4-8 semanas, no bloquea beta).
- **Volver de Google recarga la app** y se pierde la clave maestra (solo vive en memoria). `RequireUnlocked` manda a `/login` con la página de origen y, al entrar, Login vuelve ahí. Nunca guardar la clave para evitarlo.
- **Tipo de cambio**: `api.hacienda.go.cr/indicadores/tc` → `dolar.venta.valor`. `TC_RESPALDO` (520) solo si la API falla.
- **Orden de categorización**: reglas del usuario (`user_categorization_rules`) → categoría del LLM si está en `CATEGORIAS_VALIDAS` → `categorizador.py`.

## Problemas conocidos / pendientes
- **No hay i18n**: toda la UI está en español hardcodeado.
- **Service worker (Workbox) NO debe cachear rutas de Supabase** — stripea headers (incluido `apikey`) al reconstruir requests. Mantener `runtimeCaching` solo para APIs externas tipo BCCR.
