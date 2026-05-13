// AES-256-GCM authenticated encryption via the browser's native Web Crypto API.
// GCM mode both encrypts and authenticates — any tampering with the ciphertext
// causes decryption to throw, so we don't need a separate MAC step.

// Encrypts a string and returns { cipher: Uint8Array, nonce: Uint8Array }.
// A fresh random 12-byte nonce is generated for every single encryption —
// reusing a nonce with the same key would be catastrophic for GCM security.
export async function encrypt(key, plaintext) {
  const nonce = crypto.getRandomValues(new Uint8Array(12))
  const encoded = new TextEncoder().encode(plaintext)
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, encoded)
  return { cipher: new Uint8Array(cipherBuf), nonce }
}

// Decrypts a { cipher, nonce } pair back into a plaintext string.
// Throws if the key is wrong or the data was tampered with.
export async function decrypt(key, cipher, nonce) {
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, cipher)
  return new TextDecoder().decode(plainBuf)
}

// Encrypts raw bytes (e.g. a master key) — same as encrypt() but input/output are Uint8Array.
export async function encryptBytes(key, bytes) {
  const nonce = crypto.getRandomValues(new Uint8Array(12))
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, bytes)
  return { cipher: new Uint8Array(cipherBuf), nonce }
}

// Decrypts raw bytes encrypted with encryptBytes().
export async function decryptBytes(key, cipher, nonce) {
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, cipher)
  return new Uint8Array(plainBuf)
}
