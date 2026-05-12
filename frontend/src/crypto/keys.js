// Gestión del ciclo de vida de la data_key del usuario.
//
// Setup (signup):
//   1. Generar salt aleatorio.
//   2. master_key = Argon2id(password, salt).
//   3. Generar data_key aleatoria.
//   4. Cifrar data_key con master_key → encrypted_data_key + nonce.
//   5. Persistir {salt, encrypted_data_key, nonce, kdf_params} en user_keys.
//
// Login:
//   1. Cargar user_keys del servidor.
//   2. master_key = Argon2id(password, salt).
//   3. Descifrar encrypted_data_key con master_key → data_key.
//
// La data_key vive solo en memoria (CryptoKey no extractable después del login).
// Al logout se descarta. No se persiste en localStorage ni IndexedDB.

import { deriveKey, DEFAULT_KDF_PARAMS, KDF_ALGO } from './kdf.js'
import {
  generateDataKey,
  exportRawKey,
  importRawKey,
  encryptBytes,
  decryptBytes,
} from './aead.js'
import { randomBytes } from './encoding.js'

const SALT_LEN = 16

export async function createUserKey(password) {
  const salt = randomBytes(SALT_LEN)
  const masterKey = await deriveKey(password, salt, DEFAULT_KDF_PARAMS)
  const dataKey = await generateDataKey()

  const rawDataKey = await exportRawKey(dataKey)
  const { cipher: encryptedDataKey, nonce } = await encryptBytes(masterKey, rawDataKey)

  return {
    salt,
    encryptedDataKey,
    dataKeyNonce: nonce,
    kdfAlgo: KDF_ALGO,
    kdfParams: DEFAULT_KDF_PARAMS,
    dataKey,
  }
}

export async function unlockDataKey(password, userKeyRow) {
  const { salt, encrypted_data_key, data_key_nonce, kdf_params } = userKeyRow
  const masterKey = await deriveKey(password, salt, kdf_params || DEFAULT_KDF_PARAMS)
  try {
    const raw = await decryptBytes(masterKey, encrypted_data_key, data_key_nonce)
    return importRawKey(raw, true) // extractable=true para HMAC sub-key
  } catch {
    throw new Error('Password incorrecto')
  }
}

// Rotación de password: descifra data_key con password viejo, la re-cifra con uno nuevo.
export async function rewrapDataKey(oldPassword, newPassword, userKeyRow) {
  const dataKey = await unlockDataKey(oldPassword, userKeyRow)
  const rawDataKey = await exportRawKey(dataKey)

  const newSalt = randomBytes(SALT_LEN)
  const newMasterKey = await deriveKey(newPassword, newSalt, DEFAULT_KDF_PARAMS)
  const { cipher: encryptedDataKey, nonce } = await encryptBytes(newMasterKey, rawDataKey)

  return {
    salt: newSalt,
    encryptedDataKey,
    dataKeyNonce: nonce,
    kdfAlgo: KDF_ALGO,
    kdfParams: DEFAULT_KDF_PARAMS,
    dataKey,
  }
}
