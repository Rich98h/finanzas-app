// AES-256-GCM via Web Crypto API.
// Cada cifrado usa un nonce aleatorio de 12 bytes (recomendado para GCM).
// El tag de autenticación (16 bytes) va concatenado al ciphertext por Web Crypto.

import { randomBytes, strToBytes, bytesToStr } from './encoding.js'

const NONCE_LEN = 12

export async function encryptBytes(key, plaintext) {
  const nonce = randomBytes(NONCE_LEN)
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce },
    key,
    plaintext
  )
  return { cipher: new Uint8Array(cipher), nonce }
}

export async function decryptBytes(key, cipher, nonce) {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: nonce },
    key,
    cipher
  )
  return new Uint8Array(plain)
}

export async function encryptString(key, str) {
  if (str === null || str === undefined) return { cipher: null, nonce: null }
  return encryptBytes(key, strToBytes(String(str)))
}

export async function decryptString(key, cipher, nonce) {
  if (!cipher || !nonce) return null
  const bytes = await decryptBytes(key, cipher, nonce)
  return bytesToStr(bytes)
}

// Genera una data_key (AES-256) lista para usar con Web Crypto.
// extractable=true porque necesitamos exportarla para cifrarla con master_key.
export async function generateDataKey() {
  return crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  )
}

export async function exportRawKey(key) {
  const raw = await crypto.subtle.exportKey('raw', key)
  return new Uint8Array(raw)
}

export async function importRawKey(rawBytes, extractable = false) {
  return crypto.subtle.importKey(
    'raw',
    rawBytes,
    { name: 'AES-GCM' },
    extractable,
    ['encrypt', 'decrypt']
  )
}
