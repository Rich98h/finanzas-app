// HMAC-SHA256 para derivar email_id_hash determinístico por usuario.
// Mismo email_id + misma data_key → mismo hash → permite detección de duplicados
// sin revelar el message_id real de Gmail al servidor.

import { exportRawKey } from './aead.js'
import { bytesToBase64, strToBytes } from './encoding.js'

export async function hmacEmailId(dataKey, emailId) {
  // Derivamos una sub-key dedicada a HMAC desde la data_key.
  // Usamos un dominio fijo "email-id-hmac" para que no colisione con otros usos.
  const raw = await exportRawKey(dataKey)
  const hmacKey = await crypto.subtle.importKey(
    'raw',
    raw,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )

  const domain = strToBytes('email-id-hmac:' + emailId)
  const sig = await crypto.subtle.sign('HMAC', hmacKey, domain)
  // Truncamos a 16 bytes (128 bits) — suficiente contra colisiones.
  return bytesToBase64(new Uint8Array(sig).slice(0, 16))
}
