import { createClient } from '@supabase/supabase-js'
import { decryptField, encryptField } from '../crypto/fields.js'
import { categorizar } from './categorizador.js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_KEY

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
})

// ─── Categorías disponibles ───────────────────────────────────────────────
export const CATEGORIAS = [
  'Transporte', 'Alimentación', 'Supermercado', 'Entretenimiento',
  'Salud', 'Educación', 'Servicios', 'Ropa', 'Tecnología',
  'Transferencias', 'Ingresos', 'Otros',
]

export const CATEGORIA_COLORES = {
  Transporte: '#3B82F6',
  Alimentación: '#F97316',
  Supermercado: '#22C55E',
  Entretenimiento: '#A855F7',
  Salud: '#EF4444',
  Educación: '#06B6D4',
  Servicios: '#F59E0B',
  Ropa: '#EC4899',
  Tecnología: '#6366F1',
  Transferencias: '#14B8A6',
  Ingresos: '#84CC16',
  Otros: '#9CA3AF',
}

export { categorizar as categorizarAutomatico }

// ─── Tipo de cambio BCCR ──────────────────────────────────────────────────
export async function getTipoCambio() {
  try {
    const res = await fetch('https://api.hacienda.go.cr/indicadores/tc')
    if (!res.ok) throw new Error('Error BCCR')
    const data = await res.json()
    return parseFloat(data?.venta?.valor || data?.compra?.valor || 520)
  } catch {
    return 520
  }
}

// ─── Parser de fechas ─────────────────────────────────────────────────────
const MESES_ES = {
  Ene: 0, Feb: 1, Mar: 2, Abr: 3, May: 4, Jun: 5,
  Jul: 6, Ago: 7, Sep: 8, Oct: 9, Nov: 10, Dic: 11,
}

export function parseFecha(fechaStr) {
  if (!fechaStr) return null

  const dmyMatch = fechaStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch
    return new Date(parseInt(y), parseInt(m) - 1, parseInt(d))
  }

  const bacMatch = fechaStr.match(/^([A-Za-záéíóú]+)\s+(\d{1,2}),\s+(\d{4})/)
  if (bacMatch) {
    const [, mesStr, d, y] = bacMatch
    const mesKey = mesStr.charAt(0).toUpperCase() + mesStr.slice(1, 3).toLowerCase()
    const mes = MESES_ES[mesKey]
    if (mes !== undefined) return new Date(parseInt(y), mes, parseInt(d))
  }

  const d = new Date(fechaStr)
  return isNaN(d.getTime()) ? null : d
}

// ─── Descifrado de filas ──────────────────────────────────────────────────
async function decryptRow(row, dataKey) {
  if (!row) return row
  const [monto, comercio, tarjeta] = await Promise.all([
    decryptField(dataKey, row.monto_cipher, row.monto_nonce),
    decryptField(dataKey, row.comercio_cipher, row.comercio_nonce),
    decryptField(dataKey, row.tarjeta_cipher, row.tarjeta_nonce),
  ])
  return {
    ...row,
    monto: monto ?? 'N/A',
    comercio: comercio ?? 'N/A',
    tarjeta: tarjeta ?? 'N/A',
  }
}

export async function decryptRows(rows, dataKey) {
  if (!rows || rows.length === 0) return []
  if (!dataKey) throw new Error('No hay data_key — sesión locked')
  return Promise.all(rows.map(r => decryptRow(r, dataKey)))
}

// ─── Queries ──────────────────────────────────────────────────────────────
export async function fetchTransacciones({ mes, banco, moneda, tipo, categoria, busqueda, dataKey, userId } = {}) {
  if (!userId) throw new Error('userId requerido')
  if (!dataKey) throw new Error('dataKey requerido')

  let q = supabase
    .from('transacciones')
    .select('*')
    .eq('user_id', userId)
    .order('creado_en', { ascending: false })
    .limit(10000)

  if (banco) q = q.eq('banco', banco)
  if (moneda) q = q.eq('moneda', moneda)
  if (tipo) q = q.eq('tipo', tipo)
  if (categoria) q = q.eq('categoria', categoria)
  // `busqueda` ya no puede correr en DB (comercio está cifrado) — filtramos en cliente abajo.

  const { data, error } = await q
  if (error) throw error

  let rows = await decryptRows(data || [], dataKey)

  if (busqueda) {
    const needle = busqueda.toLowerCase()
    rows = rows.filter(r => (r.comercio || '').toLowerCase().includes(needle))
  }

  if (mes) {
    const [year, month] = mes.split('-').map(Number)
    rows = rows.filter(row => {
      const d = parseFecha(row.fecha)
      if (!d) return false
      return d.getFullYear() === year && d.getMonth() + 1 === month
    })
  }

  rows.sort((a, b) => {
    const da = parseFecha(a.fecha)
    const db = parseFecha(b.fecha)
    if (!da && !db) return 0
    if (!da) return 1
    if (!db) return -1
    return db - da
  })

  return rows
}

export async function fetchTransaccionesMes(mesStr, opts = {}) {
  return fetchTransacciones({ ...opts, mes: mesStr })
}

export async function updateTransaccion(id, campos, dataKey) {
  // Si vienen campos sensibles (monto/comercio/tarjeta), cifrarlos primero.
  const patch = {}
  if ('categoria' in campos) patch.categoria = campos.categoria
  if ('banco' in campos) patch.banco = campos.banco
  if ('moneda' in campos) patch.moneda = campos.moneda
  if ('fecha' in campos) patch.fecha = campos.fecha
  if ('tipo' in campos) patch.tipo = campos.tipo
  if ('estado' in campos) patch.estado = campos.estado

  if ('monto' in campos) {
    if (!dataKey) throw new Error('dataKey requerido para editar monto')
    const enc = await encryptField(dataKey, campos.monto)
    patch.monto_cipher = enc.cipher
    patch.monto_nonce = enc.nonce
  }
  if ('comercio' in campos) {
    if (!dataKey) throw new Error('dataKey requerido para editar comercio')
    const enc = await encryptField(dataKey, campos.comercio)
    patch.comercio_cipher = enc.cipher
    patch.comercio_nonce = enc.nonce
  }
  if ('tarjeta' in campos) {
    if (!dataKey) throw new Error('dataKey requerido para editar tarjeta')
    const enc = await encryptField(dataKey, campos.tarjeta)
    patch.tarjeta_cipher = enc.cipher
    patch.tarjeta_nonce = enc.nonce
  }

  const { data, error } = await supabase
    .from('transacciones')
    .update(patch)
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  if (dataKey) return decryptRow(data, dataKey)
  return data
}

export async function updateTransaccionesBatch(ids, categoria) {
  if (!ids || ids.length === 0) return []
  const { data, error } = await supabase
    .from('transacciones')
    .update({ categoria })
    .in('id', ids)
    .select()
  if (error) throw error
  return data
}

// Recategoriza filas marcadas como 'Sin categoría' u 'Otros' descifrando el comercio.
export async function categorizarTodas({ userId, dataKey }) {
  if (!userId || !dataKey) throw new Error('userId y dataKey requeridos')
  const { data, error } = await supabase
    .from('transacciones')
    .select('id, comercio_cipher, comercio_nonce, tipo')
    .eq('user_id', userId)
    .in('categoria', ['Sin categoría', 'Otros'])
    .limit(10000)
  if (error) throw error
  if (!data || data.length === 0) return 0

  let n = 0
  for (const tx of data) {
    const comercio = await decryptField(dataKey, tx.comercio_cipher, tx.comercio_nonce)
    const nueva = categorizar(comercio, tx.tipo)
    if (nueva === 'Otros') continue
    const { error: e } = await supabase
      .from('transacciones')
      .update({ categoria: nueva })
      .eq('id', tx.id)
    if (!e) n++
  }
  return n
}

export async function fetchBancos(userId) {
  if (!userId) throw new Error('userId requerido')
  const { data, error } = await supabase
    .from('transacciones')
    .select('banco')
    .eq('user_id', userId)
    .limit(10000)
  if (error) throw error
  return [...new Set((data || []).map(r => r.banco).filter(Boolean))].sort()
}
