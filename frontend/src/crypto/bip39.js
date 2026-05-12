// Frase de recuperación BIP39 (12 palabras) que cifra una segunda copia
// de la data_key. Si el usuario olvida el password, puede recuperar acceso
// ingresando la frase.

import { generateMnemonic, mnemonicToSeed, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english'
import { exportRawKey, importRawKey, encryptBytes, decryptBytes } from './aead.js'
import { randomBytes } from './encoding.js'

export function generatePhrase() {
  // 128 bits de entropía = 12 palabras
  return generateMnemonic(wordlist, 128)
}

export function isValidPhrase(phrase) {
  return validateMnemonic((phrase || '').trim().toLowerCase(), wordlist)
}

async function deriveKeyFromPhrase(phrase, salt) {
  // mnemonicToSeed corre PBKDF2 internamente (2048 rounds HMAC-SHA512).
  const seed = await mnemonicToSeed(phrase.trim().toLowerCase())
  // Tomamos 32 bytes y los mezclamos con un salt extra del usuario.
  const baseKey = await crypto.subtle.importKey(
    'raw',
    seed,
    'HKDF',
    false,
    ['deriveBits']
  )
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt,
      info: new TextEncoder().encode('recovery-data-key-wrap'),
    },
    baseKey,
    256
  )
  return importRawKey(new Uint8Array(derived))
}

export async function encryptDataKeyWithPhrase(dataKey, phrase) {
  const salt = randomBytes(16)
  const wrapKey = await deriveKeyFromPhrase(phrase, salt)
  const rawDataKey = await exportRawKey(dataKey)
  const { cipher, nonce } = await encryptBytes(wrapKey, rawDataKey)
  return { cipher, nonce, salt }
}

export async function decryptDataKeyWithPhrase(phrase, cipher, nonce, salt) {
  if (!isValidPhrase(phrase)) {
    throw new Error('Frase de recuperación inválida')
  }
  const wrapKey = await deriveKeyFromPhrase(phrase, salt)
  const raw = await decryptBytes(wrapKey, cipher, nonce)
  return importRawKey(raw, true)
}
