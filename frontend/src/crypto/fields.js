// Helpers para cifrar/descifrar campos de transacciones de forma uniforme.
//
// Convención al serializar a Supabase:
//   - cipher → bytea
//   - nonce  → bytea
// Postgres devuelve bytea como string hex (`\xabcd...`) por default cuando
// se consulta via PostgREST. Convertimos hex → Uint8Array al leer.

import { encryptString, decryptString } from './aead.js'

// Convierte un valor a bytea-hex listo para insertar via PostgREST.
// Supabase JS espera strings hex prefijados con \x para columnas bytea.
export function bytesToPgHex(bytes) {
  if (!bytes) return null
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let hex = '\\x'
  for (let i = 0; i < arr.length; i++) {
    hex += arr[i].toString(16).padStart(2, '0')
  }
  return hex
}

// Convierte el valor que devuelve PostgREST para una columna bytea.
// Puede venir como:
//   - string hex con prefijo "\x..."
//   - Uint8Array (poco común)
//   - null
export function pgValueToBytes(value) {
  if (!value) return null
  if (value instanceof Uint8Array) return value
  if (typeof value === 'string') {
    const hex = value.startsWith('\\x') ? value.slice(2) : value
    const len = hex.length / 2
    const out = new Uint8Array(len)
    for (let i = 0; i < len; i++) {
      out[i] = parseInt(hex.substr(i * 2, 2), 16)
    }
    return out
  }
  // Algunos drivers devuelven {type: 'Buffer', data: [...]}.
  if (value.data && Array.isArray(value.data)) {
    return new Uint8Array(value.data)
  }
  return null
}

export async function encryptField(key, plaintext) {
  if (plaintext === null || plaintext === undefined || plaintext === '') {
    return { cipher: null, nonce: null }
  }
  const { cipher, nonce } = await encryptString(key, String(plaintext))
  return {
    cipher: bytesToPgHex(cipher),
    nonce: bytesToPgHex(nonce),
  }
}

export async function decryptField(key, cipherPg, noncePg) {
  const cipher = pgValueToBytes(cipherPg)
  const nonce = pgValueToBytes(noncePg)
  if (!cipher || !nonce) return null
  try {
    return await decryptString(key, cipher, nonce)
  } catch {
    return null // tag verification failed → datos corruptos o key incorrecta
  }
}
