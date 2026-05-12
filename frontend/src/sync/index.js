// Orquestador de sincronización.
//
// Flujo (corre 100% en el cliente):
//   1. Para cada banco en BANCOS:
//      a. Listar message_ids vía Gmail API desde `since`.
//      b. Para cada id, computar email_id_hash (HMAC con data_key).
//      c. Consultar Supabase qué hashes ya existen para este user.
//      d. Para los nuevos: bajar message_full, parsear, categorizar.
//      e. Cifrar campos sensibles, insertar en `transacciones`.
//
// Throttle: el llamador debe asegurarse de no invocar sync() más de 1× cada 60s.

import { supabase } from '../lib/supabase.js'
import { BANCOS, parsearEmail } from '../parsers/index.js'
import { listMessageIds, getMessage } from '../lib/gmail.js'
import { hmacEmailId } from '../crypto/hmac.js'
import { encryptField } from '../crypto/fields.js'
import { categorizar } from '../lib/categorizador.js'

const LOOKBACK_DAYS = 7

function formatGmailDate(d) {
  const yyyy = d.getFullYear()
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${yyyy}/${mm}/${dd}`
}

async function getSinceDate(userId) {
  // Buscamos la transacción más reciente para este usuario y retrocedemos LOOKBACK_DAYS.
  const { data } = await supabase
    .from('transacciones')
    .select('creado_en')
    .eq('user_id', userId)
    .order('creado_en', { ascending: false })
    .limit(1)
  if (data && data[0]?.creado_en) {
    const last = new Date(data[0].creado_en)
    last.setDate(last.getDate() - LOOKBACK_DAYS)
    return last
  }
  // Sin transacciones previas → desde inicio del año pasado.
  const now = new Date()
  return new Date(now.getFullYear() - 1, 0, 1)
}

async function existingHashesFor(userId, hashes) {
  if (hashes.length === 0) return new Set()
  // Chunk a 100 por query para no romper URL length.
  const found = new Set()
  for (let i = 0; i < hashes.length; i += 100) {
    const chunk = hashes.slice(i, i + 100)
    const { data, error } = await supabase
      .from('transacciones')
      .select('email_id_hash')
      .eq('user_id', userId)
      .in('email_id_hash', chunk)
    if (error) throw error
    for (const row of data || []) found.add(row.email_id_hash)
  }
  return found
}

async function buildRow({ userId, dataKey, banco, parsed, emailIdHash }) {
  const categoria = categorizar(parsed.comercio, parsed.tipo)
  const [montoEnc, comercioEnc, tarjetaEnc] = await Promise.all([
    encryptField(dataKey, parsed.monto),
    encryptField(dataKey, parsed.comercio),
    encryptField(dataKey, parsed.tarjeta),
  ])
  return {
    user_id: userId,
    banco,
    moneda: parsed.moneda,
    fecha: parsed.fecha,
    tipo: parsed.tipo,
    estado: parsed.estado || null,
    categoria,
    email_id_hash: emailIdHash,
    monto_cipher: montoEnc.cipher,
    monto_nonce: montoEnc.nonce,
    comercio_cipher: comercioEnc.cipher,
    comercio_nonce: comercioEnc.nonce,
    tarjeta_cipher: tarjetaEnc.cipher,
    tarjeta_nonce: tarjetaEnc.nonce,
  }
}

export async function sincronizar({ userId, dataKey, onProgress } = {}) {
  if (!userId) throw new Error('userId requerido')
  if (!dataKey) throw new Error('dataKey requerido (sesión locked)')

  const since = await getSinceDate(userId)
  const sinceStr = formatGmailDate(since)

  const stats = { guardados: 0, duplicados: 0, errores: 0, ignorados: 0 }

  for (const [banco, { remitente }] of Object.entries(BANCOS)) {
    onProgress?.({ banco, fase: 'listing', sinceStr })
    let ids
    try {
      ids = await listMessageIds(`from:${remitente} after:${sinceStr}`)
    } catch (e) {
      stats.errores++
      onProgress?.({ banco, fase: 'error', error: e.message })
      continue
    }

    // Hash de cada id para detectar duplicados antes de bajar el contenido.
    const hashes = await Promise.all(ids.map(id => hmacEmailId(dataKey, id)))
    const existing = await existingHashesFor(userId, hashes)

    for (let i = 0; i < ids.length; i++) {
      const id = ids[i]
      const hash = hashes[i]
      if (existing.has(hash)) {
        stats.duplicados++
        continue
      }
      try {
        const msg = await getMessage(id)
        const parsed = parsearEmail(banco, msg)
        if (!parsed) {
          stats.ignorados++
          continue
        }
        if (parsed.comercio === 'N/A' && parsed.monto === 'N/A') {
          stats.errores++
          continue
        }
        const row = await buildRow({ userId, dataKey, banco, parsed, emailIdHash: hash })
        const { error } = await supabase.from('transacciones').insert(row)
        if (error) {
          // 23505 = unique_violation → carrera de duplicados, contamos como duplicado.
          if (error.code === '23505') stats.duplicados++
          else { stats.errores++; console.error('insert', error) }
        } else {
          stats.guardados++
        }
      } catch (e) {
        stats.errores++
        console.error(`[${banco}] ${id}`, e)
      }
    }
    onProgress?.({ banco, fase: 'done', stats: { ...stats } })
  }

  // Marcar last_sync_at en gmail_credentials.
  await supabase
    .from('gmail_credentials')
    .upsert({ user_id: userId, last_sync_at: new Date().toISOString() }, { onConflict: 'user_id' })

  return stats
}

// Throttle simple — un solo sync activo por sesión.
let lastRun = 0
let inflight = null
const THROTTLE_MS = 60_000

export async function sincronizarThrottled(opts) {
  if (inflight) return inflight
  const now = Date.now()
  if (now - lastRun < THROTTLE_MS) {
    return { skipped: true, reason: 'throttled', lastRun }
  }
  inflight = (async () => {
    try {
      const r = await sincronizar(opts)
      lastRun = Date.now()
      return r
    } finally {
      inflight = null
    }
  })()
  return inflight
}
