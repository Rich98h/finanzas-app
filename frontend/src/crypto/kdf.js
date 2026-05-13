import { argon2id } from 'hash-wasm'

// Generates a random 32-byte master key (generated once at signup, never re-derived).
export function generateMasterKeyBytes() {
  return crypto.getRandomValues(new Uint8Array(32))
}

// Imports raw bytes as a non-extractable AES-GCM CryptoKey for data encryption.
export async function importMasterKey(bytes) {
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

// Argon2id parameters — OWASP recommended minimums.
// m=64MB makes brute-force attacks expensive even on GPUs.
const ARGON2_PARAMS = {
  parallelism: 1,
  iterations: 3,
  memorySize: 65536, // 64 MB
  hashLength: 32,    // 256-bit output key
  outputType: 'binary',
}

// Generates a random 16-byte salt. Each user gets a unique salt so that
// two users with the same password produce completely different keys.
export function generateSalt() {
  return crypto.getRandomValues(new Uint8Array(16))
}

// Derives a 256-bit key from a password + salt using Argon2id.
// Falls back to PBKDF2 (native Web Crypto) if Argon2id WASM fails on Safari iOS.
export async function deriveKey(password, salt) {
  try {
    const keyBytes = await argon2id({ password, salt, ...ARGON2_PARAMS })
    return await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
  } catch {
    return derivKeyPbkdf2(password, salt)
  }
}

// PBKDF2 fallback — uses 600,000 iterations per OWASP 2023 guidance.
async function derivKeyPbkdf2(password, salt) {
  const enc = new TextEncoder()
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600_000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}
