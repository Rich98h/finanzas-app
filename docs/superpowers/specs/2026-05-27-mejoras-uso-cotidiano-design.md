# Spec — Mejoras de uso cotidiano: rendimiento + reglas de categorización + edición completa

**Fecha:** 2026-05-27
**Ramas objetivo:** `master` (backend → Render) y `master:main --force` (frontend → Vercel)
**Alcance:** Frontend React/PWA + backend Python (solo para reglas) + una migración de schema.

## Objetivo

Mejorar la respuesta de la app en el uso cotidiano sin cambiar la funcionalidad observable, y
agregar dos capacidades pedidas: reglas de categorización propias del usuario y edición completa
de transacciones. Tres áreas en un solo spec, cada una independientemente shippable.

## Contexto verificado

- **Fetching:** `fetchTransacciones` (en `lib/supabase.js`) hace `.limit(10000)`, descifra todas las
  filas cifradas, y filtra por mes **en el cliente**. La razón de no filtrar en servidor: `fecha` se
  guarda como **texto** (`DD/MM/YYYY` o `"Abr 11, 2026, 20:29"`), no como fecha SQL.
- **Triple fetch:** tres vistas bajan y descifran la historia completa por separado:
  - `useDashboard`: keys `['transacciones', mesActual, isUnlocked()]` y `['transacciones', mesAnterior, isUnlocked()]` (dos fetches).
  - `useCategorias`: key `['transacciones', mes]` — **sin `isUnlocked()` y llama `fetchTransaccionesMes(mes)` SIN masterKey** → no descifra → `t.monto` queda `undefined` → totales 0 → `.filter(c => c.total > 0)` los esconde. **Bug: la página de Categorías no muestra nada con datos cifrados.**
  - `useTransacciones`: key `['transacciones-lista', filtros, isUnlocked()]` (otro fetch) + `['bancos']` (un fetch extra solo para bancos distintos).
- **Cálculos sin memoizar:** `useDashboard` llama `calcTotales`, `calcTopComercios`, `calcCategoriasDonut`, `calcGastosSemanas` en el cuerpo del hook → recomputan en cada render.
- **Encriptación lazy:** el backend (`base_datos.py guardar_transaccion`) inserta `monto`/`comercio`/`tarjeta` en **texto plano**; el frontend los cifra después con `encryptPendingRows` (filas con `monto_cipher IS NULL`), poniendo plaintext en null. `fetchTransacciones` descifra solo las filas `fullyEncrypted` (los tres ciphers presentes); las demás usan plaintext.
- **Edición rota:** `useTransacciones.actualizarTransaccion` manda `{comercio, categoria, excluido}` por `updateTransaccion`, que escribe la **columna plaintext `comercio`**. Pero `fetchTransacciones` lee `comercio_cipher` en filas cifradas → **editar el comercio no se ve y filtra plaintext**. La edición necesita re-cifrar.
- **Backend categoriza al insertar:** orden actual = `categoria_llm` si es válida, sino `categorizar(comercio, tipo)`. `CATEGORIAS_VALIDAS` definido en backend.
- **Moldes existentes:** `bank_senders.py` (lista per-usuario en backend), `BankSenders.jsx` (UI CRUD per-usuario), `NuevaTransaccionModal.jsx` (form con monto/moneda/comercio/fecha/categoría/tipo).
- **Sin runner de tests JS** en el frontend (sin vitest). Backend tiene pytest.

## Decisiones de diseño (acordadas)

| Tema | Decisión |
|---|---|
| Nivel de rendimiento | **Frontend-only** (caché unificada + memo). Sin columna de fecha ni filtrado en servidor (YAGNI; palanca futura). |
| Categorización | **Reglas propias del usuario**, aplicadas en **ambos** lados: backend automático en cada sync + frontend (alta manual + botón re-aplicar). |
| Edición | **Completa**: monto, comercio, fecha, tipo, moneda, categoría, excluido. Re-cifra monto y comercio. |

---

## Área 1 — Rendimiento (frontend-only)

### Arquitectura: una sola fuente de verdad

Reemplazar los tres fetches independientes por **una query cacheada y descifrada** de la que todas
las vistas derivan client-side con `useMemo`.

### Componentes

**`lib/supabase.js` — nueva `fetchAllTransacciones(masterKey)`**
- Igual que `fetchTransacciones` pero **sin filtros**: `.select(<mismos campos>)`, `.order('creado_en', desc)`, `.limit(10000)`.
- Descifra las filas `fullyEncrypted` con `decryptTransaction`; las demás se devuelven tal cual.
- Devuelve el array completo (ordenado por `creado_en` desc).
- Se mantiene `fetchTransacciones` solo si algún consumidor lo sigue usando; si no, se elimina.

**`hooks/useAllTransacciones.js` — nuevo hook**
```js
useQuery({
  queryKey: ['transacciones', isUnlocked()],
  queryFn: () => fetchAllTransacciones(getMasterKey()),
  staleTime: 1000 * 60 * 2,
})
```
Devuelve `{ transacciones, isLoading, refetch }`.

**`hooks/useDashboard.js` — refactor**
- Consume `useAllTransacciones()`.
- Deriva `txActual` y `txAnterior` filtrando por mes (con `parseFecha`) dentro de `useMemo`.
- Cada cálculo (`calcTotales`, `calcTopComercios`, `calcCategoriasDonut`, `calcGastosSemanas`, diferencias) envuelto en `useMemo` con deps correctas (`[txActual, tipoCambio]`, etc.).
- `tipoCambio` query se mantiene igual.

**`hooks/useCategorias.js` — refactor**
- Consume `useAllTransacciones()` (data **descifrada** → arregla el bug).
- Filtra al mes actual con `useMemo`; `resumen` y `getTransaccionesByCategoria` derivan de ahí.
- `recategorizarLote` (bulk) se mantiene con `updateTransaccionesBatch`.

**`hooks/useTransacciones.js` — refactor**
- Consume `useAllTransacciones()`; la lista filtrada (mes/banco/moneda/tipo/categoría/búsqueda) se deriva con `useMemo` sobre la caché, replicando la lógica de filtrado que hoy vive en `fetchTransacciones`.
- `bancos` se deriva de la caché con `useMemo` (`[...new Set(transacciones.map(t => t.banco))]`); se elimina la query `['bancos']` y `fetchBancos`.
- Las mutaciones (crear/eliminar/actualizar) invalidan **solo** `['transacciones']`.

### Invalidación y caché
- Un solo prefijo de key: `['transacciones', ...]`. Todas las mutaciones hacen `qc.invalidateQueries({ queryKey: ['transacciones'] })`.
- Se eliminan las keys `['transacciones-lista']` y `['bancos']` y las invalidaciones duplicadas.
- **Actualizar memoria** `project_two_transacciones_query_keys`: ya no hay dos keys; ahora hay uno.

### Criterios de aceptación (Área 1)
- [ ] Dashboard, Categorías y Lista funcionan exactamente igual que antes (mismos números, mismos filtros).
- [ ] La página de Categorías muestra totales/transacciones con datos cifrados (bug resuelto).
- [ ] Solo se dispara **una** query de transacciones por ventana de caché (verificable en React Query devtools / Network).
- [ ] Cambiar de mes en la Lista no dispara fetch nuevo (deriva de caché).

---

## Área 2 — Reglas de categorización propias

### Schema (migración versionada)

`supabase/migrations/0007_user_categorization_rules.sql` (siguiente número libre; las existentes llegan a `0006`):
```sql
create table user_categorization_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  pattern text not null,
  categoria text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index uniq_user_rule_pattern
  on user_categorization_rules (user_id, lower(pattern));
create index idx_user_rules_user on user_categorization_rules(user_id);

alter table user_categorization_rules enable row level security;
create policy "select own rules" on user_categorization_rules for select using (auth.uid() = user_id);
create policy "insert own rules" on user_categorization_rules for insert with check (auth.uid() = user_id);
create policy "update own rules" on user_categorization_rules for update using (auth.uid() = user_id);
create policy "delete own rules" on user_categorization_rules for delete using (auth.uid() = user_id);
```
Aplicar vía Supabase MCP `apply_migration` **y** commitear el `.sql`.

### Semántica de matching
- Una regla matchea si `pattern.lower()` es substring de `comercio.lower()` (igual que las `REGLAS` built-in usan `upper.includes`).
- `categoria` debe pertenecer a las categorías válidas (frontend `CATEGORIAS`, backend `CATEGORIAS_VALIDAS`).
- **Prioridad:** regla del usuario (primera que matchee, orden `created_at` asc) > categoría del LLM (si válida) > `categorizar()` built-in.

### Backend
- **`categorization_rules.py`** (molde de `bank_senders.py`): `obtener_reglas_usuario(user_id) -> list[dict]` devolviendo `[{pattern, categoria}]` de reglas `active=True`.
- **`base_datos.py guardar_transaccion`**: nuevo param opcional `reglas_usuario=None`. Lógica de categoría:
  1. Si alguna regla de `reglas_usuario` matchea el comercio y su `categoria ∈ CATEGORIAS_VALIDAS` → usarla.
  2. Sino, `categoria_llm` si válida.
  3. Sino, `categorizar(comercio, tipo)`.
  Si `reglas_usuario is None`, hacer fallback lazy a `obtener_reglas_usuario(user_id)` (para llamadas directas/tests).
- **`sincronizar.py`**: bajar `obtener_reglas_usuario(user_id)` **una vez por sync** y pasarlo a cada `guardar_transaccion(..., reglas_usuario=reglas)`.

### Frontend
- **`lib/categorizationRules.js`**: `fetchReglas()` (activas del user), `agregarRegla(pattern, categoria)`, `eliminarRegla(id)`, `toggleRegla(id, active)`. Todas con `.eq('user_id', user.id)` donde aplique; RLS protege.
- **`hooks/useCategorizationRules.js`**: query `['categorization-rules']` + mutaciones (add/delete/toggle) que invalidan esa key. (No invalida `['transacciones']` salvo el re-aplicar.)
- **`lib/supabase.js` — `categorizarConReglas(comercio, reglasUsuario)`**: motor combinado, chequea reglas del usuario primero (substring case-insensitive, primera que matchee), sino cae a `categorizarAutomatico(comercio)`. `categorizarAutomatico` se mantiene como fallback puro.
- **Alta manual:** `NuevaTransaccionModal` consume `useCategorizationRules` y usa `categorizarConReglas` en su auto-sugerencia.
- **Gestión (UI):** botón "Reglas" en el header de la página Categorías → componente `ReglasCategorias` (hoja/pantalla estilo `BankSenders.jsx`):
  - Lista de reglas: `pattern → categoría` (chip de color) + botón borrar.
  - Form de alta: input `pattern` + picker de categoría (reusa el patrón de `CategoriaPicker`) + botón Agregar.
  - Manejo de duplicados (UNIQUE): toast "Ya existe una regla con ese texto".
- **"Re-aplicar reglas" (botón en la gestión de reglas):**
  - Toma las transacciones cargadas (`useAllTransacciones`, comercio descifrado), recomputa la categoría con `categorizarConReglas(comercio, reglas)`.
  - Agrupa por categoría resultante los ids cuya categoría **cambió**, y llama `updateTransaccionesBatch(ids, categoria)` por grupo.
  - Invalida `['transacciones']`. Toast: "N transacciones recategorizadas" (o "Nada que cambiar").

### Criterios de aceptación (Área 2)
- [ ] Migración aplicada en Supabase y `.sql` commiteado; RLS verificable.
- [ ] Una regla nueva del usuario hace que una transacción **sincronizada nueva** que matchee salga con esa categoría (backend).
- [ ] El alta manual sugiere la categoría según reglas del usuario.
- [ ] "Re-aplicar reglas" recategoriza las existentes que matcheen y muestra el conteo.
- [ ] Borrar una regla la quita de la lista y deja de aplicarse.

---

## Área 3 — Edición completa de transacciones

### Backend / persistencia
**`lib/supabase.js` — `actualizarTransaccionCompleta(id, campos, masterKey)`**
- `campos = { monto, moneda, comercio, categoria, fecha, tipo, excluido }`.
- Validación: `masterKey` presente; `Number.isFinite(monto) && 0 < monto < 1e9`; `comercio` no vacío.
- Obtiene `user_id` vía `supabase.auth.getUser()`.
- Cifra **monto y comercio** con `encryptField` (individual, no `encryptTransaction`, para no tocar `tarjeta`):
  ```js
  const m = await encryptField(masterKey, monto)
  const c = await encryptField(masterKey, comercio)
  const payload = {
    monto_cipher: m.cipher, monto_nonce: m.nonce,
    comercio_cipher: c.cipher, comercio_nonce: c.nonce,
    monto: null, comercio: null,
    moneda, fecha, tipo, categoria, excluido,
  }
  ```
- `await supabase.from('transacciones').update(payload).eq('id', id).eq('user_id', user.id)`; propaga error.
- Nota: si la fila estaba en plaintext (no cifrada aún), esto la cifra — consistente con el modelo lazy.

**`hooks/useTransacciones.js`**: mutación `actualizarTransaccionCompleta` (invalida `['transacciones']`, toast "Transacción actualizada"). Expone `editarTransaccion(id, campos)` e `isEditing`.

### UI: `TransaccionModal` como editor completo
- Campos editables: **monto + toggle moneda CRC/USD**, **comercio**, **fecha** (`<input type="date">`; al abrir, convertir la `fecha` guardada → `YYYY-MM-DD` vía `parseFecha`; al guardar → `DD/MM/YYYY`), **tipo** (segmented Compra/SINPE/Depósito, preservando el valor real), **categoría** (chips, ya existe), **excluido** (toggle, ya existe).
- "Guardar cambios" llama `editarTransaccion(tx.id, campos)` con re-cifrado.
- El botón Eliminar + confirmación inline (ya existentes) se mantienen.
- **Decisión de estructura:** si el modal supera ~280 líneas o duplica mucho con `NuevaTransaccionModal`, extraer los campos compartidos (monto+moneda, comercio, fecha, tipo, categoría) a un componente `TransaccionForm` reusado por ambos modales. Decisión final al planificar; default: extraer si la duplicación es clara.
- Si `fecha` no parsea (`parseFecha` devuelve null), el date input arranca vacío y se exige elegir fecha antes de guardar.

### Criterios de aceptación (Área 3)
- [ ] Editar el **comercio** de una transacción cifrada se refleja tras refrescar (bug resuelto, sin plaintext en DB).
- [ ] Editar **monto** re-cifra: en DB queda `monto=null` y `monto_cipher` nuevo.
- [ ] Editar **fecha** mueve la transacción al mes correcto en Lista/Dashboard.
- [ ] Editar **tipo/moneda** se refleja en los cálculos (ingreso vs gasto, CRC vs USD).
- [ ] Una transacción `SINPE` sincronizada conserva su tipo si no se cambia.

---

## Pruebas

- **Backend (pytest):** test de la lógica de prioridad de categoría en `guardar_transaccion`:
  - Regla del usuario gana sobre LLM y sobre built-in.
  - Sin reglas, comportamiento idéntico al actual.
  - `obtener_reglas_usuario` filtra por `active=True`.
- **Frontend:** sin runner → verificación manual (pasos por área) + `cd frontend && npm run build` sin errores.

## Orden sugerido de implementación

1. **Área 1** (rendimiento + fix Categorías) — base que las otras consumen; bajo riesgo, alto impacto.
2. **Área 3** (edición completa) — depende de la caché unificada para refrescar bien.
3. **Área 2** (reglas) — schema + backend + UI; la más grande; el re-aplicar usa la caché del Área 1.

## Fuera de alcance

- Columna de fecha real / filtrado server-side (palanca de rendimiento futura).
- Reglas con regex o prioridades configurables (solo substring + orden por `created_at`).
- Tests automatizados de frontend (no hay runner).
- Optimistic updates en las mutaciones (se usa invalidación simple).
