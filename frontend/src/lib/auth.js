import { supabase } from './supabase.js'
import { deriveKey, generateSalt, generateMasterKeyBytes, importMasterKey } from '../crypto/kdf.js'
import { encryptBytes, decryptBytes } from '../crypto/aead.js'
import { setMasterKey, clearMasterKey } from '../crypto/keys.js'
import { setupRecoveryKey, isMnemonicValid, deriveKeyFromMnemonic } from '../crypto/bip39.js'

// Converts Uint8Array ↔ base64 for storing binary data in Supabase text/bytea columns
function toBase64(bytes) { return btoa(String.fromCharCode(...bytes)) }
function fromBase64(b64) { return Uint8Array.from(atob(b64), c => c.charCodeAt(0)) }

// SHA-256 hash of the recovery phrase — stored to verify phrase correctness without
// storing the phrase itself.
async function hashPhrase(phrase) {
  const bytes = new TextEncoder().encode(phrase.trim().toLowerCase())
  const buf = await crypto.subtle.digest('SHA-256', bytes)
  return toBase64(new Uint8Array(buf))
}

// ─── Sign Up ──────────────────────────────────────────────────────────────────
// Creates a Supabase account, generates a master key, stores it encrypted with
// the password, stores a recovery copy, and unlocks the app in memory.
// Returns the 12-word recovery phrase that must be shown to the user.
export async function signUp(email, password, mnemonic) {
  // 1. Create Supabase account
  const { data, error } = await supabase.auth.signUp({ email, password })
  if (error) throw error
  const userId = data.user.id

  // 2. Generate a fresh random master key
  const masterKeyBytes = generateMasterKeyBytes()

  // 3. Derive a password key and use it to encrypt the master key
  const salt = generateSalt()
  const passwordKey = await deriveKey(password, salt)
  const { cipher, nonce } = await encryptBytes(passwordKey, masterKeyBytes)

  // 4. Store the encrypted master key + salt in user_keys
  const { error: keysError } = await supabase.from('user_keys').insert({
    user_id:       userId,
    salt:          toBase64(salt),
    encrypted_key: toBase64(cipher),
    key_nonce:     toBase64(nonce),
  })
  if (keysError) throw keysError

  // 5. Derive a recovery key from the mnemonic and encrypt the master key again
  const { key: recoveryKey, salt: recoverySalt } = await setupRecoveryKey(mnemonic)
  const { cipher: rCipher, nonce: rNonce } = await encryptBytes(recoveryKey, masterKeyBytes)
  const phraseHash = await hashPhrase(mnemonic)

  const { error: recoveryError } = await supabase.from('recovery_phrases').insert({
    user_id:       userId,
    phrase_hash:   phraseHash,
    salt:          toBase64(recoverySalt),
    encrypted_key: toBase64(rCipher),
    key_nonce:     toBase64(rNonce),
  })
  if (recoveryError) throw recoveryError

  // 6. Import master key and unlock the app
  const masterKey = await importMasterKey(masterKeyBytes)
  setMasterKey(masterKey)
}

// ─── Login ────────────────────────────────────────────────────────────────────
// Authenticates with Supabase, fetches the encrypted master key, decrypts it
// with the password, and unlocks the app in memory.
export async function login(email, password) {
  // 1. Supabase authentication
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
  const userId = data.user.id

  // 2. Fetch the encrypted master key record
  const { data: keyData, error: keyError } = await supabase
    .from('user_keys')
    .select('salt, encrypted_key, key_nonce')
    .eq('user_id', userId)
    .single()
  if (keyError) throw keyError

  // 3. Re-derive the password key and decrypt the master key
  const salt = fromBase64(keyData.salt)
  const passwordKey = await deriveKey(password, salt)
  const masterKeyBytes = await decryptBytes(
    passwordKey,
    fromBase64(keyData.encrypted_key),
    fromBase64(keyData.key_nonce)
  )

  // 4. Unlock the app
  const masterKey = await importMasterKey(masterKeyBytes)
  setMasterKey(masterKey)
}

// ─── Recover with phrase ──────────────────────────────────────────────────────
// The user has a valid Supabase session (via password reset email link) but the
// in-memory key is gone (page refresh or forgotten password). This restores it
// using the 12-word recovery phrase.
export async function recoverWithPhrase(phrase) {
  if (!isMnemonicValid(phrase)) throw new Error('Frase de recuperación inválida')

  const { data: { user }, error: sessionError } = await supabase.auth.getUser()
  if (sessionError || !user) throw new Error('Sesión no válida')

  // Fetch the recovery record
  const { data: rec, error: recError } = await supabase
    .from('recovery_phrases')
    .select('phrase_hash, salt, encrypted_key, key_nonce')
    .eq('user_id', user.id)
    .single()
  if (recError) throw recError

  // Verify the phrase matches before doing any crypto
  const phraseHash = await hashPhrase(phrase)
  if (phraseHash !== rec.phrase_hash) throw new Error('Frase de recuperación incorrecta')

  // Derive recovery key and decrypt master key
  const recoverySalt = fromBase64(rec.salt)
  const recoveryKey = await deriveKeyFromMnemonic(phrase, recoverySalt)
  const masterKeyBytes = await decryptBytes(
    recoveryKey,
    fromBase64(rec.encrypted_key),
    fromBase64(rec.key_nonce)
  )

  const masterKey = await importMasterKey(masterKeyBytes)
  setMasterKey(masterKey)
}

// ─── Logout ───────────────────────────────────────────────────────────────────
export async function logout() {
  clearMasterKey()
  await supabase.auth.signOut()
}

// ─── Session check ────────────────────────────────────────────────────────────
export async function getSession() {
  const { data: { session } } = await supabase.auth.getSession()
  return session
}
