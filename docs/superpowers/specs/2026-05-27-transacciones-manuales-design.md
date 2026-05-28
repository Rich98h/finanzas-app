# Spec — Transacciones manuales (agregar + borrar)

**Fecha:** 2026-05-27
**Rama objetivo:** `master` (frontend vive en repo; deploy a Vercel vía `git push origin master:main --force`)
**Alcance:** Frontend React/PWA únicamente. Sin cambios de backend ni de esquema.

## Objetivo

Permitir que el usuario cree transacciones manualmente (efectivo, transferencias que no llegan
por correo, etc.) y que pueda borrar cualquier transacción si se equivocó. Hoy toda transacción
entra exclusivamente por el sync de Gmail.

## Contexto verificado

- `transacciones` se inserta hoy **solo desde el backend** con `service_role`. El frontend
  únicamente hace `SELECT` y `UPDATE`.
- **RLS en producción ya soporta el camino cliente:** verificado vía `pg_policies` que existen
  las cuatro políticas con `auth.uid() = user_id`:
  - `insert own transactions` → `WITH CHECK (auth.uid() = user_id)`
  - `delete own transactions` → `USING (auth.uid() = user_id)`
  - (más `select` / `update`)
  - **Implicación:** el `INSERT` debe setear `user_id` = id del usuario autenticado o RLS lo rechaza.
    No se requiere migración.
- Campos sensibles (`monto`, `comercio`, `tarjeta`) se cifran client-side con AES-GCM usando la
  master key en memoria (`encryptTransaction` en `crypto/encrypted-fields.js`). El resto de los
  campos van en claro.
- `categorizarAutomatico(comercio)` (en `lib/supabase.js`) sugiere categoría por keywords.
- `fecha` se almacena como **texto formateado**, no como fecha SQL. `parseFecha` soporta
  `DD/MM/YYYY` y `"Abr 11, 2026, ..."`. El agrupado de la lista usa `tx.fecha.slice(0, 10)`.
- No hay runner de tests JS en el frontend (sin vitest). Verificación = manual.

## Decisiones de diseño

| Tema | Decisión |
|---|---|
| Punto de entrada | FAB `+` flotante (azul, abajo-derecha) en la página **Movimientos** |
| Campos del alta | Monto + toggle CRC/USD, Comercio, Categoría (autosugerida), Fecha (default hoy), toggle Gasto/Ingreso |
| Edición/borrado | Agregar + **borrar** (cualquier tx). La edición existente (comercio/categoría/excluido) no cambia. |
| `excluido` en el alta | Fuera del alta (default `false`); se togglea después en el modal de edición existente |
| Formato de `fecha` | `DD/MM/YYYY` (consistente con BCR y con `parseFecha` + agrupado) |
| Mapeo de `tipo` | Gasto → `COMPRA`, Ingreso → `DEPOSITO` (mantiene el render verde de ingresos) |
| Campos automáticos | `banco='Manual'`, `tarjeta=''`, `estado='APROBADA'`, `excluido=false`, `email_id`=NULL, `email_id_hash`=NULL |
| UI | Reusar patrones existentes: bottom-sheet estilo `TransaccionModal`, `btn-primary`, `chip`, `ios-input`, `bg-ios-gray6 dark:bg-surface-card-dark2`. (No existe `HapticButton` — usar `<button>` como el resto del código.) |

## Arquitectura

Todo el flujo es cliente → Supabase (anon key + RLS). No se toca el backend.

### Alta

```
FAB (Movimientos)
  └─> NuevaTransaccionModal (bottom-sheet)
        └─> al guardar: useTransacciones.crearTransaccion(campos)
              └─> crearTransaccion(campos, masterKey)  [lib/supabase.js]
                    1. valida (monto, comercio, unlocked)
                    2. encryptTransaction(masterKey, {monto, comercio, tarjeta:''})
                    3. arma fila + user_id (auth.getUser())
                    4. supabase.from('transacciones').insert(fila)
              └─> invalida ['transacciones'] y ['transacciones-lista'] + toast
```

### Borrado

```
TransaccionModal (botón rojo "Eliminar" → confirm inline)
  └─> useTransacciones.eliminarTransaccion(id)
        └─> deleteTransaccion(id)  [lib/supabase.js]
              └─> supabase.from('transacciones').delete().eq('id', id)   (RLS protege)
        └─> invalida ['transacciones'] y ['transacciones-lista'] + toast + cierra
```

## Componentes / archivos

### 1. `frontend/src/lib/supabase.js` — nuevas funciones

**`crearTransaccion(campos, masterKey)`**
- Entrada: `{ monto, moneda, comercio, categoria, fecha, tipo }` donde `tipo ∈ {'COMPRA','DEPOSITO'}`,
  `moneda ∈ {'CRC','USD'}`, `fecha` en `DD/MM/YYYY`.
- Validación: lanza `Error` si `!masterKey`, si `!(Number.isFinite(monto) && monto > 0 && monto < 1e9)`,
  o si `comercio` vacío.
- Obtiene `user_id` vía `supabase.auth.getUser()`; lanza si no hay sesión.
- Cifra con `encryptTransaction(masterKey, { monto, comercio, tarjeta: '' })`.
- Arma e inserta la fila:
  ```js
  {
    banco: 'Manual', moneda, fecha, tipo,
    estado: 'APROBADA', categoria, excluido: false,
    email_id: null, email_id_hash: null,
    user_id,
    ...encrypted,            // monto_cipher/nonce, comercio_cipher/nonce, tarjeta_cipher/nonce
    monto: null, comercio: null, tarjeta: null,   // plaintext nunca se persiste
  }
  ```
- `await supabase.from('transacciones').insert(fila).select().single()`; propaga error.

**`deleteTransaccion(id)`**
- `await supabase.from('transacciones').delete().eq('id', id)`; propaga error. RLS limita a filas propias.

### 2. `frontend/src/components/NuevaTransaccionModal.jsx` — nuevo

Bottom-sheet con el mismo armazón visual que `TransaccionModal` (backdrop blur, handle bar,
swipe-down para cerrar, `animate-slide-up`). Estado local del formulario:
- `monto` (string del input; se parsea a número al guardar)
- `moneda` (`'CRC'` default; toggle CRC/USD reusando estilo `chip`/segmented)
- `comercio` (`ios-input`)
- `categoria` (chips como en TransaccionModal; default = `categorizarAutomatico(comercio)`,
  recalculada mientras el usuario no la haya tocado manualmente)
- `fecha` (`<input type="date">`, default hoy; se convierte `YYYY-MM-DD` → `DD/MM/YYYY` al guardar)
- `tipo` (toggle Gasto/Ingreso → `'COMPRA'`/`'DEPOSITO'`)

Botón **Guardar** (`btn-primary`, deshabilitado mientras `isSaving` o si faltan campos requeridos).
Props: `onClose`, `onSave(campos)`, `isSaving`.

### 3. `frontend/src/hooks/useTransacciones.js` — mutaciones

- `crearMutation`: `mutationFn: crearTransaccion(campos, getMasterKey())`;
  `onSuccess`: invalida `['transacciones']` **y** `['transacciones-lista']`, toast "Transacción agregada";
  `onError`: toast de error (mensaje según validación si aplica).
- `eliminarMutation`: `mutationFn: deleteTransaccion(id)`; mismas invalidaciones; toast "Transacción eliminada".
- Exponer `crearTransaccion`, `eliminarTransaccion`, `isCreating`, `isDeleting`.

### 4. `frontend/src/pages/Transacciones.jsx`

- Estado `showNueva`.
- FAB: `<button>` fijo (`fixed bottom-24 right-4 z-40`, círculo azul `bg-ios-blue`, ícono `Plus`
  de lucide, sombra), por encima de la BottomNav, dentro del `max-w-md` centrado.
- Render condicional de `<NuevaTransaccionModal>` cuando `showNueva`.
- Pasar `onDelete={eliminarTransaccion}` e `isDeleting` al `TransaccionModal`.
- Guard de bloqueo: si `!isUnlocked()`, el FAB puede mostrar toast "Desbloqueá la app para agregar"
  en vez de abrir (o el modal valida al guardar). Preferencia: validar en `crearTransaccion` y
  mostrar el toast de error.

### 5. `frontend/src/components/TransaccionModal.jsx`

- Nuevas props `onDelete(id)`, `isDeleting`.
- Botón **Eliminar** (rojo, texto/borde estilo `text-ios-red`) bajo "Guardar cambios".
- Confirmación inline: primer tap cambia a estado `confirmando` mostrando
  "¿Eliminar? [Cancelar] [Eliminar]"; el segundo tap en Eliminar llama `onDelete(tx.id)` y cierra.

## Casos borde

- **App bloqueada:** `crearTransaccion` lanza si `!masterKey` → toast "Desbloqueá la app para agregar".
- **Monto inválido / fuera de rango:** validación `0 < monto < 1e9` (consistente con la validación
  M-4 del backend); botón Guardar deshabilitado si el monto no parsea.
- **Fecha en otro mes:** si la fecha de la tx nueva cae fuera del mes filtrado, no aparece hasta
  cambiar el selector de mes. Aceptado. (Opcional menor: tras crear, setear el filtro `mes` al mes
  de la tx — decidir al planificar; no bloqueante.)
- **Filtro de banco:** `'Manual'` aparecerá en el filtro de banco una vez exista al menos una tx
  manual (`fetchBancos` deriva los distintos). Deseable.
- **Borrado de tx denegada / sincronizada:** permitido; el borrado funciona para cualquier tx propia.

## Verificación (manual)

1. Desbloquear la app, ir a Movimientos, tocar el FAB `+`.
2. Crear un **gasto en CRC**: monto, comercio, categoría autosugerida, fecha hoy → Guardar.
   Aparece en la lista del mes actual, resta de los totales, `banco = Manual`.
3. Crear un **ingreso en USD**: toggle Ingreso + USD → aparece en verde con `+`.
4. Abrir una tx (manual o sincronizada), tocar **Eliminar**, confirmar → desaparece de la lista
   y de los totales.
5. Con la app bloqueada (o tras `lock`), intentar agregar → toast "Desbloqueá la app".
6. Verificar que en la DB la fila manual tiene `monto`/`comercio`/`tarjeta` en NULL y los
   `*_cipher` poblados (plaintext nunca persiste).

## Fuera de alcance

- Editar monto/fecha/tipo/moneda de transacciones existentes (solo se agrega borrado; la edición
  sigue limitada a comercio/categoría/excluido).
- FAB global en la BottomNav o en el Dashboard.
- Tests automatizados (no hay runner JS en el frontend).
- Cambios de backend o de esquema.
