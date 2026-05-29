# Roadmap a Enterprise — Finanzas App CR

> **Cómo usar este doc:** Es un roadmap maestro de **8 etapas**. Cada etapa es una sesión (o varias) de vibecoding con Claude, acotada y con "Definition of Done" verificable. No empieces la siguiente hasta cerrar la anterior. Tachá los `- [ ]` a medida que avances.

**Objetivo global:** Llevar la app de "funciona para mí" a "escala a miles de usuarios con calidad enterprise", reutilizando la lógica de dominio que ya existe (parsers, crypto, RLS) y cambiando *cómo corre el trabajo*, *cómo entran los datos* y *cómo se despliega*.

**Principio rector:** Refactor incremental, nunca big-bang. Cada etapa deja la app desplegable y mejor que antes.

---

## 🛠️ Setup inicial de Claude (hacelo ANTES de la Etapa 1)

Esto es lo que convierte "vibecoding" en "vibecoding de nivel enterprise". Invertí 1-2 horas acá; te ahorra semanas.

### A. Skills de Claude Code que vas a usar todo el tiempo

| Skill | Cuándo invocarla | Para qué etapa |
|---|---|---|
| `/autopilot` | Tarea autocontenida de punta a punta (plan → crítica → implementa → review → PR) | Etapas grandes (2, 6) |
| `/bugfix` | Bug concreto reproducible (repro falla → fix mínimo → test de regresión → PR) | Etapa 1 (CI), continuo |
| `/code-review` | Revisar el diff antes de cada merge (correctness + simplificación) | **Toda** etapa, antes de PR |
| `/security-review` | Revisión de seguridad del diff de la rama | Etapas 3, 5, 7 (crypto/OAuth/datos) |
| `/investigate` | Root-cause de un incidente/log raro, sin tocar código todavía | Continuo (prod) |
| `/verify` | Correr la app de verdad y observar que el cambio funciona | Cierre de cada etapa |
| `/run` | Levantar la app para ver un cambio funcionando | Continuo |
| `/dashboard` | Generar la vista de observabilidad/métricas | Etapa 5 |
| `/docs` | Generar/actualizar documentación de una feature o módulo | Cierre de cada etapa |
| `/simplify` | Limpieza de reuso/eficiencia (solo calidad, no bugs) | Tras implementar |
| `/session-start-hook` | Configurar el repo para que las sesiones web puedan correr tests/linters | Etapa 1 |
| `/fewer-permission-prompts` | Reducir prompts de permiso analizando tus transcripts | Setup |
| `/update-config` | Configurar hooks, permisos y env vars en settings.json | Setup + Etapa 1 |
| `/claude-api` | Si metés features con la API de Claude (ej. categorización IA) | Etapa 8 (opcional) |
| `/loop` | Correr algo en intervalos (ej. "revisá el deploy cada 5 min") | Ops |

> **Patrón de trabajo recomendado por tarea:** `Plan` (subagent o ExitPlanMode) → implementar → `/code-review` → arreglar → `/verify` → commit → `/security-review` (si toca seguridad) → PR. Para tareas grandes, `/autopilot` hace casi todo eso solo.

### B. MCP servers a conectar (ya tenés varios disponibles en este entorno)

| MCP | Qué te da | Prioridad |
|---|---|---|
| **GitHub MCP** | PRs, CI status, reviews, issues — sin salir de Claude | Alta (ya conectado) |
| **Supabase MCP** | `list_tables`, `apply_migration`, `execute_sql`, `get_logs`, `get_advisors`, `generate_typescript_types` | **Alta** — clave para Etapas 3, 4 |
| **Vercel MCP** | Deployments, build logs, runtime logs del frontend | Media (Etapa 6) |
| **Gmail MCP** | Probar queries de Gmail/labels al diseñar la ingesta push | Media (Etapa 7) |

> **Tip:** en la Etapa 4, pedile a Claude que use el Supabase MCP `get_advisors` — te tira problemas de seguridad y performance de la DB (índices faltantes, RLS mal puesto) automáticamente.

### C. Hooks (vía `/update-config` o editando `.claude/settings.json`)

- **SessionStart hook**: que instale deps (`pip install -r requirements.txt`, `npm ci`) y verifique que `pytest` y `npm run build` corren. Así cada sesión web arranca lista. → usá `/session-start-hook`.
- **PostToolUse hook (lint/format)**: corré `ruff`/`black` (Python) y `eslint`/`prettier` (JS) automáticamente tras cada Edit. El resultado se mantiene siempre formateado.
- **Pre-commit guard**: bloquear commits si `pytest` falla.

### D. Mejorar `CLAUDE.md` (memoria del proyecto)

Tu `CLAUDE.md` ya es excelente. Agregá a medida que avances:
- Sección "Convenciones de testing" (cómo se aíslan mocks — ver Etapa 1).
- Sección "Arquitectura async" cuando llegues a la Etapa 2 (cola, worker, contratos de job).
- Comandos de lint/format/test exactos.

### E. Subagentes para trabajo paralelo

- **`Explore`**: para barridos de "¿dónde se usa X?" sin ensuciar tu contexto.
- **`Plan`**: para diseñar la implementación de una etapa antes de tocar código.
- **`general-purpose`**: tareas multi-paso en paralelo (ej. migrar 3 módulos a la vez en worktrees aislados).

---

## ETAPA 0 — Línea base y red de seguridad

**Por qué primero:** No podés refactorizar a ciegas. Necesitás tests verdes y saber medir.

- [ ] Documentar el estado actual: correr la app local con `/run`, confirmar que sync funciona end-to-end.
- [ ] Inventario de métricas base: tiempo de un `/sync`, # llamadas LLM por sync, latencia p50/p95 de endpoints.
- [ ] Crear branch de trabajo y configurar el SessionStart hook (skill `/session-start-hook`).

**Skills/tools:** `/run`, `/session-start-hook`, `/update-config`
**Definition of Done:** app corre local; sabés cuánto tarda un sync hoy (número concreto para comparar después).

---

## ETAPA 1 — Arreglar CI y la suite de tests 🟢 *(bajo riesgo, alto valor)*

**Problema conocido (CLAUDE.md):** `pytest tests/` falla por contaminación de `sys.modules.setdefault` entre tests. No tenés una suite verde. Sin esto, ningún refactor es confiable.

- [ ] Mover los stubs/mocks de `sys.modules` a fixtures de `tests/conftest.py` con teardown limpio (o `monkeypatch`).
- [ ] Conseguir que `pytest tests/` (sin filtro) pase entero.
- [ ] Agregar **GitHub Actions**: workflow que corra `pytest` + `npm run build` en cada PR.
- [ ] Agregar linters/formatters: `ruff` + `black` (Python), `eslint` + `prettier` (frontend).
- [ ] Documentar convención de testing en `CLAUDE.md`.

**Cómo vibecodear esto:** `/bugfix` para el problema de aislamiento (es un bug reproducible). Luego pedí a Claude el workflow de Actions. Cerrá con `/code-review`.
**Skills/tools:** `/bugfix`, `/update-config`, GitHub MCP (ver CI status)
**Definition of Done:** `pytest tests/` verde en local Y en CI; PR bloqueado si rompe tests.

---

## ETAPA 2 — Sacar el sync del request HTTP (cola + worker) 🔴 *(el cambio #1)*

**Problema:** `/sync` (`main.py:355`) hace fetch + parse + hasta 200 llamadas LLM + inserts, todo dentro de un request. Bloquea el worker para todos.

**Arquitectura objetivo:**
```
POST /sync → encola job → 202 + job_id   (responde inmediato)
                ↓
        Worker (servicio aparte) consume la cola
                ↓
        Escribe progreso en sync_runs → frontend lee por SSE/polling liviano
```

- [ ] Elegir cola: **`pgmq`** (cola dentro de Supabase/Postgres, cero infra nueva) o `Redis + RQ`. *Recomendado: pgmq* para no sumar infra.
- [ ] Refactor `/sync`: encolar y devolver `202 + job_id`. La lógica de `sincronizar()` se conserva tal cual, solo cambia *quién* la llama.
- [ ] Crear el **worker** como servicio separado en Render (Background Worker).
- [ ] Adaptar `sync_runs` para reflejar estados de job (queued/running/done/failed) — ya casi lo hace.
- [ ] Frontend: cambiar polling agresivo por polling liviano al `job_id` (o SSE).
- [ ] Manejar reintentos e idempotencia (el dedup por hash ya te cubre la idempotencia de inserts).

**Cómo vibecodear esto:** Empezá con el subagent `Plan` para diseñar contratos del job. Luego `/autopilot` para la implementación (es grande y autocontenida). `/verify` al final corriendo un sync real.
**Skills/tools:** `Plan`, `/autopilot`, `/verify`, `/code-review`, Supabase MCP (para pgmq)
**Definition of Done:** `POST /sync` responde en <500ms; el trabajo corre en el worker; dos usuarios sincronizan en paralelo sin bloquearse.

---

## ETAPA 3 — Endurecer datos y multi-tenancy 🟡

**Problemas:** inserts de a uno (`base_datos.py:105`), carga de TODOS los hashes en memoria por sync (`base_datos.py:29`), RLS a auditar.

- [ ] **Batch inserts** con `INSERT ... ON CONFLICT DO NOTHING` (1 round-trip por lote). Elimina el bucle fila-por-fila.
- [ ] Dejar de precargar todos los hashes: dejá que el índice único `(user_id, email_id_hash)` haga el dedup en DB.
- [ ] Auditar RLS con Supabase MCP `get_advisors` (índices faltantes, policies, columnas sin proteger).
- [ ] Agregar índices para listados grandes (por `user_id, fecha`).
- [ ] Paginación cursor-based para listados grandes (hoy offset).

**Cómo vibecodear esto:** Pedile a Claude que corra `get_advisors` del Supabase MCP primero, te da la lista de problemas. Luego `/bugfix`/edición dirigida. Cerrá con `/security-review` (toca multi-tenancy).
**Skills/tools:** Supabase MCP (`get_advisors`, `execute_sql`, `apply_migration`), `/security-review`, `/code-review`
**Definition of Done:** sync inserta en lotes; no carga hashes en memoria; advisors sin findings críticos.

---

## ETAPA 4 — Decisión de arquitectura: E2E encryption vs. analítica 🟡 *(decisión de producto)*

**El tradeoff:** cifrar `monto/comercio/tarjeta` client-side es genial para privacidad, pero impide agregaciones/reportes/IA server-side. Toda analítica vive en el cliente bajando filas.

- [ ] **Decidir:** ¿E2E es requisito duro o "estaría bueno"?
  - Si **duro**: mantenelo, optimizá la analítica cliente (índices por fecha, materializar agregados cifrados, paginación).
  - Si **no**: considerá cifrar solo `tarjeta`, dejar `monto/fecha/categoría` en claro → habilita dashboards SQL, reportes server-side, features IA ricas.
- [ ] Documentar la decisión y su justificación en `CLAUDE.md` (es irreversible-ish, queda registrada).

**Cómo vibecodear esto:** Esta etapa es **conversación, no código** al principio. Usá `/deep-research` si querés comparar enfoques de E2E en fintech. Yo (Claude) te puedo hacer un análisis de impacto de cada opción sobre las features que querés.
**Skills/tools:** `/deep-research`, conversación con Claude
**Definition of Done:** decisión tomada y documentada; si cambia el modelo de cifrado, migración planificada.

---

## ETAPA 5 — Observabilidad (imprescindible con usuarios reales) 🟡

**Problema:** hoy es `print()`. Cuando algo falle de noche para un usuario, no te enterás.

- [ ] Logging estructurado (JSON) en backend, con `user_id`/`job_id` en cada log.
- [ ] **Sentry** (errores + traces) en backend y frontend. (Hay Sentry MCP si lo conectás.)
- [ ] Métricas básicas: duración de sync, # LLM calls, tasa de error, p95 de endpoints.
- [ ] Dashboard de salud (sync success rate, jobs en cola, errores por banco).
- [ ] Alertas: notificación si la cola se atasca o el sync falla en cadena.

**Cómo vibecodear esto:** `/dashboard` descubre tus fuentes de datos y arma la vista. Pedile a Claude integrar Sentry. `/investigate` será tu herramienta para root-cause de incidentes reales después.
**Skills/tools:** `/dashboard`, `/investigate`, Sentry MCP (si lo conectás)
**Definition of Done:** un error en prod te llega a Sentry con contexto; tenés un dashboard con sync success rate.

---

## ETAPA 6 — Infra y deploy: matar el hack de las dos ramas 🟡

**Problema (CLAUDE.md):** `git push origin master:main --force` para deployar frontend. Bomba de tiempo.

- [ ] Unificar a **un solo `main`** con **deploys filtrados por path** (Vercel: solo si cambió `frontend/`; Render: solo si cambió backend).
- [ ] Configurar los path filters en Vercel y Render.
- [ ] Eliminar el flujo `master:main --force` del `CLAUDE.md` y de tu memoria muscular.
- [ ] Considerar salir del free tier de Render (el sleep + 1 worker no escala; con worker aparte de la Etapa 2 necesitás plan pago o Fly.io).
- [ ] Pipeline de CD: PR verde → merge → deploy automático filtrado.

**Cómo vibecodear esto:** Usá el Vercel MCP para inspeccionar la config actual de deploys y los GitHub Actions para el filtrado. `/code-review` del workflow.
**Skills/tools:** Vercel MCP, GitHub MCP, `/update-config`
**Definition of Done:** un solo `main`; nunca más `--force`; deploys disparados por path.

---

## ETAPA 7 — Ingesta event-driven: de poll manual a Gmail Push 🔴 *(el salto grande)*

**Problema:** cada sync es un poll completo iniciado por el usuario. No escala a miles. Por eso quitaron el scheduler.

**Arquitectura objetivo:** `users.watch` (Gmail) → **Google Pub/Sub** → tu webhook procesa *solo el email nuevo* en tiempo real. O(deltas) en vez de O(usuarios × historial).

- [ ] Configurar Google Pub/Sub topic + subscription.
- [ ] Endpoint webhook que recibe la notificación y encola un job (reusa la cola de Etapa 2).
- [ ] Renovar `watch` periódicamente (expira ~7 días) — job programado.
- [ ] Procesar solo el `historyId` nuevo, no escanear todo.
- [ ] Sync manual queda como fallback/backfill.
- [ ] **Salir de OAuth modo Testing → Google verification** (refresh tokens dejan de morir cada 7 días). Empezá el trámite temprano (4-8 semanas).

**Cómo vibecodear esto:** `Plan` primero (es la etapa más compleja). Probá queries de Gmail con el Gmail MCP al diseñar. `/autopilot` para el webhook. `/security-review` obligatorio (toca OAuth y webhooks externos).
**Skills/tools:** `Plan`, `/autopilot`, Gmail MCP, `/security-review`
**Definition of Done:** un email bancario nuevo aparece como transacción sin que el usuario toque "sincronizar"; `watch` se renueva solo.

---

## ETAPA 8 — Features IA y pulido enterprise (opcional/continuo) 🟢

- [ ] Mejorar categorización con la API de Claude (si dejaste `monto` en claro en Etapa 4 → analítica/insights ricos). Usá `/claude-api` (incluye prompt caching).
- [ ] Cachear/abaratar el LLM parser (prompt caching, batch).
- [ ] Onboarding wizard mejorado (pendiente del CLAUDE.md): language selector + first-sync progress.
- [ ] i18n (hoy todo español hardcodeado).
- [ ] Rate limiting por usuario en endpoints.
- [ ] Rotación de `GMAIL_TOKEN_ENCRYPTION_KEY` + backups del secret.

**Skills/tools:** `/claude-api`, `/docs`, `/code-review`
**Definition of Done:** según feature.

---

## Resumen del orden y riesgo

| Etapa | Tema | Riesgo | Impacto en escalabilidad |
|---|---|---|---|
| 0 | Línea base | 🟢 | (prerequisito) |
| 1 | CI + tests verdes | 🟢 | (prerequisito) |
| **2** | **Async sync (cola+worker)** | 🔴 | ⭐⭐⭐⭐⭐ |
| 3 | Datos + multi-tenancy | 🟡 | ⭐⭐⭐ |
| 4 | Decisión E2E vs analítica | 🟡 | ⭐⭐ (features) |
| 5 | Observabilidad | 🟡 | ⭐⭐⭐ (operación) |
| 6 | Deploy sin `--force` | 🟡 | ⭐⭐ |
| **7** | **Gmail Push (event-driven)** | 🔴 | ⭐⭐⭐⭐⭐ |
| 8 | IA + pulido | 🟢 | ⭐⭐ |

**Las dos etapas que de verdad te llevan a "escalable": la 2 y la 7.** El resto es lo que hace que escalar no te explote en la cara (CI, observabilidad, deploy limpio).
