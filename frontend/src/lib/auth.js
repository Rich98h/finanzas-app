import { supabase } from './supabase.js'
import { deriveKey, generateSalt, generateMasterKeyBytes, importMasterKey } from '../crypto/kdf.js'
import { encryptBytes, decryptBytes } from '../crypto/aead.js'
import { setMasterKey, clearMasterKey } from '../crypto/keys.js'
import { setupRecoveryKey, isMnemonicValid, deriveKeyFromMnemonic } from '../crypto/bip39.js'

function toBase64(bytes) { return btoa(String.fromCharCode(...bytes)) }
function fromBase64(b64) { return Uint8Array.from(atob(b64), c => c.charCodeAt(0)) }

async function hashPhrase(phrase) {
  const bytes = new TextEncoder().encode(phrase.trim().toLowerCase())
  const buf = await crypto.subtle.digest('SHA-256', bytes)
  return toBase64(new Uint8Array(buf))
}

// Saves the encrypted key materials to user_keys and recovery_phrases.
// Called either immediately after signUp (when no email confirmation required)
// or on first login after email confirmation.
async function saveCryptoToDB(userId, pending) {
  const { error: keysError } = await supabase.from('user_keys').insert({
    user_id:       userId,
    salt:          pending.salt,
    encrypted_key: pending.encrypted_key,
    key_nonce:     pending.key_nonce,
  })
  if (keysError) throw keysError

  const { error: recoveryError } = await supabase.from('recovery_phrases').insert({
    user_id:       userId,
    phrase_hash:   pending.phrase_hash,
    salt:          pending.recovery_salt,
    encrypted_key: pending.recovery_encrypted_key,
    key_nonce:     pending.recovery_key_nonce,
  })
  if (recoveryError) throw recoveryError

  localStorage.removeItem(`pending_crypto_${pending.email}`)
}

// ─── Sign Up ──────────────────────────────────────────────────────────────────
// Generates all crypto materials and stores them in localStorage, then creates
// the Supabase account. If Supabase returns a session immediately (email
// confirmation disabled), saves to DB and unlocks right away. Otherwise the
// user will see a "check your email" message and the login() call will finish
// the setup after they confirm.
export async function signUp(email, password, mnemonic) {
  // Generate all crypto materials before touching the network
  const masterKeyBytes = generateMasterKeyBytes()
  const salt = generateSalt()
  const passwordKey = await deriveKey(password, salt)
  const { cipher, nonce } = await encryptBytes(passwordKey, masterKeyBytes)

  const { key: recoveryKey, salt: recoverySalt } = await setupRecoveryKey(mnemonic)
  const { cipher: rCipher, nonce: rNonce } = await encryptBytes(recoveryKey, masterKeyBytes)
  const phraseHash = await hashPhrase(mnemonic)

  // Persist encrypted materials in localStorage so login() can pick them up
  // after email confirmation. The data is encrypted — safe to store locally.
  const pending = {
    email,
    salt:                  toBase64(salt),
    encrypted_key:         toBase64(cipher),
    key_nonce:             toBase64(nonce),
    recovery_salt:         toBase64(recoverySalt),
    recovery_encrypted_key: toBase64(rCipher),
    recovery_key_nonce:    toBase64(rNonce),
    phrase_hash:           phraseHash,
  }
  localStorage.setItem(`pending_crypto_${email}`, JSON.stringify(pending))

  // Create Supabase account
  const { data, error } = await supabase.auth.signUp({ email, password })
  if (error) throw error

  if (data.session) {
    // Email confirmation is disabled — save to DB immediately and unlock
    await supabase.auth.setSession(data.session)
    await saveCryptoToDB(data.user.id, pending)
    const masterKey = await importMasterKey(masterKeyBytes)
    setMasterKey(masterKey)
    return { confirmed: true }
  }

  // Email confirmation is required — the user needs to check their inbox
  return { confirmed: false }
}

// ─── Login ────────────────────────────────────────────────────────────────────
export async function login(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
  const userId = data.user.id

  // Check for pending crypto saved during signup (first login after email confirmation)
  const pendingRaw = localStorage.getItem(`pending_crypto_${email}`)
  if (pendingRaw) {
    const pending = JSON.parse(pendingRaw)
    await saveCryptoToDB(userId, pending)
    // Derive master key from password + stored salt and unlock
    const passwordKey = await deriveKey(password, fromBase64(pending.salt))
    const masterKeyBytes = await decryptBytes(
      passwordKey,
      fromBase64(pending.encrypted_key),
      fromBase64(pending.key_nonce)
    )
    const masterKey = await importMasterKey(masterKeyBytes)
    setMasterKey(masterKey)
    return { primerIngreso: true }
  }

  // Normal login: fetch encrypted master key from DB
  const { data: keyData, error: keyError } = await supabase
    .from('user_keys')
    .select('salt, encrypted_key, key_nonce')
    .eq('user_id', userId)
    .single()
  if (keyError) throw keyError

  const passwordKey = await deriveKey(password, fromBase64(keyData.salt))
  const masterKeyBytes = await decryptBytes(
    passwordKey,
    fromBase64(keyData.encrypted_key),
    fromBase64(keyData.key_nonce)
  )
  const masterKey = await importMasterKey(masterKeyBytes)
  setMasterKey(masterKey)
  return { primerIngreso: false }
}

// ─── Recover with phrase ──────────────────────────────────────────────────────
export async function recoverWithPhrase(phrase) {
  if (!isMnemonicValid(phrase)) throw new Error('Frase de recuperación inválida')

  const { data: { user }, error: sessionError } = await supabase.auth.getUser()
  if (sessionError || !user) throw new Error('Sesión no válida')

  const { data: rec, error: recError } = await supabase
    .from('recovery_phrases')
    .select('phrase_hash, salt, encrypted_key, key_nonce')
    .eq('user_id', user.id)
    .single()
  if (recError) throw recError

  const phraseHash = await hashPhrase(phrase)
  if (phraseHash !== rec.phrase_hash) throw new Error('Frase de recuperación incorrecta')

  const recoveryKey = await deriveKeyFromMnemonic(phrase, fromBase64(rec.salt))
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
