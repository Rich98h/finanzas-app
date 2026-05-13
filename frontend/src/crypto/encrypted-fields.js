import { encrypt, decrypt } from './aead.js'

// Converts a Uint8Array to a base64 string for safe storage in text DB columns.
function toBase64(bytes) {
  return btoa(String.fromCharCode(...bytes))
}

// Converts a base64 string back to a Uint8Array.
function fromBase64(b64) {
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0))
}

// Encrypts a single field value and returns base64-encoded { cipher, nonce }
// ready to be stored in Supabase.
export async function encryptField(key, value) {
  const { cipher, nonce } = await encrypt(key, String(value))
  return { cipher: toBase64(cipher), nonce: toBase64(nonce) }
}

// Decrypts a single field stored as base64 { cipher, nonce } back to a string.
export async function decryptField(key, cipher, nonce) {
  return decrypt(key, fromBase64(cipher), fromBase64(nonce))
}

// Encrypts the three sensitive transaction fields (monto, comercio, tarjeta)
// and returns an object ready to spread into a Supabase insert/update.
export async function encryptTransaction(key, { monto, comercio, tarjeta }) {
  const [m, c, t] = await Promise.all([
    encryptField(key, monto),
    encryptField(key, comercio),
    encryptField(key, tarjeta),
  ])
  return {
    monto_cipher:    m.cipher,
    monto_nonce:     m.nonce,
    comercio_cipher: c.cipher,
    comercio_nonce:  c.nonce,
    tarjeta_cipher:  t.cipher,
    tarjeta_nonce:   t.nonce,
  }
}

// Decrypts the three encrypted fields of a transaction row from Supabase.
export async function decryptTransaction(key, row) {
  const [monto, comercio, tarjeta] = await Promise.all([
    decryptField(key, row.monto_cipher, row.monto_nonce),
    decryptField(key, row.comercio_cipher, row.comercio_nonce),
    decryptField(key, row.tarjeta_cipher, row.tarjeta_nonce),
  ])
  return { ...row, monto: parseFloat(monto), comercio, tarjeta }
}
