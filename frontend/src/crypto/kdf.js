// Derivación de master_key desde password usando Argon2id.
// Usa @noble/hashes/argon2 (puro JS, sin WASM, funciona en iOS PWA Safari).
//
// Parámetros por default: m=64MiB, t=3, p=1 → ~500ms en iPhone moderno.
// Ajustar si se necesita más resistencia (m=128MiB) o menos latencia.

import { argon2id } from '@noble/hashes/argon2'
import { strToBytes } from './encoding.js'

export const DEFAULT_KDF_PARAMS = {
  m: 65536, // 64 MiB
  t: 3,
  p: 1,
}

export const KDF_ALGO = 'argon2id'

const KEY_LEN = 32 // 256-bit master key para AES-256-GCM

export async function deriveKey(password, salt, params = DEFAULT_KDF_PARAMS) {
  if (!password || password.length < 8) {
    throw new Error('Password debe tener al menos 8 caracteres')
  }
  if (!(salt instanceof Uint8Array) || salt.length < 16) {
    throw new Error('Salt inválido (mínimo 16 bytes)')
  }

  const passBytes = strToBytes(password)
  const raw = argon2id(passBytes, salt, {
    m: params.m,
    t: params.t,
    p: params.p,
    dkLen: KEY_LEN,
  })

  // Importamos como CryptoKey no extraíble para usar con Web Crypto AES-GCM.
  return crypto.subtle.importKey(
    'raw',
    raw,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  )
}
