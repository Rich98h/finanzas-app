# Transacciones manuales Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers-extended-cc:subagent-driven-development (recommended) or superpowers-extended-cc:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Permitir agregar transacciones manualmente desde Movimientos y borrar cualquier transacción desde el modal de edición.

**Architecture:** Todo frontend — insert/delete directo a Supabase vía anon key + RLS (verificado en producción). Los campos sensibles se cifran client-side con `encryptTransaction` igual que el sync. Sin cambios de backend ni de esquema.

**Tech Stack:** React 18, TanStack Query v5, Supabase JS v2, Tailwind CSS, lucide-react.

---

## File Map

| Archivo | Cambio |
|---|---|
| `frontend/src/lib/supabase.js` | + `crearTransaccion()` + `deleteTransaccion()` |
| `frontend/src/components/NuevaTransaccionModal.jsx` | **nuevo** — bottom-sheet de alta |
| `frontend/src/hooks/useTransacciones.js` | + mutaciones crear/eliminar, exponer helpers |
| `frontend/src/pages/Transacciones.jsx` | + FAB + NuevaTransaccionModal + onDelete |
| `frontend/src/components/TransaccionModal.jsx` | + botón Eliminar con confirm inline |

---

## Task 1: Funciones de persistencia en supabase.js

**Goal:** Agregar `crearTransaccion(campos, masterKey)` y `deleteTransaccion(id)` a `lib/supabase.js`.

**Files:**
- Modify: `frontend/src/lib/supabase.js`

**Acceptance Criteria:**
- [ ] `crearTransaccion` lanza `Error` si `!masterKey`, monto inválido (`≤0` o `≥1e9` o no finito), o `comercio` vacío
- [ ] `crearTransaccion` inserta con `monto`/`comercio`/`tarjeta` en NULL y los `*_cipher`/`*_nonce` poblados
- [ ] `crearTransaccion` setea `banco='Manual'`, `estado='APROBADA'`, `excluido=false`, `email_id=null`, `email_id_hash=null`
- [ ] `deleteTransaccion` llama `.delete().eq('id', id)` y propaga el error de Supabase si ocurre

**Verify:** Revisión de código + verificación manual en Task 4.

**Steps:**

- [ ] **Step 1: Agregar `crearTransaccion` al final de `frontend/src/lib/supabase.js`**

Añadir inmediatamente después de `encryptPendingRows`:

```js
export async function crearTransaccion(campos, masterKey) {
  const { monto, moneda, comercio, categoria, fecha, tipo } = campos
  if (!masterKey) throw new Error('App bloqueada — desbloqueá para agregar transacciones')
  if (!Number.isFinite(monto) || monto <= 0 || monto >= 1e9)
    throw new Error('Monto inválido')
  if (!comercio?.trim()) throw new Error('El comercio es requerido')

  const { data: { user }, error: authErr } = await supabase.auth.getUser()
  if (authErr || !user) throw new Error('Sesión no encontrada')

  const encrypted = await encryptTransaction(masterKey, { monto, comercio, tarjeta: '' })

  const fila = {
    banco: 'Manual',
    moneda,
    fecha,
    tipo,
    estado: 'APROBADA',
    categoria,
    excluido: false,
    email_id: null,
    email_id_hash: null,
    user_id: user.id,
    ...encrypted,
    monto: null,
    comercio: null,
    tarjeta: null,
  }

  const { data, error } = await supabase
    .from('transacciones')
    .insert(fila)
    .select()
    .single()
  if (error) throw error
  return data
}

export async function deleteTransaccion(id) {
  const { error } = await supabase.from('transacciones').delete().eq('id', id)
  if (error) throw error
}
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/lib/supabase.js
git commit -m "feat(supabase): crearTransaccion y deleteTransaccion con cifrado client-side"
```

---

## Task 2: Componente NuevaTransaccionModal

**Goal:** Crear el bottom-sheet de alta de transacciones (`NuevaTransaccionModal.jsx`) con formulario completo y auto-categorización.

**Files:**
- Create: `frontend/src/components/NuevaTransaccionModal.jsx`

**Acceptance Criteria:**
- [ ] Mismo armazón visual que `TransaccionModal` (backdrop blur, handle bar, swipe-down cierra)
- [ ] Toggle Gasto (azul) / Ingreso (verde) mapea a `tipo: 'COMPRA'/'DEPOSITO'`
- [ ] Toggle CRC / USD para `moneda`
- [ ] La categoría se autosugieres desde `categorizarAutomatico(comercio)` mientras el usuario no la haya tocado manualmente
- [ ] Fecha default hoy; se convierte de `YYYY-MM-DD` (input type="date") a `DD/MM/YYYY` al guardar
- [ ] Botón Guardar deshabilitado si monto ≤ 0, no finito, ≥ 1e9, o comercio vacío
- [ ] Props: `onClose`, `onSave(campos)`, `isSaving`

**Verify:** Revisión visual en Task 4.

**Steps:**

- [ ] **Step 1: Crear `frontend/src/components/NuevaTransaccionModal.jsx`**

```jsx
import { useState, useEffect, useRef } from 'react'
import { X, Tag } from 'lucide-react'
import { CATEGORIAS, CATEGORIA_COLORES, categorizarAutomatico } from '../lib/supabase'

function todayYMD() {
  const d = new Date()
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}

function toStorageFecha(ymd) {
  const [y, m, d] = ymd.split('-')
  return `${d}/${m}/${y}`
}

export default function NuevaTransaccionModal({ onClose, onSave, isSaving }) {
  const [monto, setMonto] = useState('')
  const [moneda, setMoneda] = useState('CRC')
  const [comercio, setComercio] = useState('')
  const [categoria, setCategoria] = useState('Otros')
  const [categoriaManual, setCategoriaManual] = useState(false)
  const [fecha, setFecha] = useState(todayYMD())
  const [esGasto, setEsGasto] = useState(true)
  const sheetRef = useRef(null)
  const startY = useRef(null)

  useEffect(() => {
    if (!categoriaManual && comercio) {
      setCategoria(categorizarAutomatico(comercio))
    }
  }, [comercio, categoriaManual])

  const handleTouchStart = (e) => { startY.current = e.touches[0].clientY }
  const handleTouchEnd = (e) => {
    if (startY.current === null) return
    const delta = e.changedTouches[0].clientY - startY.current
    if (delta > 80) onClose()
    startY.current = null
  }

  const montoNum = parseFloat(monto)
  const canSave = (
    !isSaving &&
    Number.isFinite(montoNum) && montoNum > 0 && montoNum < 1e9 &&
    comercio.trim().length > 0
  )

  function handleSave() {
    if (!canSave) return
    onSave({
      monto: montoNum,
      moneda,
      comercio: comercio.trim(),
      categoria,
      fecha: toStorageFecha(fecha),
      tipo: esGasto ? 'COMPRA' : 'DEPOSITO',
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div
        className="absolute inset-0 bg-black/50 animate-fade-in"
        style={{ backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' }}
        onClick={onClose}
      />
      <div
        ref={sheetRef}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative w-full max-w-md bg-white dark:bg-surface-card-dark
                   rounded-t-[20px] shadow-sheet animate-slide-up
                   max-h-[92vh] overflow-y-auto"
      >
        {/* Handle bar */}
        <div className="flex justify-center pt-3 pb-2 cursor-grab">
          <div className="w-[36px] h-[5px] bg-ios-gray4 dark:bg-surface-card-dark2 rounded-full" />
        </div>

        <div className="px-5 pb-8 pt-1">
          {/* Header */}
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-title3 font-bold text-black dark:text-white">Nueva transacción</h2>
            <button
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center rounded-full
                         bg-ios-gray6 dark:bg-surface-card-dark2
                         text-ios-gray active:opacity-60 transition-opacity"
              aria-label="Cerrar"
            >
              <X size={16} />
            </button>
          </div>

          {/* Tipo — toggle Gasto/Ingreso */}
          <div className="flex gap-2 mb-5">
            {[
              { label: 'Gasto',   value: true  },
              { label: 'Ingreso', value: false },
            ].map(({ label, value }) => (
              <button
                key={label}
                onClick={() => setEsGasto(value)}
                className={`flex-1 py-2 rounded-ios text-subhead font-semibold transition-colors ${
                  esGasto === value
                    ? value
                      ? 'bg-ios-blue text-white'
                      : 'bg-ios-green text-white'
                    : 'bg-ios-gray6 dark:bg-surface-card-dark2 text-ios-gray'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Monto + moneda */}
          <div className="bg-ios-gray6 dark:bg-surface-card-dark2 rounded-card p-4 mb-5">
            <div className="flex items-center gap-3">
              <input
                type="number"
                inputMode="decimal"
                value={monto}
                onChange={e => setMonto(e.target.value)}
                placeholder="0.00"
                className="flex-1 bg-transparent text-title1 font-bold text-black dark:text-white
                           border-0 focus:outline-none placeholder-ios-gray3"
              />
              <div className="flex gap-1">
                {['CRC', 'USD'].map(m => (
                  <button
                    key={m}
                    onClick={() => setMoneda(m)}
                    className={`chip text-xs font-semibold ${
                      moneda === m
                        ? 'bg-ios-blue text-white'
                        : 'bg-white dark:bg-surface-card-dark text-ios-gray'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Comercio */}
          <div className="mb-5">
            <label className="text-footnote font-semibold text-ios-gray mb-2 uppercase tracking-wide block">
              Comercio / Descripción
            </label>
            <input
              type="text"
              value={comercio}
              onChange={e => setComercio(e.target.value)}
              className="ios-input"
              placeholder="Ej: Pago de renta, Supermercado..."
            />
          </div>

          {/* Fecha */}
          <div className="mb-5">
            <label className="text-footnote font-semibold text-ios-gray mb-2 uppercase tracking-wide block">
              Fecha
            </label>
            <input
              type="date"
              value={fecha}
              onChange={e => setFecha(e.target.value)}
              className="ios-input"
            />
          </div>

          {/* Categoría */}
          <div className="mb-6">
            <label className="flex items-center gap-1.5 text-footnote font-semibold text-ios-gray mb-3 uppercase tracking-wide">
              <Tag size={12} /> Categoría
            </label>
            <div className="flex flex-wrap gap-2">
              {CATEGORIAS.map(cat => {
                const isActive = categoria === cat
                const c = CATEGORIA_COLORES[cat]
                return (
                  <button
                    key={cat}
                    onClick={() => { setCategoria(cat); setCategoriaManual(true) }}
                    className="chip transition-all duration-150 active:scale-95 font-semibold"
                    style={
                      isActive
                        ? { backgroundColor: c, color: '#fff' }
                        : { backgroundColor: c + '1A', color: c }
                    }
                  >
                    {cat}
                  </button>
                )
              })}
            </div>
          </div>

          <button
            onClick={handleSave}
            disabled={!canSave}
            className="w-full btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSaving ? 'Guardando...' : 'Guardar transacción'}
          </button>
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/components/NuevaTransaccionModal.jsx
git commit -m "feat(ui): NuevaTransaccionModal — bottom-sheet de alta con cifrado client-side"
```

---

## Task 3: Mutaciones en useTransacciones

**Goal:** Agregar las mutaciones `crearTransaccion` y `eliminarTransaccion` al hook `useTransacciones`, invalidando ambas query keys y mostrando toasts.

**Files:**
- Modify: `frontend/src/hooks/useTransacciones.js`

**Acceptance Criteria:**
- [ ] `crearTransaccion(campos)` llama `crearTransaccionDB(campos, getMasterKey())` y en éxito invalida `['transacciones']` y `['transacciones-lista']`, toast "Transacción agregada"
- [ ] En error, el toast muestra `err.message` (captura "App bloqueada", "Monto inválido", etc.)
- [ ] `eliminarTransaccion(id)` llama `deleteTransaccion(id)` e invalida ambas keys, toast "Transacción eliminada"
- [ ] El hook expone `crearTransaccion`, `eliminarTransaccion`, `isCreating`, `isDeleting`

**Verify:** Verificación integrada en Task 4.

**Steps:**

- [ ] **Step 1: Actualizar los imports al tope del archivo**

Reemplazar la línea de import de `lib/supabase`:

```js
import {
  fetchTransacciones, fetchBancos, updateTransaccion, categorizarAutomatico,
  crearTransaccion as crearTransaccionDB, deleteTransaccion,
} from '../lib/supabase'
```

- [ ] **Step 2: Agregar las dos mutaciones dentro de `useTransacciones()`**

Añadir después de `mutation` (la mutación de actualizar existente):

```js
const crearMutation = useMutation({
  mutationFn: (campos) => crearTransaccionDB(campos, getMasterKey()),
  onSuccess: () => {
    qc.invalidateQueries({ queryKey: ['transacciones'] })
    qc.invalidateQueries({ queryKey: ['transacciones-lista'] })
    showToast('Transacción agregada', 'success')
  },
  onError: (err) => showToast(err.message || 'Error al agregar', 'error'),
})

const eliminarMutation = useMutation({
  mutationFn: (id) => deleteTransaccion(id),
  onSuccess: () => {
    qc.invalidateQueries({ queryKey: ['transacciones'] })
    qc.invalidateQueries({ queryKey: ['transacciones-lista'] })
    showToast('Transacción eliminada', 'success')
  },
  onError: () => showToast('Error al eliminar', 'error'),
})

const crearTransaccion = useCallback((campos) => {
  crearMutation.mutate(campos)
}, [crearMutation])

const eliminarTransaccion = useCallback((id) => {
  eliminarMutation.mutate(id)
}, [eliminarMutation])
```

- [ ] **Step 3: Agregar los nuevos valores al `return` del hook**

El `return` completo queda así:

```js
return {
  transacciones,
  isLoading,
  filtros,
  setFiltro,
  limpiarFiltros,
  bancos,
  actualizarTransaccion,
  isSaving: mutation.isPending,
  refetch,
  crearTransaccion,
  eliminarTransaccion,
  isCreating: crearMutation.isPending,
  isDeleting: eliminarMutation.isPending,
}
```

- [ ] **Step 4: Commit**

```bash
git add frontend/src/hooks/useTransacciones.js
git commit -m "feat(hook): mutaciones crearTransaccion y eliminarTransaccion en useTransacciones"
```

---

## Task 4: Wiring — FAB, modal de alta y botón Eliminar

**Goal:** Conectar todo: FAB `+` en Movimientos que abre `NuevaTransaccionModal`, y botón Eliminar con confirmación inline en `TransaccionModal`.

**Files:**
- Modify: `frontend/src/pages/Transacciones.jsx`
- Modify: `frontend/src/components/TransaccionModal.jsx`

**Acceptance Criteria:**
- [ ] FAB `+` visible en esquina inferior-derecha de Movimientos (encima de BottomNav, no solapado)
- [ ] Tocar FAB abre `NuevaTransaccionModal`; guardar crea la tx, invalida queries y cierra
- [ ] `TransaccionModal` muestra botón "Eliminar" rojo debajo de "Guardar cambios"
- [ ] Primer tap en Eliminar muestra confirmación inline; segundo tap ejecuta y cierra
- [ ] Tap en "Cancelar" de la confirmación vuelve al estado normal sin borrar

**Verify:** Pasos de verificación manual al pie de esta tarea.

**Steps:**

- [ ] **Step 1: Actualizar `frontend/src/pages/Transacciones.jsx`**

Añadir `Plus` a los imports de lucide-react:
```js
import { Search, SlidersHorizontal, X, RefreshCw, Plus } from 'lucide-react'
```

Añadir import de `isUnlocked` y `NuevaTransaccionModal`:
```js
import { isUnlocked } from '../crypto/keys'
import NuevaTransaccionModal from '../components/NuevaTransaccionModal'
```

Destructurar los nuevos helpers del hook (reemplazar la desestructuración existente):
```js
const {
  transacciones, isLoading, filtros, setFiltro,
  limpiarFiltros, bancos, actualizarTransaccion, isSaving, refetch,
  crearTransaccion, eliminarTransaccion, isCreating, isDeleting,
} = useTransacciones()
```

Añadir estado `showNueva` junto a los otros estados locales:
```js
const [showNueva, setShowNueva] = useState(false)
```

Reemplazar el bloque `{txSeleccionada && ...}` (al final del JSX, antes del cierre del div raíz) por:
```jsx
{txSeleccionada && (
  <TransaccionModal
    tx={txSeleccionada}
    onClose={() => setTxSeleccionada(null)}
    onSave={actualizarTransaccion}
    isSaving={isSaving}
    onDelete={(id) => {
      eliminarTransaccion(id)
      setTxSeleccionada(null)
    }}
    isDeleting={isDeleting}
  />
)}

{showNueva && (
  <NuevaTransaccionModal
    onClose={() => setShowNueva(false)}
    onSave={(campos) => {
      crearTransaccion(campos)
      setShowNueva(false)
    }}
    isSaving={isCreating}
  />
)}

{/* FAB — agregar transacción manual */}
<div className="fixed bottom-24 right-4 z-40 flex justify-center" style={{ maxWidth: '448px', left: '50%', transform: 'translateX(-50%)', pointerEvents: 'none' }}>
  <button
    onClick={() => setShowNueva(true)}
    style={{ pointerEvents: 'auto', marginLeft: 'auto' }}
    className="w-14 h-14 rounded-full bg-ios-blue text-white flex items-center justify-center
               shadow-lg active:opacity-80 transition-opacity"
    aria-label="Agregar transacción manual"
  >
    <Plus size={28} />
  </button>
</div>
```

> **Nota sobre el FAB:** el posicionado dentro de un `div` centrado con `max-width` imita el ancho del contenido (`max-w-md` = 448px) para que el FAB no quede pegado al borde de pantalla en tablets/desktop. `pointer-events: none` en el wrapper y `auto` en el botón asegura que el fondo sea clickeable.

- [ ] **Step 2: Actualizar `frontend/src/components/TransaccionModal.jsx`**

Añadir `Trash2` a los imports de lucide-react:
```js
import { Tag, Edit3, EyeOff, Trash2 } from 'lucide-react'
```

Añadir `onDelete`, `isDeleting` a los props y estado de confirmación:

En la firma del componente:
```js
export default function TransaccionModal({ tx, onClose, onSave, isSaving, onDelete, isDeleting }) {
```

Añadir estado `confirmando` junto a los otros estados:
```js
const [confirmando, setConfirmando] = useState(false)
```

Resetear `confirmando` cuando cambia `tx` (en el `useEffect` existente):
```js
useEffect(() => {
  if (tx) {
    setComercio(tx.comercio || '')
    setCategoria(tx.categoria || 'Otros')
    setExcluido(Boolean(tx.excluido))
    setConfirmando(false)
  }
}, [tx])
```

Añadir el botón Eliminar debajo del botón "Guardar cambios" (solo si `onDelete` está definido):
```jsx
{onDelete && (
  <div className="mt-3">
    {confirmando ? (
      <div className="flex gap-2">
        <button
          onClick={() => setConfirmando(false)}
          className="flex-1 py-3 rounded-ios text-subhead font-semibold
                     bg-ios-gray6 dark:bg-surface-card-dark2 text-black dark:text-white
                     active:opacity-70 transition-opacity"
        >
          Cancelar
        </button>
        <button
          onClick={() => { onDelete(tx.id); onClose() }}
          disabled={isDeleting}
          className="flex-1 py-3 rounded-ios text-subhead font-semibold
                     bg-ios-red text-white active:opacity-70 transition-opacity
                     disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isDeleting ? 'Eliminando...' : 'Eliminar'}
        </button>
      </div>
    ) : (
      <button
        onClick={() => setConfirmando(true)}
        className="w-full flex items-center justify-center gap-2 py-3 rounded-ios
                   text-subhead font-semibold text-ios-red
                   active:opacity-70 transition-opacity"
      >
        <Trash2 size={16} />
        Eliminar transacción
      </button>
    )}
  </div>
)}
```

- [ ] **Step 3: Commit**

```bash
git add frontend/src/pages/Transacciones.jsx frontend/src/components/TransaccionModal.jsx
git commit -m "feat(ui): FAB + NuevaTransaccionModal + botón Eliminar en TransaccionModal"
```

- [ ] **Step 4: Verificación manual**

Arrancar el frontend:
```bash
cd frontend && npm run dev
```

Abrir `http://localhost:5173`, desbloquear la app, ir a **Movimientos**.

1. **Alta gasto CRC:** tocar FAB `+` → ingresar monto `5000`, comercio `Supermercado`, categoría autosugerida `Supermercado`, fecha hoy, tipo Gasto → Guardar. La tx aparece en la lista del mes actual, suma `5000 CRC`.

2. **Alta ingreso USD:** tocar FAB `+` → monto `200`, comercio `Salario`, tipo Ingreso, moneda USD → Guardar. Aparece en verde con `+`.

3. **Borrado:** abrir cualquier tx → Eliminar → confirmar → desaparece de la lista y de los totales.

4. **App bloqueada:** cerrar sesión o recargar la página sin desbloquear → intentar guardar en el modal → toast "App bloqueada...".

5. **DB check:** en Supabase Dashboard → Table Editor → `transacciones` → ordenar por `creado_en` desc → verificar que las filas manuales tienen `monto`/`comercio`/`tarjeta` en NULL y los `*_cipher` con valor.

- [ ] **Step 5: Deploy a Vercel**

```bash
git push origin master:main --force
```

Verificar el deploy en el dashboard de Vercel y hacer las mismas pruebas en producción con el iPhone.

---

## Dependencias entre tareas

```
Task 1 ─────────────────────┐
                             ├──► Task 3 ──► Task 4
Task 2 ──────────────────────┘
```

- Tasks 1 y 2 son independientes (se pueden hacer en cualquier orden o en paralelo)
- Task 3 requiere Task 1 (usa `crearTransaccionDB` y `deleteTransaccion`)
- Task 4 requiere Tasks 2 y 3 (importa `NuevaTransaccionModal` y usa `crearTransaccion`/`eliminarTransaccion` del hook)
