import { useState, useCallback } from 'react'
import { deriveKey, generateSalt } from './kdf.js'
import { setMasterKey, getMasterKey, clearMasterKey, isUnlocked } from './keys.js'
import { encryptField, decryptField, encryptTransaction, decryptTransaction } from './encrypted-fields.js'

export function useEncryption() {
  // Tracks locked/unlocked state for re-renders. The actual key lives in keys.js.
  const [unlocked, setUnlocked] = useState(isUnlocked)

  // Called during login: derives the master key from the user's password and
  // the salt retrieved from the database, then stores it in memory.
  const unlock = useCallback(async (password, saltBase64) => {
    const salt = Uint8Array.from(atob(saltBase64), c => c.charCodeAt(0))
    const key = await deriveKey(password, salt)
    setMasterKey(key)
    setUnlocked(true)
    return key
  }, [])

  // Called during signup: creates a brand-new salt and derives the master key.
  // Returns the salt (base64) so it can be stored in the database.
  const initializeKey = useCallback(async (password) => {
    const salt = generateSalt()
    const key = await deriveKey(password, salt)
    setMasterKey(key)
    setUnlocked(true)
    const saltBase64 = btoa(String.fromCharCode(...salt))
    return { key, saltBase64 }
  }, [])

  // Locks the app by wiping the key from memory.
  const lock = useCallback(() => {
    clearMasterKey()
    setUnlocked(false)
  }, [])

  return {
    unlocked,
    unlock,
    initializeKey,
    lock,
    encryptField:       (value) => encryptField(getMasterKey(), value),
    decryptField:       (cipher, nonce) => decryptField(getMasterKey(), cipher, nonce),
    encryptTransaction: (fields) => encryptTransaction(getMasterKey(), fields),
    decryptTransaction: (row) => decryptTransaction(getMasterKey(), row),
  }
}
