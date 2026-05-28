# Mejoras de uso cotidiano — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers-extended-cc:subagent-driven-development (recommended) or superpowers-extended-cc:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mejorar la respuesta cotidiana (caché unificada de transacciones), agregar reglas de categorización propias del usuario (backend + frontend), y permitir edición completa de transacciones.

**Architecture:** Tres áreas. (1) Una sola query cacheada+descifrada de la que Dashboard/Categorías/Lista derivan con `useMemo`, eliminando el triple fetch+descifrado y arreglando el bug de Categorías. (2) Tabla `user_categorization_rules` aplicada por el backend en cada sync y por el frontend (alta manual + re-aplicar). (3) Edición completa con re-cifrado de monto/comercio.

**Tech Stack:** React 18, TanStack Query v5, Supabase JS v2, FastAPI/Python, pytest, Tailwind.

---

## File Map

| Archivo | Cambio |
|---|---|
| `frontend/src/lib/supabase.js` | + `fetchAllTransacciones`, `filtrarPorMes`, `actualizarTransaccionCompleta`, `categorizarConReglas`; − `updateTransaccion` |
| `frontend/src/hooks/useAllTransacciones.js` | **nuevo** — query fuente de verdad |
| `frontend/src/hooks/useTransacciones.js` | derivar de caché; + `editarTransaccion`; quitar `actualizarTransaccion` |
| `frontend/src/hooks/useDashboard.js` | consumir caché + memoizar |
| `frontend/src/hooks/useCategorias.js` | consumir caché (fix bug) + memoizar |
| `frontend/src/components/utils.js` | + `fechaToYMD`, `ymdToStorage` |
| `frontend/src/components/TransaccionModal.jsx` | editor completo |
| `frontend/src/pages/Transacciones.jsx` | usar `editarTransaccion` |
| `frontend/src/pages/Categorias.jsx` | usar `editarTransaccion`; botón "Reglas" |
| `frontend/src/lib/categorizationRules.js` | **nuevo** — CRUD reglas |
| `frontend/src/hooks/useCategorizationRules.js` | **nuevo** — query/mutaciones + re-aplicar |
| `frontend/src/components/ReglasCategorias.jsx` | **nuevo** — UI de gestión |
| `supabase/migrations/0007_user_categorization_rules.sql` | **nuevo** — tabla + RLS |
| `categorization_rules.py` | **nuevo** — backend reglas |
| `base_datos.py` | aplicar reglas en `guardar_transaccion` |
| `sincronizar.py` | bajar reglas 1× por sync |
| `tests/test_base_datos.py` | tests de prioridad de categoría |

---

# ÁREA 1 — Rendimiento

## Task 1: Fuente de verdad — `fetchAllTransacciones` + `useAllTransacciones`

**Goal:** Crear el fetch único (con `excluido`) y el hook cacheado del que todo derivará.

**Files:**
- Modify: `frontend/src/lib/supabase.js`
- Create: `frontend/src/hooks/useAllTransacciones.js`

**Acceptance Criteria:**
- [ ] `fetchAllTransacciones(masterKey)` baja todas las filas (incluyendo `excluido`), descifra las `fullyEncrypted`, devuelve el array
- [ ] `filtrarPorMes(txs, 'YYYY-MM')` filtra por `parseFecha`
- [ ] `useAllTransacciones()` usa key `['transacciones', isUnlocked()]`, `staleTime` 2 min, devuelve `{ transacciones, isLoading, refetch }`

**Verify:** Revisión de código + integrada en Task 2–4.

**Steps:**

- [ ] **Step 1: Agregar `fetchAllTransacciones` y `filtrarPorMes` a `frontend/src/lib/supabase.js`**

Agregar después de `fetchTransacciones` (mantener `fetchTransacciones` por ahora; se elimina su uso en Task 2). Nota: el `select` incluye `excluido` (hoy falta y por eso el toggle "excluir de totales" no afecta los cálculos):

```js
// Fuente de verdad: baja TODAS las transacciones del usuario una vez,
// las descifra, y las vistas derivan de acá (Dashboard/Categorías/Lista).
export async function fetchAllTransacciones(masterKey = null) {
  const { data, error } = await supabase
    .from('transacciones')
    .select([
      'id', 'banco', 'moneda', 'fecha', 'tipo', 'estado', 'categoria',
      'creado_en', 'user_id', 'excluido',
      'monto_cipher', 'monto_nonce',
      'comercio_cipher', 'comercio_nonce',
      'tarjeta_cipher', 'tarjeta_nonce',
    ].join(','))
    .order('creado_en', { ascending: false })
    .limit(10000)
  if (error) throw error

  let rows = data || []
  if (masterKey) {
    rows = await Promise.all(
      rows.map(row => {
        const fullyEncrypted = row.monto_cipher && row.comercio_cipher && row.tarjeta_cipher
        return fullyEncrypted ? decryptTransaction(masterKey, row) : row
      })
    )
  }
  return rows
}

// Filtra un array de transacciones al mes dado ('YYYY-MM') usando la fecha de la tx.
export function filtrarPorMes(txs, mesStr) {
  if (!mesStr) return txs
  const [year, month] = mesStr.split('-').map(Number)
  return txs.filter(t => {
    const d = parseFecha(t.fecha)
    return d && d.getFullYear() === year && d.getMonth() + 1 === month
  })
}
```

- [ ] **Step 2: Crear `frontend/src/hooks/useAllTransacciones.js`**

```js
import { useQuery } from '@tanstack/react-query'
import { fetchAllTransacciones } from '../lib/supabase'
import { getMasterKey, isUnlocked } from '../crypto/keys'

// Query única de transacciones (descifradas). Todas las vistas derivan de acá.
export function useAllTransacciones() {
  const { data: transacciones = [], isLoading, refetch } = useQuery({
    queryKey: ['transacciones', isUnlocked()],
    queryFn: () => fetchAllTransacciones(getMasterKey()),
    staleTime: 1000 * 60 * 2,
  })
  return { transacciones, isLoading, refetch }
}
```

- [ ] **Step 3: Commit**

```bash
git add frontend/src/lib/supabase.js frontend/src/hooks/useAllTransacciones.js
git commit -m "feat(perf): fetchAllTransacciones + useAllTransacciones (fuente de verdad cacheada)"
```

---

## Task 2: Refactor `useTransacciones` para derivar de la caché

**Goal:** La Lista deriva de `useAllTransacciones` con `useMemo`; bancos se derivan; se elimina el fetch propio y el de bancos.

**Files:**
- Modify: `frontend/src/hooks/useTransacciones.js`

**Acceptance Criteria:**
- [ ] La lista filtrada (banco/moneda/tipo/categoría/búsqueda/mes) deriva de la caché con `useMemo`
- [ ] `bancos` se deriva de la caché (sin query `['bancos']`)
- [ ] Cambiar de mes/filtro NO dispara fetch nuevo
- [ ] Las mutaciones invalidan solo `['transacciones']`

**Verify:** `cd frontend && npm run build` + manual.

**Steps:**

- [ ] **Step 1: Reemplazar imports y el cuerpo de queries de `frontend/src/hooks/useTransacciones.js`**

Reemplazar las líneas de import (1–8) por (se conservan `updateTransaccion` y `categorizarAutomatico` porque la `mutation`/`actualizarTransaccion` viejas siguen vivas hasta la Task 6; se quitan `fetchTransacciones`, `fetchBancos`, `useQuery`, `isUnlocked`):

```js
import { useState, useCallback, useMemo } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  parseFecha, updateTransaccion, categorizarAutomatico,
  crearTransaccion as crearTransaccionDB, deleteTransaccion,
} from '../lib/supabase'
import { getMasterKey } from '../crypto/keys'
import { useAllTransacciones } from './useAllTransacciones'
import { useToast } from './useToast'
```

- [ ] **Step 2: Reemplazar el bloque de queries (la `useQuery` de transacciones + la de bancos) por derivaciones**

Reemplazar desde `const queryKey = ...` hasta el cierre de la query de `bancos` (líneas ~28–40) por:

```js
  const { transacciones: all, isLoading, refetch } = useAllTransacciones()

  const transacciones = useMemo(() => {
    let rows = all
    if (filtros.banco)     rows = rows.filter(r => r.banco === filtros.banco)
    if (filtros.moneda)    rows = rows.filter(r => r.moneda === filtros.moneda)
    if (filtros.tipo)      rows = rows.filter(r => r.tipo === filtros.tipo)
    if (filtros.categoria) rows = rows.filter(r => r.categoria === filtros.categoria)
    if (filtros.busqueda) {
      const term = filtros.busqueda.toLowerCase()
      rows = rows.filter(r => (r.comercio || '').toLowerCase().includes(term))
    }
    if (filtros.mes) {
      const [year, month] = filtros.mes.split('-').map(Number)
      rows = rows.filter(r => {
        const d = parseFecha(r.fecha)
        return d && d.getFullYear() === year && d.getMonth() + 1 === month
      })
    }
    return [...rows].sort((a, b) => {
      const da = parseFecha(a.fecha), db = parseFecha(b.fecha)
      if (!da && !db) return 0
      if (!da) return 1
      if (!db) return -1
      return db - da
    })
  }, [all, filtros])

  const bancos = useMemo(
    () => [...new Set(all.map(r => r.banco).filter(Boolean))].sort(),
    [all]
  )
```

- [ ] **Step 3: Simplificar las mutaciones a un solo key de invalidación**

En `crearMutation` y `eliminarMutation`, borrar la línea `qc.invalidateQueries({ queryKey: ['transacciones-lista'] })` (dejar solo la de `['transacciones']`).

- [ ] **Step 4: Commit**

```bash
git add frontend/src/hooks/useTransacciones.js
git commit -m "perf(hook): useTransacciones deriva de la caché unificada; bancos derivados"
```

---

## Task 3: Refactor `useDashboard` (consumir caché + memoizar)

**Goal:** Dashboard deriva de `useAllTransacciones` y memoiza todos los cálculos.

**Files:**
- Modify: `frontend/src/hooks/useDashboard.js`

**Acceptance Criteria:**
- [ ] `txActual`/`txAnterior` derivan con `filtrarPorMes` dentro de `useMemo`
- [ ] Cada cálculo está envuelto en `useMemo`
- [ ] Los números del Dashboard son idénticos a los previos (y ahora respetan `excluido`)

**Verify:** `cd frontend && npm run build` + manual.

**Steps:**

- [ ] **Step 1: Reemplazar imports y el cuerpo de `useDashboard()` en `frontend/src/hooks/useDashboard.js`**

Reemplazar las líneas 1–3 (imports) por:

```js
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getTipoCambio, CATEGORIA_COLORES, parseFecha, filtrarPorMes } from '../lib/supabase'
import { useAllTransacciones } from './useAllTransacciones'
```

(Las funciones `getMesStr`, `deberiaContar`, `calcTotales`, `calcTopComercios`, `calcCategoriasDonut`, `calcGastosSemanas` se mantienen tal cual; `CATEGORIA_COLORES` y `parseFecha` siguen usándose dentro de ellas.)

- [ ] **Step 2: Reemplazar el cuerpo de `useDashboard()` (desde `const mesActual = ...` hasta el `return`) por:**

```js
export function useDashboard() {
  const mesActual = getMesStr(0)
  const mesAnterior = getMesStr(-1)

  const { data: tipoCambio = 520 } = useQuery({
    queryKey: ['tipoCambio'],
    queryFn: getTipoCambio,
    staleTime: 1000 * 60 * 60,
  })

  const { transacciones: all, isLoading } = useAllTransacciones()

  const txActual   = useMemo(() => filtrarPorMes(all, mesActual),   [all, mesActual])
  const txAnterior = useMemo(() => filtrarPorMes(all, mesAnterior), [all, mesAnterior])

  const totalesActual    = useMemo(() => calcTotales(txActual, tipoCambio),   [txActual, tipoCambio])
  const totalesAnterior  = useMemo(() => calcTotales(txAnterior, tipoCambio), [txAnterior, tipoCambio])
  const topComercios     = useMemo(() => calcTopComercios(txActual),          [txActual])
  const categoriasDonut  = useMemo(() => calcCategoriasDonut(txActual),        [txActual])
  const gastosSemanas    = useMemo(() => calcGastosSemanas(txActual, mesActual), [txActual, mesActual])

  const diferencia = totalesActual.totalUnificado - totalesAnterior.totalUnificado
  const porcentajeDif = totalesAnterior.totalUnificado
    ? (diferencia / totalesAnterior.totalUnificado) * 100
    : 0

  return {
    isLoading,
    mesActual,
    tipoCambio,
    totalesActual,
    totalesAnterior,
    diferencia,
    porcentajeDif,
    topComercios,
    categoriasDonut,
    gastosSemanas,
    totalTxActual: txActual.length,
  }
}
```

- [ ] **Step 3: Commit**

```bash
git add frontend/src/hooks/useDashboard.js
git commit -m "perf(hook): useDashboard deriva de la caché y memoiza cálculos"
```

---

## Task 4: Refactor `useCategorias` (consumir caché → arregla bug + memoizar)

**Goal:** Categorías deriva de la caché descifrada (los totales dejan de dar 0) y memoiza.

**Files:**
- Modify: `frontend/src/hooks/useCategorias.js`

**Acceptance Criteria:**
- [ ] `resumen` y `getTransaccionesByCategoria` derivan de la caché descifrada
- [ ] La página de Categorías muestra totales/transacciones con datos cifrados (bug resuelto)
- [ ] `recategorizarLote` sigue funcionando e invalida `['transacciones']`

**Verify:** `cd frontend && npm run build` + manual (abrir Categorías, ver totales).

**Steps:**

- [ ] **Step 1: Reemplazar `frontend/src/hooks/useCategorias.js` completo por:**

```js
import { useMemo } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { updateTransaccionesBatch, CATEGORIAS, CATEGORIA_COLORES, filtrarPorMes } from '../lib/supabase'
import { useAllTransacciones } from './useAllTransacciones'
import { useToast } from './useToast'

function getMesActual() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

const catNormalizada = (t) => {
  const c = t.categoria
  if (!c || c === 'Sin categoría') return 'Otros'
  return c
}

export function useCategorias() {
  const mes = getMesActual()
  const qc = useQueryClient()
  const { showToast } = useToast()

  const { transacciones: all, isLoading } = useAllTransacciones()
  const txs = useMemo(() => filtrarPorMes(all, mes), [all, mes])

  const resumen = useMemo(() => (
    CATEGORIAS.map(cat => {
      const txsCat = txs.filter(t => {
        const tc = catNormalizada(t)
        return tc === cat && t.estado !== 'DENEGADA' &&
               t.tipo !== 'DEPOSITO' && tc !== 'Ingresos' && !t.excluido
      })
      const total = txsCat.reduce((acc, t) => {
        const m = parseFloat(t.monto) || 0
        return acc + (t.moneda === 'CRC' ? m : m * 520)
      }, 0)
      return { categoria: cat, total, count: txsCat.length, color: CATEGORIA_COLORES[cat] }
    }).filter(c => c.total > 0).sort((a, b) => b.total - a.total)
  ), [txs])

  function getTransaccionesByCategoria(cat) {
    return txs
      .filter(t => catNormalizada(t) === cat)
      .sort((a, b) => new Date(b.fecha) - new Date(a.fecha))
  }

  const bulkMutation = useMutation({
    mutationFn: ({ ids, categoria }) => updateTransaccionesBatch(ids, categoria),
    onSuccess: (_, variables) => {
      qc.invalidateQueries({ queryKey: ['transacciones'] })
      const cantidad = variables.ids.length
      showToast(cantidad === 1 ? '1 transacción movida' : `${cantidad} transacciones movidas`, 'success')
    },
    onError: () => showToast('Error al actualizar', 'error'),
  })

  const recategorizarLote = (ids, categoria) => bulkMutation.mutateAsync({ ids, categoria })

  return {
    resumen,
    isLoading,
    mes,
    getTransaccionesByCategoria,
    recategorizarLote,
    isBulkSaving: bulkMutation.isPending,
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/hooks/useCategorias.js
git commit -m "fix(categorias): derivar de caché descifrada (arregla totales en 0) + memoizar"
```

---

# ÁREA 3 — Edición completa

## Task 5: `actualizarTransaccionCompleta` + mutación `editarTransaccion`

**Goal:** Función que re-cifra monto/comercio al editar, y su mutación en `useTransacciones`.

**Files:**
- Modify: `frontend/src/lib/supabase.js`
- Modify: `frontend/src/hooks/useTransacciones.js`

**Acceptance Criteria:**
- [ ] `actualizarTransaccionCompleta` valida (masterKey, monto en rango, comercio) y re-cifra monto+comercio (plaintext → null)
- [ ] El update filtra por `id` y `user_id` (defensa en profundidad)
- [ ] `useTransacciones` expone `editarTransaccion(id, campos)` e `isEditing`; invalida `['transacciones']`

**Verify:** Revisión de código + integrada en Task 6.

**Steps:**

- [ ] **Step 1: En `frontend/src/lib/supabase.js`, ampliar el import de crypto e agregar la función**

Cambiar la línea 2:
```js
import { encryptField, encryptTransaction, decryptTransaction } from '../crypto/encrypted-fields.js'
```

Agregar después de `crearTransaccion`:
```js
export async function actualizarTransaccionCompleta(id, campos, masterKey) {
  const { monto, moneda, comercio, categoria, fecha, tipo, excluido } = campos
  if (!masterKey) throw new Error('App bloqueada — desbloqueá para editar')
  if (!Number.isFinite(monto) || monto <= 0 || monto >= 1e9) throw new Error('Monto inválido')
  if (!comercio?.trim()) throw new Error('El comercio es requerido')

  const { data: { user }, error: authErr } = await supabase.auth.getUser()
  if (authErr || !user) throw new Error('Sesión no encontrada')

  const m = await encryptField(masterKey, monto)
  const c = await encryptField(masterKey, comercio.trim())

  const payload = {
    monto_cipher: m.cipher, monto_nonce: m.nonce,
    comercio_cipher: c.cipher, comercio_nonce: c.nonce,
    monto: null, comercio: null,
    moneda, fecha, tipo, categoria, excluido,
  }
  const { error } = await supabase
    .from('transacciones')
    .update(payload)
    .eq('id', id)
    .eq('user_id', user.id)
  if (error) throw error
}
```

- [ ] **Step 2: En `frontend/src/hooks/useTransacciones.js`, importar y agregar la mutación**

Agregar `actualizarTransaccionCompleta` al import de `../lib/supabase` (conservando lo que ya estaba — `updateTransaccion`/`categorizarAutomatico` siguen en uso hasta la Task 6):
```js
import {
  parseFecha, updateTransaccion, categorizarAutomatico,
  crearTransaccion as crearTransaccionDB, deleteTransaccion,
  actualizarTransaccionCompleta,
} from '../lib/supabase'
```

Agregar la mutación (después de `eliminarMutation`):
```js
const editarMutation = useMutation({
  mutationFn: ({ id, campos }) => actualizarTransaccionCompleta(id, campos, getMasterKey()),
  onSuccess: () => {
    qc.invalidateQueries({ queryKey: ['transacciones'] })
    showToast('Transacción actualizada', 'success')
  },
  onError: (err) => showToast(err.message || 'Error al actualizar', 'error'),
})

const editarTransaccion = useCallback((id, campos) => {
  editarMutation.mutate({ id, campos })
}, [editarMutation])
```

Agregar al `return` del hook:
```js
    editarTransaccion,
    isEditing: editarMutation.isPending,
```

- [ ] **Step 3: Commit**

```bash
git add frontend/src/lib/supabase.js frontend/src/hooks/useTransacciones.js
git commit -m "feat(edit): actualizarTransaccionCompleta con re-cifrado + mutación editarTransaccion"
```

---

## Task 6: `TransaccionModal` como editor completo + actualizar callers

**Goal:** Modal edita monto/moneda/comercio/fecha/tipo/categoría/excluido con re-cifrado; callers usan `editarTransaccion`.

**Files:**
- Modify: `frontend/src/components/utils.js`
- Modify: `frontend/src/components/TransaccionModal.jsx`
- Modify: `frontend/src/pages/Transacciones.jsx`
- Modify: `frontend/src/pages/Categorias.jsx`

**Acceptance Criteria:**
- [ ] Editar comercio de una tx cifrada se refleja tras refrescar (sin plaintext en DB)
- [ ] Editar monto re-cifra (`monto=null`, `monto_cipher` nuevo)
- [ ] Editar fecha mueve la tx al mes correcto; tipo/moneda se reflejan en cálculos
- [ ] Una tx `SINPE` conserva su tipo si no se cambia
- [ ] El botón Eliminar + confirmación siguen funcionando

**Verify:** `cd frontend && npm run dev` → verificación manual (editar comercio, monto, fecha, tipo).

**Steps:**

- [ ] **Step 1: Agregar helpers de fecha a `frontend/src/components/utils.js`**

Agregar al inicio (después de los imports existentes; importar `parseFecha`):
```js
import { parseFecha } from '../lib/supabase'

// 'DD/MM/YYYY' o 'Abr 11, 2026...' → 'YYYY-MM-DD' (para <input type="date">)
export function fechaToYMD(fechaStr) {
  const d = parseFecha(fechaStr)
  if (!d) return ''
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}

// 'YYYY-MM-DD' → 'DD/MM/YYYY' (formato de almacenamiento)
export function ymdToStorage(ymd) {
  if (!ymd) return ''
  const [y, m, d] = ymd.split('-')
  return `${d}/${m}/${y}`
}
```

> Nota: `utils.js` importa de `lib/supabase.js`, que NO importa de `utils.js` → sin ciclo.

- [ ] **Step 2: Reemplazar `frontend/src/components/TransaccionModal.jsx` completo por:**

```jsx
import { useState, useEffect, useRef } from 'react'
import { Tag, Edit3, EyeOff, Trash2, Calendar } from 'lucide-react'
import { CATEGORIAS, CATEGORIA_COLORES } from '../lib/supabase'
import { getIniciales, fechaToYMD, ymdToStorage } from './utils'

const TIPOS = [
  { value: 'COMPRA',   label: 'Compra' },
  { value: 'SINPE',    label: 'SINPE' },
  { value: 'DEPOSITO', label: 'Depósito' },
]

function ToggleSwitch({ checked, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative w-[51px] h-[31px] rounded-full transition-colors duration-200
                  ${checked ? 'bg-ios-green' : 'bg-ios-gray4 dark:bg-surface-card-dark2'}`}
    >
      <span
        className={`absolute top-[2px] left-[2px] w-[27px] h-[27px] bg-white rounded-full
                    shadow-md transition-transform duration-200
                    ${checked ? 'translate-x-[20px]' : 'translate-x-0'}`}
      />
    </button>
  )
}

export default function TransaccionModal({ tx, onClose, onSave, isSaving, onDelete, isDeleting }) {
  const [monto, setMonto] = useState('')
  const [moneda, setMoneda] = useState('CRC')
  const [comercio, setComercio] = useState('')
  const [categoria, setCategoria] = useState('Otros')
  const [fecha, setFecha] = useState('')
  const [tipo, setTipo] = useState('COMPRA')
  const [excluido, setExcluido] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const sheetRef = useRef(null)
  const startY = useRef(null)

  useEffect(() => {
    if (tx) {
      setMonto(tx.monto != null ? String(tx.monto) : '')
      setMoneda(tx.moneda || 'CRC')
      setComercio(tx.comercio || '')
      setCategoria(tx.categoria || 'Otros')
      setFecha(fechaToYMD(tx.fecha))
      setTipo(tx.tipo || 'COMPRA')
      setExcluido(Boolean(tx.excluido))
      setConfirmando(false)
    }
  }, [tx])

  const handleTouchStart = (e) => { startY.current = e.touches[0].clientY }
  const handleTouchEnd = (e) => {
    if (startY.current === null) return
    const delta = e.changedTouches[0].clientY - startY.current
    if (delta > 80) onClose()
    startY.current = null
  }

  if (!tx) return null

  const montoNum = parseFloat(monto)
  const canSave = (
    !isSaving &&
    Number.isFinite(montoNum) && montoNum > 0 && montoNum < 1e9 &&
    comercio.trim().length > 0 &&
    fecha.length > 0
  )

  function handleSave() {
    if (!canSave) return
    onSave(tx.id, {
      monto: montoNum,
      moneda,
      comercio: comercio.trim(),
      categoria,
      fecha: ymdToStorage(fecha),
      tipo,
      excluido,
    })
    onClose()
  }

  const denegada = tx.estado === 'DENEGADA'
  const color = CATEGORIA_COLORES[categoria] || '#8E8E93'
  const iniciales = getIniciales(comercio)

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div
        className="absolute inset-0 bg-black/50 animate-fade-in"
        style={{ backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' }}
        onClick={onClose}
      />
      <div
        ref={sheetRef}
        className="relative w-full max-w-md bg-white dark:bg-surface-card-dark
                   rounded-t-[20px] shadow-sheet animate-slide-up
                   max-h-[92vh] overflow-y-auto"
      >
        {/* Handle bar (swipe solo acá) */}
        <div
          className="flex justify-center pt-3 pb-2 cursor-grab"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <div className="w-[36px] h-[5px] bg-ios-gray4 dark:bg-surface-card-dark2 rounded-full" />
        </div>

        <div className="px-5 pb-8 pt-1">
          {/* Avatar + banco/tarjeta */}
          <div className="flex items-center gap-4 mb-5">
            <div
              className="w-14 h-14 rounded-full flex items-center justify-center
                         text-white text-lg font-bold flex-shrink-0"
              style={{ backgroundColor: color }}
            >
              {iniciales}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-title3 font-semibold text-black dark:text-white leading-snug truncate">
                {comercio || 'Sin nombre'}
              </p>
              <p className="text-footnote text-ios-gray mt-0.5">
                {tx.banco} · {tx.tarjeta || 's/tarjeta'}
              </p>
              {denegada && (
                <span className="chip bg-ios-red/10 text-ios-red mt-1">Denegada</span>
              )}
            </div>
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
                {['CRC', 'USD'].map(mo => (
                  <button
                    key={mo}
                    onClick={() => setMoneda(mo)}
                    className={`chip text-xs font-semibold ${
                      moneda === mo
                        ? 'bg-ios-blue text-white'
                        : 'bg-white dark:bg-surface-card-dark text-ios-gray'
                    }`}
                  >
                    {mo}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Tipo */}
          <div className="flex gap-2 mb-5">
            {TIPOS.map(t => (
              <button
                key={t.value}
                onClick={() => setTipo(t.value)}
                className={`flex-1 py-2 rounded-ios text-subhead font-semibold transition-colors ${
                  tipo === t.value
                    ? 'bg-ios-blue text-white'
                    : 'bg-ios-gray6 dark:bg-surface-card-dark2 text-ios-gray'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Comercio */}
          <div className="mb-5">
            <label className="flex items-center gap-1.5 text-footnote font-semibold text-ios-gray mb-2 uppercase tracking-wide">
              <Edit3 size={12} /> Nombre del comercio
            </label>
            <input
              type="text"
              value={comercio}
              onChange={e => setComercio(e.target.value)}
              className="ios-input"
              placeholder="Nombre del comercio"
            />
          </div>

          {/* Fecha */}
          <div className="mb-5">
            <label className="flex items-center gap-1.5 text-footnote font-semibold text-ios-gray mb-2 uppercase tracking-wide">
              <Calendar size={12} /> Fecha
            </label>
            <input
              type="date"
              value={fecha}
              onChange={e => setFecha(e.target.value)}
              className="ios-input"
            />
          </div>

          {/* Categoría */}
          <div className="mb-5">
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
                    onClick={() => setCategoria(cat)}
                    className="chip transition-all duration-150 active:scale-95 font-semibold"
                    style={isActive ? { backgroundColor: c, color: '#fff' } : { backgroundColor: c + '1A', color: c }}
                  >
                    {cat}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Excluir de totales */}
          <div className="bg-ios-gray6 dark:bg-surface-card-dark2 rounded-card p-4 mb-6 flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-white dark:bg-surface-card-dark flex items-center justify-center flex-shrink-0">
              <EyeOff size={16} className="text-ios-gray" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-subhead font-semibold text-black dark:text-white">Excluir de totales</p>
              <p className="text-caption1 text-ios-gray leading-tight mt-0.5">
                Útil para transferencias entre tus cuentas o reembolsos
              </p>
            </div>
            <ToggleSwitch checked={excluido} onChange={setExcluido} />
          </div>

          <button
            onClick={handleSave}
            disabled={!canSave}
            className="w-full btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSaving ? 'Guardando...' : 'Guardar cambios'}
          </button>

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
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Actualizar `frontend/src/pages/Transacciones.jsx` para usar `editarTransaccion`**

En la desestructuración del hook, agregar `editarTransaccion, isEditing` y quitar `actualizarTransaccion`:
```js
  const {
    transacciones, isLoading, filtros, setFiltro,
    limpiarFiltros, bancos, refetch,
    crearTransaccion, eliminarTransaccion, isCreating, isDeleting,
    editarTransaccion, isEditing,
  } = useTransacciones()
```

En el `<TransaccionModal>`, cambiar `onSave={actualizarTransaccion}` → `onSave={editarTransaccion}` y `isSaving={isSaving}` → `isSaving={isEditing}`.

- [ ] **Step 4: Actualizar `frontend/src/pages/Categorias.jsx` (CategoriaDetalle) para usar `editarTransaccion`**

En `CategoriaDetalle`, cambiar:
```js
const { actualizarTransaccion, isSaving } = useTransacciones()
```
por:
```js
const { editarTransaccion, isEditing } = useTransacciones()
```
Y en su `<TransaccionModal>`: `onSave={editarTransaccion}` e `isSaving={isEditing}`.

- [ ] **Step 5: Quitar el `actualizarTransaccion` muerto del hook y `updateTransaccion` de supabase**

En `frontend/src/hooks/useTransacciones.js`: borrar la `mutation` vieja (`updateTransaccion`), `actualizarTransaccion`, `isSaving` del return, y el import de `updateTransaccion`/`categorizarAutomatico` si quedaron sin uso. (Verificar con grep que no haya otros consumidores de `actualizarTransaccion`.)

En `frontend/src/lib/supabase.js`: borrar `export async function updateTransaccion(...)` (sin consumidores tras este cambio; `updateTransaccionesBatch` se mantiene).

- [ ] **Step 6: Commit**

```bash
git add frontend/src/components/utils.js frontend/src/components/TransaccionModal.jsx frontend/src/pages/Transacciones.jsx frontend/src/pages/Categorias.jsx frontend/src/hooks/useTransacciones.js frontend/src/lib/supabase.js
git commit -m "feat(edit): TransaccionModal editor completo con re-cifrado; callers usan editarTransaccion"
```

---

# ÁREA 2 — Reglas de categorización propias

## Task 7: Migración `user_categorization_rules`

**Goal:** Crear la tabla con RLS, versionada y aplicada en Supabase.

**Files:**
- Create: `supabase/migrations/0007_user_categorization_rules.sql`

**Acceptance Criteria:**
- [ ] El `.sql` existe y está commiteado
- [ ] La tabla existe en Supabase con RLS habilitado y 4 policies `auth.uid() = user_id`
- [ ] UNIQUE `(user_id, lower(pattern))`

**Verify:** `mcp__plugin_supabase_supabase__execute_sql` → `select policyname, cmd from pg_policies where tablename='user_categorization_rules'` devuelve 4 filas.

**Steps:**

- [ ] **Step 1: Crear `supabase/migrations/0007_user_categorization_rules.sql`**

```sql
-- Reglas de categorización propias del usuario.
-- pattern: substring (case-insensitive) a buscar en el comercio → categoria.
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

create policy "select own rules" on user_categorization_rules
  for select using (auth.uid() = user_id);
create policy "insert own rules" on user_categorization_rules
  for insert with check (auth.uid() = user_id);
create policy "update own rules" on user_categorization_rules
  for update using (auth.uid() = user_id);
create policy "delete own rules" on user_categorization_rules
  for delete using (auth.uid() = user_id);
```

- [ ] **Step 2: Aplicar la migración en Supabase**

Vía `mcp__plugin_supabase_supabase__apply_migration` (project_id `dyscwafarhjjmsbvqgps`, name `0007_user_categorization_rules`, query = el SQL de arriba).

- [ ] **Step 3: Verificar las policies**

`mcp__plugin_supabase_supabase__execute_sql`:
```sql
select policyname, cmd from pg_policies where tablename = 'user_categorization_rules' order by cmd;
```
Esperado: 4 filas (SELECT/INSERT/UPDATE/DELETE).

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/0007_user_categorization_rules.sql
git commit -m "feat(db): migración user_categorization_rules con RLS por usuario"
```

---

## Task 8: Backend — aplicar reglas en el sync

**Goal:** El backend lee las reglas del usuario y las aplica al categorizar en `guardar_transaccion`, con prioridad sobre LLM y built-in.

**Files:**
- Create: `categorization_rules.py`
- Modify: `base_datos.py`
- Modify: `sincronizar.py`
- Modify: `tests/test_base_datos.py`

**Acceptance Criteria:**
- [ ] `obtener_reglas_usuario(user_id)` devuelve reglas `active=True`
- [ ] Regla del usuario gana sobre `categoria_llm` y sobre `categorizar()`
- [ ] Sin reglas, el comportamiento es idéntico al actual
- [ ] `sincronizar` baja las reglas una vez y las pasa a cada `guardar_transaccion`

**Verify:** `python -m pytest tests/test_base_datos.py -v` → todos PASS.

**Steps:**

- [ ] **Step 1: Crear `categorization_rules.py`**

```python
"""
Reglas de categorización propias del usuario (tabla user_categorization_rules).
Molde análogo a bank_senders.py.
"""
import os
from supabase import create_client

_SUPABASE_URL = os.getenv("SUPABASE_URL", "")
_SUPABASE_KEY = os.getenv("SUPABASE_KEY", "")
_supabase = create_client(_SUPABASE_URL, _SUPABASE_KEY) if _SUPABASE_URL else None


def obtener_reglas_usuario(user_id: str) -> list[dict]:
    if not user_id:
        raise ValueError("obtener_reglas_usuario: user_id is required")
    res = _supabase.table("user_categorization_rules") \
        .select("pattern, categoria") \
        .eq("user_id", user_id) \
        .eq("active", True) \
        .execute()
    return res.data or []


def aplicar_reglas(comercio: str, reglas: list[dict], categorias_validas) -> str | None:
    """Primera regla cuyo pattern (case-insensitive) sea substring del comercio y
    cuya categoria sea válida. None si ninguna matchea."""
    if not comercio or not reglas:
        return None
    c = comercio.lower()
    for r in reglas:
        pat = (r.get("pattern") or "").lower()
        cat = r.get("categoria")
        if pat and pat in c and cat in categorias_validas:
            return cat
    return None
```

- [ ] **Step 2: Integrar en `base_datos.py guardar_transaccion`**

Agregar al import (línea 5–6 zona):
```python
from categorization_rules import obtener_reglas_usuario, aplicar_reglas
```

Cambiar la firma y la lógica de categoría:
```python
def guardar_transaccion(transaccion, email_id, user_id, reglas_usuario=None):
    if not user_id:
        raise ValueError("guardar_transaccion: user_id is required")

    try:
        tipo = transaccion.get('tipo', 'COMPRA')
        comercio = transaccion.get('comercio', '')

        if reglas_usuario is None:
            reglas_usuario = obtener_reglas_usuario(user_id)

        cat_regla = aplicar_reglas(comercio, reglas_usuario, CATEGORIAS_VALIDAS)
        categoria_llm = transaccion.get('categoria_llm')
        if cat_regla:
            categoria = cat_regla
        elif categoria_llm and categoria_llm in CATEGORIAS_VALIDAS:
            categoria = categoria_llm
        else:
            categoria = categorizar(comercio, tipo)
        # ... (el resto del registro y el insert se mantienen igual)
```
(Mantener el resto del cuerpo: validación de monto, armado de `registro`, insert, manejo de excepción.)

- [ ] **Step 3: Integrar en `sincronizar.py`**

Agregar al import (línea 6 zona):
```python
from categorization_rules import obtener_reglas_usuario
```

Después de armar `senders_activos` (línea ~39), agregar:
```python
    reglas_usuario = obtener_reglas_usuario(user_id)
```

Cambiar la llamada (línea ~100):
```python
        resultado = guardar_transaccion(transaccion, email_id, user_id, reglas_usuario=reglas_usuario)
```

- [ ] **Step 4: Tests en `tests/test_base_datos.py`**

En el fixture autouse `_patch_bd_categorizer`, agregar (para que el fallback lazy no toque el stub):
```python
    monkeypatch.setattr(bd, "obtener_reglas_usuario", lambda uid: [], raising=False)
```

Agregar tests:
```python
def test_regla_usuario_gana_sobre_llm():
    _mock_client.reset_mock()
    _mock_client.table.return_value.insert.return_value.execute.return_value = MagicMock()
    tx = _tx(); tx["comercio"] = "UBER TRIP 123"; tx["categoria_llm"] = "Salud"
    reglas = [{"pattern": "uber", "categoria": "Transporte"}]
    bd.guardar_transaccion(tx, "msg-r1", "user-1", reglas_usuario=reglas)
    insert_call = _mock_client.table.return_value.insert.call_args[0][0]
    assert insert_call["categoria"] == "Transporte"

def test_regla_usuario_gana_sobre_builtin():
    _mock_client.reset_mock()
    _mock_client.table.return_value.insert.return_value.execute.return_value = MagicMock()
    tx = _tx(); tx["comercio"] = "PANADERIA LA ESPIGA"
    reglas = [{"pattern": "panaderia", "categoria": "Supermercado"}]
    bd.guardar_transaccion(tx, "msg-r2", "user-1", reglas_usuario=reglas)
    insert_call = _mock_client.table.return_value.insert.call_args[0][0]
    assert insert_call["categoria"] == "Supermercado"

def test_sin_reglas_usa_comportamiento_actual():
    _mock_client.reset_mock()
    _mock_client.table.return_value.insert.return_value.execute.return_value = MagicMock()
    bd.guardar_transaccion(_tx(), "msg-r3", "user-1", reglas_usuario=[])
    insert_call = _mock_client.table.return_value.insert.call_args[0][0]
    assert insert_call["categoria"] == "Otros"  # _cat_mock.categorizar devuelve "Otros"

def test_aplicar_reglas_ignora_categoria_invalida():
    from categorization_rules import aplicar_reglas
    reglas = [{"pattern": "uber", "categoria": "NoExiste"}]
    assert aplicar_reglas("uber trip", reglas, _CATEGORIAS_VALIDAS) is None
```

- [ ] **Step 5: Correr los tests**

Run: `python -m pytest tests/test_base_datos.py -v`
Expected: todos PASS (incluyendo los nuevos y los existentes).

- [ ] **Step 6: Commit**

```bash
git add categorization_rules.py base_datos.py sincronizar.py tests/test_base_datos.py
git commit -m "feat(backend): reglas de categorización del usuario aplicadas en el sync"
```

---

## Task 9: Frontend — lib de reglas + motor combinado + hook

**Goal:** CRUD de reglas, motor `categorizarConReglas`, y hook `useCategorizationRules` (con re-aplicar).

**Files:**
- Create: `frontend/src/lib/categorizationRules.js`
- Create: `frontend/src/hooks/useCategorizationRules.js`
- Modify: `frontend/src/lib/supabase.js`
- Modify: `frontend/src/components/NuevaTransaccionModal.jsx`

**Acceptance Criteria:**
- [ ] `fetchReglas/agregarRegla/eliminarRegla` operan sobre `user_categorization_rules` con `user_id`
- [ ] `categorizarConReglas(comercio, reglas)` prioriza reglas del usuario, sino cae a `categorizarAutomatico`
- [ ] `useCategorizationRules` expone `reglas`, `agregarRegla`, `eliminarRegla`, `reaplicarReglas(transacciones)`, flags
- [ ] El alta manual usa el motor combinado

**Verify:** `cd frontend && npm run build`.

**Steps:**

- [ ] **Step 1: Crear `frontend/src/lib/categorizationRules.js`**

```js
import { supabase } from './supabase'

export async function fetchReglas() {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []
  const { data, error } = await supabase
    .from('user_categorization_rules')
    .select('id, pattern, categoria, active')
    .eq('user_id', user.id)
    .eq('active', true)
    .order('created_at', { ascending: true })
  if (error) throw error
  return data || []
}

export async function agregarRegla(pattern, categoria) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Sesión no encontrada')
  const { error } = await supabase
    .from('user_categorization_rules')
    .insert({ user_id: user.id, pattern: pattern.trim(), categoria })
  if (error) throw error
}

export async function eliminarRegla(id) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Sesión no encontrada')
  const { error } = await supabase
    .from('user_categorization_rules')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)
  if (error) throw error
}
```

- [ ] **Step 2: Agregar `categorizarConReglas` a `frontend/src/lib/supabase.js`**

Después de `categorizarAutomatico`:
```js
// Motor combinado: reglas del usuario primero (substring case-insensitive),
// sino cae al rule-based built-in.
export function categorizarConReglas(comercio, reglasUsuario = []) {
  const c = (comercio || '').toLowerCase()
  for (const r of reglasUsuario) {
    const pat = (r.pattern || '').toLowerCase()
    if (pat && c.includes(pat) && CATEGORIAS.includes(r.categoria)) return r.categoria
  }
  return categorizarAutomatico(comercio)
}
```

- [ ] **Step 3: Crear `frontend/src/hooks/useCategorizationRules.js`**

```js
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchReglas, agregarRegla, eliminarRegla } from '../lib/categorizationRules'
import { updateTransaccionesBatch, categorizarConReglas } from '../lib/supabase'
import { useToast } from './useToast'

export function useCategorizationRules() {
  const qc = useQueryClient()
  const { showToast } = useToast()

  const { data: reglas = [], isLoading } = useQuery({
    queryKey: ['categorization-rules'],
    queryFn: fetchReglas,
    staleTime: 1000 * 60 * 10,
  })

  const addMutation = useMutation({
    mutationFn: ({ pattern, categoria }) => agregarRegla(pattern, categoria),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['categorization-rules'] }); showToast('Regla agregada', 'success') },
    onError: (err) => {
      const dup = err?.code === '23505' || (err?.message || '').toLowerCase().includes('duplicate')
      showToast(dup ? 'Ya existe una regla con ese texto' : 'Error al agregar regla', 'error')
    },
  })

  const delMutation = useMutation({
    mutationFn: (id) => eliminarRegla(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['categorization-rules'] }); showToast('Regla eliminada', 'success') },
    onError: () => showToast('Error al eliminar', 'error'),
  })

  // Recategoriza las transacciones cargadas según las reglas; actualiza en lote las que cambian.
  const reapplyMutation = useMutation({
    mutationFn: async (transacciones) => {
      const grupos = {}
      for (const t of transacciones) {
        const nueva = categorizarConReglas(t.comercio, reglas)
        if (nueva && nueva !== t.categoria) (grupos[nueva] ||= []).push(t.id)
      }
      let total = 0
      for (const [categoria, ids] of Object.entries(grupos)) {
        await updateTransaccionesBatch(ids, categoria)
        total += ids.length
      }
      return total
    },
    onSuccess: (total) => {
      qc.invalidateQueries({ queryKey: ['transacciones'] })
      showToast(total ? `${total} transacciones recategorizadas` : 'Nada que cambiar', 'success')
    },
    onError: () => showToast('Error al re-aplicar', 'error'),
  })

  return {
    reglas,
    isLoading,
    agregarRegla: (pattern, categoria) => addMutation.mutate({ pattern, categoria }),
    eliminarRegla: (id) => delMutation.mutate(id),
    reaplicarReglas: (transacciones) => reapplyMutation.mutate(transacciones),
    isSaving: addMutation.isPending || delMutation.isPending,
    isReapplying: reapplyMutation.isPending,
  }
}
```

- [ ] **Step 4: Usar el motor combinado en el alta manual (`NuevaTransaccionModal.jsx`)**

Cambiar el import de `categorizarAutomatico` por `categorizarConReglas`:
```js
import { CATEGORIAS, CATEGORIA_COLORES, categorizarConReglas } from '../lib/supabase'
import { useCategorizationRules } from '../hooks/useCategorizationRules'
```
Dentro del componente, obtener las reglas:
```js
  const { reglas } = useCategorizationRules()
```
En los dos `useEffect` que auto-sugieren categoría, reemplazar `categorizarAutomatico(comercio)` por `categorizarConReglas(comercio, reglas)` (y agregar `reglas` a las deps del effect de `comercio`).

- [ ] **Step 5: Commit**

```bash
git add frontend/src/lib/categorizationRules.js frontend/src/hooks/useCategorizationRules.js frontend/src/lib/supabase.js frontend/src/components/NuevaTransaccionModal.jsx
git commit -m "feat(reglas): CRUD de reglas + motor categorizarConReglas + uso en alta manual"
```

---

## Task 10: UI de gestión de reglas + re-aplicar

**Goal:** Pantalla para listar/agregar/borrar reglas y un botón "Re-aplicar reglas"; acceso desde Categorías.

**Files:**
- Create: `frontend/src/components/ReglasCategorias.jsx`
- Modify: `frontend/src/pages/Categorias.jsx`

**Acceptance Criteria:**
- [ ] Botón "Reglas" en el header de Categorías abre la pantalla
- [ ] Se puede agregar una regla (pattern + categoría) y aparece en la lista
- [ ] Se puede borrar una regla
- [ ] "Re-aplicar reglas" recategoriza las transacciones cargadas y muestra el conteo

**Verify:** `cd frontend && npm run dev` → agregar regla, re-aplicar, verificar toast + cambios.

**Steps:**

- [ ] **Step 1: Crear `frontend/src/components/ReglasCategorias.jsx`**

```jsx
import { useState } from 'react'
import { X, Trash2, Plus, Wand2 } from 'lucide-react'
import { CATEGORIAS, CATEGORIA_COLORES } from '../lib/supabase'
import { useCategorizationRules } from '../hooks/useCategorizationRules'
import { useAllTransacciones } from '../hooks/useAllTransacciones'

export default function ReglasCategorias({ onClose }) {
  const { reglas, agregarRegla, eliminarRegla, reaplicarReglas, isSaving, isReapplying } = useCategorizationRules()
  const { transacciones } = useAllTransacciones()
  const [pattern, setPattern] = useState('')
  const [categoria, setCategoria] = useState('Otros')

  const canAdd = pattern.trim().length > 0 && !isSaving

  function handleAdd() {
    if (!canAdd) return
    agregarRegla(pattern, categoria)
    setPattern('')
  }

  return (
    <div className="fixed inset-0 z-50 bg-surface-light dark:bg-surface-dark animate-slide-in overflow-y-auto">
      {/* Header */}
      <div
        className="sticky top-0 bg-white/90 dark:bg-black/90 border-b border-ios-gray5 dark:border-surface-card-dark
                   px-4 py-3 flex items-center gap-3"
        style={{ backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' }}
      >
        <button
          onClick={onClose}
          className="w-8 h-8 flex items-center justify-center rounded-full
                     bg-ios-gray6 dark:bg-surface-card-dark2 text-black dark:text-white"
        >
          <X size={16} />
        </button>
        <h2 className="text-headline font-semibold text-black dark:text-white flex-1">Reglas de categorización</h2>
      </div>

      <div className="px-4 pt-4 max-w-md mx-auto pb-28">
        {/* Form de alta */}
        <div className="card p-4 mb-4">
          <label className="text-footnote font-semibold text-ios-gray mb-2 uppercase tracking-wide block">
            Si el comercio contiene…
          </label>
          <input
            type="text"
            value={pattern}
            onChange={e => setPattern(e.target.value)}
            placeholder="Ej: UBER, MAXIPALI..."
            className="ios-input mb-3"
          />
          <label className="text-footnote font-semibold text-ios-gray mb-2 uppercase tracking-wide block">
            …asignar categoría
          </label>
          <div className="flex flex-wrap gap-2 mb-4">
            {CATEGORIAS.map(cat => {
              const c = CATEGORIA_COLORES[cat]
              const active = categoria === cat
              return (
                <button
                  key={cat}
                  onClick={() => setCategoria(cat)}
                  className="chip font-semibold active:scale-95 transition-all"
                  style={active ? { backgroundColor: c, color: '#fff' } : { backgroundColor: c + '1A', color: c }}
                >
                  {cat}
                </button>
              )
            })}
          </div>
          <button
            onClick={handleAdd}
            disabled={!canAdd}
            className="w-full btn-primary flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Plus size={18} /> Agregar regla
          </button>
        </div>

        {/* Re-aplicar */}
        <button
          onClick={() => reaplicarReglas(transacciones)}
          disabled={isReapplying || reglas.length === 0}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-ios mb-4
                     bg-ios-gray6 dark:bg-surface-card-dark2 text-ios-blue font-semibold text-subhead
                     disabled:opacity-40 active:opacity-70 transition-opacity"
        >
          <Wand2 size={18} />
          {isReapplying ? 'Re-aplicando...' : 'Re-aplicar reglas a las existentes'}
        </button>

        {/* Lista de reglas */}
        {reglas.length === 0 ? (
          <p className="text-center text-ios-gray text-subhead py-8">Todavía no tenés reglas.</p>
        ) : (
          <div className="card overflow-hidden">
            {reglas.map((r, i) => {
              const c = CATEGORIA_COLORES[r.categoria] || '#8E8E93'
              return (
                <div key={r.id}>
                  <div className="flex items-center gap-3 px-4 py-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-subhead font-medium text-black dark:text-white truncate">"{r.pattern}"</p>
                      <span className="chip mt-1 font-semibold" style={{ backgroundColor: c + '1A', color: c }}>
                        {r.categoria}
                      </span>
                    </div>
                    <button
                      onClick={() => eliminarRegla(r.id)}
                      className="w-8 h-8 flex items-center justify-center rounded-full text-ios-red active:opacity-60"
                      aria-label="Borrar regla"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  {i < reglas.length - 1 && <div className="h-px bg-ios-gray5 dark:bg-surface-card-dark2 ml-4" />}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
```

- [ ] **Step 2: Botón "Reglas" en `frontend/src/pages/Categorias.jsx`**

Importar el componente y `useState` (ya importado). Agregar import:
```js
import ReglasCategorias from '../components/ReglasCategorias'
```
En el componente `Categorias`, agregar estado:
```js
const [showReglas, setShowReglas] = useState(false)
```
En el header (el `<div className="pt-safe-header ...">`), envolver el título en un flex y agregar el botón:
```jsx
<div className="pt-safe-header px-4 pb-3 max-w-md mx-auto flex items-end justify-between">
  <div>
    <h1 className="text-title2 font-bold text-black dark:text-white leading-none">Categorías</h1>
    <p className="text-caption1 text-ios-gray mt-1 capitalize">{getNombreMes(mes)}</p>
  </div>
  <button
    onClick={() => setShowReglas(true)}
    className="text-subhead font-semibold text-ios-blue"
  >
    Reglas
  </button>
</div>
```
Antes del cierre del div raíz, renderizar:
```jsx
{showReglas && <ReglasCategorias onClose={() => setShowReglas(false)} />}
```

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/ReglasCategorias.jsx frontend/src/pages/Categorias.jsx
git commit -m "feat(reglas): UI de gestión de reglas + re-aplicar, acceso desde Categorías"
```

- [ ] **Step 4: Build + deploy**

```bash
cd frontend && npm run build   # sin errores
```
Deploy: `git push` (backend → Render) y `git push origin master:main --force` (frontend → Vercel).

---

## Dependencias entre tareas

```
Task 1 (caché) ──┬──► Task 2 (lista) ──► Task 5 (edit fn) ──► Task 6 (modal editor)
                 ├──► Task 3 (dashboard)
                 └──► Task 4 (categorías)

Task 7 (migración) ──┬──► Task 8 (backend reglas)
                     └──► Task 9 (frontend reglas) ──► Task 10 (UI reglas)
                                  Task 1 ───────────────┘ (re-aplicar usa la caché)
```

- Área 1 (1→2,3,4) primero; Área 3 (5→6) depende de 1 y 2; Área 2 (7→8; 7→9→10) en paralelo, con 10 dependiendo también de 1.
