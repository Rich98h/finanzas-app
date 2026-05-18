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

## URLs en producción
- **Backend API:** `https://finanzas-app-cm4j.onrender.com`
- **Frontend:** Vercel (ver dashboard de Vercel)
- **Health check:** `https://finanzas-app-cm4j.onrender.com/health`
- **Estado sync:** `https://finanzas-app-cm4j.onrender.com/sync/status`

## Stack

### Backend (Python)
- `main.py` — FastAPI + APScheduler (sync cada 6 horas)
- `sincronizar.py` — orquestador principal, retorna `{guardados, duplicados, errores}`
- `leer_emails.py` — lee emails de Gmail con paginación
- `gmail_connect.py` — OAuth2 Gmail, soporta modo headless via env vars
- `parsers.py` — 6 parsers bancarios (BAC, BAC_SINPE, BCR, BCR_DEBITO, BCR_SINPE, CrediSiman)
- `base_datos.py` — cliente Supabase, incluye `obtener_fecha_ultimo_email()` (lookback 7 días)

### Frontend (React)
- `frontend/src/pages/Dashboard.jsx` — incluye botón SyncButton + hook useSyncButton
- `frontend/src/hooks/useDashboard.js` — datos del dashboard via TanStack Query
- `frontend/src/lib/supabase.js` — cliente Supabase + queries + categorización automática

## Variables de entorno

### Render (backend)
| Variable | Descripción |
|---|---|
| `SUPABASE_URL` | URL de Supabase |
| `SUPABASE_KEY` | **`service_role` key** de Supabase (NO el anon key). Necesario para bypasear RLS en inserts del scheduler y de syncs API. Nunca exponer al frontend. |
| `SUPABASE_JWT_SECRET` | Legacy HS256 secret (opcional si se valida vía JWKS con SUPABASE_URL) |
| `HEADLESS` | `true` |
| `GMAIL_TOKEN_JSON` | Contenido completo de token.json |
| `GMAIL_CREDENTIALS_JSON` | Contenido completo de credentials.json |

### Vercel (frontend)
| Variable | Descripción |
|---|---|
| `VITE_SUPABASE_URL` | URL de Supabase |
| `VITE_SUPABASE_KEY` | Anon key (publishable) de Supabase |
| `VITE_API_URL` | `https://finanzas-app-cm4j.onrender.com` |

## Base de datos (Supabase)
Tabla `transacciones` (campos relevantes):
`id, banco, comercio, monto, moneda, fecha, tipo, tarjeta, estado, categoria, creado_en, user_id, excluido, email_id, email_id_hash, monto_cipher/nonce, comercio_cipher/nonce, tarjeta_cipher/nonce`

- **RLS habilitado** en `transacciones`, `budgets`, `user_keys`, `recovery_phrases`: policy `auth.uid() = user_id` para SELECT/INSERT/UPDATE/DELETE.
- **Dedup**: UNIQUE en `email_id_hash` (SHA-256 del Gmail message ID). Filas viejas también tienen `email_id` con plaintext del ID — eso es legacy. Nuevos inserts dejan `email_id=NULL` y solo poblan el hash.
- **Encriptación client-side**: `monto`, `comercio`, `tarjeta` se almacenan en columnas `*_cipher` + `*_nonce` (AES-GCM con master key derivada de password). Las columnas plaintext se setean a NULL después de encriptar.
- **PostgREST cap**: el endpoint REST devuelve máximo 1000 filas por request sin importar `.limit()`. Queries que necesiten más deben paginar con `.range()`.

## React Query: keys que invalidar después de un sync
| Página | Key |
|---|---|
| Dashboard | `['transacciones', mes, isUnlocked()]` |
| Transacciones | `['transacciones-lista', filtros, isUnlocked()]` |

Cualquier mutación que afecte transacciones debe invalidar AMBOS prefixes (`['transacciones']` y `['transacciones-lista']`).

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
# Backend
cd finanzas-app
venv\Scripts\activate        # Windows CMD
python -m uvicorn main:app --reload

# Frontend (otra terminal)
cd frontend
npm run dev
```

## Decisiones técnicas importantes
- **Render en vez de Railway**: Railway no detectaba Python correctamente por el frontend/package.json en el mismo repo. Render detecta Python sin problema.
- **Dos ramas (master/main)**: Surgió por tener frontend y backend en el mismo repo con dos plataformas distintas.
- **Lookback de 7 días**: `obtener_fecha_ultimo_email()` busca desde 7 días antes de la última transacción para no perder emails cuando `creado_en` es más reciente que la fecha real del email.
- **UptimeRobot**: Pinguea `/health` cada 5 minutos para mantener el servidor de Render despierto (plan gratuito se duerme tras 15 min de inactividad).

## Problemas conocidos / pendientes
- Los `errores` en el sync (campo `errores` en `/sync/status`) corresponden a emails que el parser no pudo extraer correctamente O a errores reales de insert (RLS, NULL constraints, etc.). El sincronizar.py ahora distingue duplicados de errores correctamente.
- No hay i18n: toda la UI está en español hardcodeado.
- No hay flujo de onboarding para usuarios nuevos.
- Service worker (Workbox) NO debe cachear rutas de Supabase — stripea headers (incluido `apikey`) al reconstruir requests. Mantener `runtimeCaching` solo para APIs externas tipo BCCR.
