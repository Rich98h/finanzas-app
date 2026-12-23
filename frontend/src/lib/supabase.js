import { createClient } from '@supabase/supabase-js'
import { encryptField, encryptTransaction, decryptTransaction } from '../crypto/encrypted-fields.js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_KEY

export const supabase = createClient(supabaseUrl, supabaseKey)

// ─── Categorías disponibles ───────────────────────────────────────────────
export const CATEGORIAS = [
  'Transporte', 'Alimentación', 'Supermercado', 'Entretenimiento',
  'Salud', 'Educación', 'Servicios', 'Ropa', 'Tecnología',
  'Transferencias', 'Ingresos', 'Otros'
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

// ─── Reglas de categorización automática ─────────────────────────────────
const REGLAS = [
  { palabras: ['UBER', 'DLC', 'UBR'], categoria: 'Transporte' },
  { palabras: ['UBER EATS', 'MCDONALD', 'BURGER KING', 'SUBWAY', 'RESTAURANTE',
    'CAFETERIA', 'SUSHI', 'ROSTI', 'OLIVE GARDEN', 'KIMCHIS', 'FRITOS',
    'HELADERIA', 'PANADERIA', 'EMPANADAS', 'OASIS', 'GALLO ROJO', 'CAFE',
    'OCTOBER SIX'], categoria: 'Alimentación' },
  { palabras: ['MAXIPALI', 'WALMART', 'PRICE SMART', 'AUTOMERCADO', 'SUPERMERCADO',
    'SUPER BRAYKA', 'PANTERD', 'MULTIMERCADO', 'COTOFRUT', 'FRUTERIA'], categoria: 'Supermercado' },
  { palabras: ['SPOTIFY', 'NETFLIX', 'CINEMARK', 'NOVA CINEMAS', 'TWITCH', 'STEAM',
    'DISCORD', 'PUBLITICKETS', 'SALA GARBO', 'ROSSO CLUB'], categoria: 'Entretenimiento' },
  { palabras: ['MEDISMART', 'FARMACIA', 'CLINICA', 'HOSPITAL'], categoria: 'Salud' },
  { palabras: ['UAM', 'WEBCHECKOUT UCR', 'LIBRERIA'], categoria: 'Educación' },
  { palabras: ['KOLBI', 'TIGO', 'VINDI', 'CNFL', 'INTERNET'], categoria: 'Servicios' },
  { palabras: ['PULL Y BEAR', 'HYM', 'ZARA', 'MOI', 'MINISO', 'BEST BRANDS',
    'DECATHLON', 'RECKLESS'], categoria: 'Ropa' },
  { palabras: ['GOOGLE', 'OPENAI', 'CANVA', 'ONVO', 'DELTA SMART'], categoria: 'Tecnología' },
  { palabras: ['SINPE', 'DEPOSITO', 'TRANSFERENCIA'], categoria: 'Transferencias' },
]

export function categorizarAutomatico(comercio) {
  const upper = (comercio || '').toUpperCase()
  for (const regla of REGLAS) {
    if (regla.palabras.some(p => upper.includes(p))) {
      return regla.categoria
    }
  }
  return 'Otros'
}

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

// ─── Tipo de cambio (Hacienda) ────────────────────────────────────────────
// Solo se usa mientras carga la API o si falla.
export const TC_RESPALDO = 520

export async function getTipoCambio() {
  try {
    const res = await fetch('https://api.hacienda.go.cr/indicadores/tc')
    if (!res.ok) throw new Error('Error BCCR')
    const data = await res.json()
    const valor = parseFloat(data?.dolar?.venta?.valor)
    if (!(valor > 0)) throw new Error('Respuesta de tipo de cambio inesperada')
    return valor
  } catch (e) {
    console.error('[tipoCambio] usando respaldo:', e)
    return TC_RESPALDO
  }
}

// ─── Parser de fechas (soporta DD/MM/YYYY y "Abr 11, 2026, 20:29") ────────
const MESES_ES = {
  Ene: 0, Feb: 1, Mar: 2, Abr: 3, May: 4, Jun: 5,
  Jul: 6, Ago: 7, Sep: 8, Oct: 9, Nov: 10, Dic: 11,
}

export function parseFecha(fechaStr) {
  if (!fechaStr) return null

  // Formato DD/MM/YYYY (BCR, CrediSiman)
  const dmyMatch = fechaStr.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch
    return new Date(parseInt(y), parseInt(m) - 1, parseInt(d))
  }

  // Formato "Abr 11, 2026, 20:29" (BAC)
  const bacMatch = fechaStr.match(/^([A-Za-záéíóú]+)\s+(\d{1,2}),\s+(\d{4})/)
  if (bacMatch) {
    const [, mesStr, d, y] = bacMatch
    const mesKey = mesStr.charAt(0).toUpperCase() + mesStr.slice(1, 3).toLowerCase()
    const mes = MESES_ES[mesKey]
    if (mes !== undefined) {
      return new Date(parseInt(y), mes, parseInt(d))
    }
  }

  // Fallback: intentar parseo nativo
  const d = new Date(fechaStr)
  return isNaN(d.getTime()) ? null : d
}

// ─── Queries Supabase ─────────────────────────────────────────────────────
export async function fetchTransacciones({ mes, banco, moneda, tipo, categoria, busqueda } = {}, masterKey = null) {
  let q = supabase
    .from('transacciones')
    .select([
      'id', 'banco', 'moneda', 'fecha', 'tipo', 'estado', 'categoria',
      'creado_en', 'user_id',
      'monto_cipher', 'monto_nonce',
      'comercio_cipher', 'comercio_nonce',
      'tarjeta_cipher', 'tarjeta_nonce',
    ].join(','))
    .order('creado_en', { ascending: false })
    .limit(10000)

  if (banco)     q = q.eq('banco', banco)
  if (moneda)    q = q.eq('moneda', moneda)
  if (tipo)      q = q.eq('tipo', tipo)
  if (categoria) q = q.eq('categoria', categoria)

  const { data, error } = await q
  if (error) throw error

  let rows = data || []

  // Decrypt sensitive fields using the in-memory master key
  if (masterKey) {
    rows = await Promise.all(
      rows.map(row => {
        const fullyEncrypted = row.monto_cipher && row.comercio_cipher && row.tarjeta_cipher
        return fullyEncrypted ? decryptTransaction(masterKey, row) : row
      })
    )
  }

  // Client-side search on decrypted comercio (replaces DB-level ilike)
  if (busqueda) {
    const term = busqueda.toLowerCase()
    rows = rows.filter(r => (r.comercio || '').toLowerCase().includes(term))
  }

  // Client-side month filter (fecha stored as formatted text, not a DB date)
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

export async function fetchTransaccionesMes(mesStr, masterKey = null) {
  return fetchTransacciones({ mes: mesStr }, masterKey)
}

// Actualiza la categoría de varias transacciones a la vez.
// Útil para limpiar transacciones sin categorizar en lote.
export async function updateTransaccionesBatch(ids, categoria) {
  if (!ids || ids.length === 0) return []
  const { data: { user }, error: authErr } = await supabase.auth.getUser()
  if (authErr || !user) throw new Error('Sesión no encontrada')
  const { data, error } = await supabase
    .from('transacciones')
    .update({ categoria })
    .in('id', ids)
    .eq('user_id', user.id)
    .select()
  if (error) throw error
  return data
}


export async function fetchBancos() {
  const { data, error } = await supabase
    .from('transacciones')
    .select('banco')
    .limit(10000)
  if (error) throw error
  return [...new Set((data || []).map(r => r.banco).filter(Boolean))].sort()
}

export async function encryptPendingRows(masterKey) {
  if (!masterKey) return 0
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return 0

  const { data: rows, error } = await supabase
    .from('transacciones')
    .select('id, monto, comercio, tarjeta')
    .eq('user_id', user.id)
    .is('monto_cipher', null)
    .limit(500)

  if (error || !rows?.length) return 0

  let count = 0
  for (const row of rows) {
    // Skip rows where plaintext is already gone (already encrypted or empty)
    if (row.monto == null && row.comercio == null && row.tarjeta == null) continue
    try {
      const encrypted = await encryptTransaction(masterKey, {
        monto:    row.monto    ?? 0,
        comercio: row.comercio ?? '',
        tarjeta:  row.tarjeta  ?? '',
      })
      await supabase
        .from('transacciones')
        .update({ ...encrypted, monto: null, comercio: null, tarjeta: null })
        .eq('id', row.id)
      count++
    } catch (e) {
      console.error('[encryptPendingRows] failed on row', row.id, e)
    }
  }
  return count
}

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

export async function actualizarTransaccionCompleta(id, campos, masterKey) {
  const { monto, moneda, comercio, categoria, fecha, tipo, excluido } = campos
  if (!masterKey) throw new Error('App bloqueada — desbloqueá para editar')
  if (!Number.isFinite(monto) || monto <= 0 || monto >= 1e9) throw new Error('Monto inválido')
  if (!comercio?.trim()) throw new Error('El comercio es requerido')

  const { data: { user }, error: authErr } = await supabase.auth.getUser()
  if (authErr || !user) throw new Error('Sesión no encontrada')

  const [m, c] = await Promise.all([
    encryptField(masterKey, monto),
    encryptField(masterKey, comercio.trim()),
  ])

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

export async function deleteTransaccion(id) {
  const { data: { user }, error: authErr } = await supabase.auth.getUser()
  if (authErr || !user) throw new Error('Sesión no encontrada')
  const { error } = await supabase
    .from('transacciones')
    .delete()
    .eq('id', id)
    .eq('user_id', user.id)
  if (error) throw error
}
