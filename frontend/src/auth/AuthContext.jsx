// Contexto global de auth + cifrado.
//
// Expone:
//   - session       (sesión Supabase, o null)
//   - user          (auth.users row, o null)
//   - dataKey       (CryptoKey AES-256-GCM en memoria, o null si está locked)
//   - loading       (true mientras hidrata sesión inicial)
//   - status        ('loading' | 'signed-out' | 'locked' | 'unlocked')
//   - signUp(email, password, savePhrase) → { phrase | null }
//   - signIn(email, password)
//   - signOut()
//   - unlock(password)              // reabre sesión existente con dataKey
//   - recoverWithPhrase(phrase, newPassword)

import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase.js'
import {
  createUserKey,
  unlockDataKey,
  rewrapDataKey,
} from '../crypto/keys.js'
import {
  generatePhrase,
  encryptDataKeyWithPhrase,
  decryptDataKeyWithPhrase,
} from '../crypto/bip39.js'
import { bytesToPgHex, pgValueToBytes } from '../crypto/fields.js'

const AuthContext = createContext(null)

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth fuera de AuthProvider')
  return ctx
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [dataKey, setDataKey] = useState(null)
  const [loading, setLoading] = useState(true)

  // Hidratar sesión existente al montar.
  useEffect(() => {
    let mounted = true
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return
      setSession(data.session ?? null)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s ?? null)
      if (!s) setDataKey(null) // logout → descartar dataKey
    })
    return () => {
      mounted = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const persistUserKey = useCallback(async (userId, ukey) => {
    const row = {
      user_id: userId,
      salt: bytesToPgHex(ukey.salt),
      encrypted_data_key: bytesToPgHex(ukey.encryptedDataKey),
      data_key_nonce: bytesToPgHex(ukey.dataKeyNonce),
      kdf_algo: ukey.kdfAlgo,
      kdf_params: ukey.kdfParams,
      updated_at: new Date().toISOString(),
    }
    const { error } = await supabase.from('user_keys').upsert(row)
    if (error) throw error
  }, [])

  const signUp = useCallback(async (email, password, savePhrase = true) => {
    const { data, error } = await supabase.auth.signUp({ email, password })
    if (error) throw error
    const user = data.user
    if (!user) throw new Error('No se pudo crear el usuario (revisar email confirm)')

    const ukey = await createUserKey(password)
    await persistUserKey(user.id, ukey)

    let phrase = null
    if (savePhrase) {
      phrase = generatePhrase()
      const wrap = await encryptDataKeyWithPhrase(ukey.dataKey, phrase)
      const { error: recErr } = await supabase.from('recovery_phrases').upsert({
        user_id: user.id,
        encrypted_data_key_by_phrase: bytesToPgHex(wrap.cipher),
        phrase_nonce: bytesToPgHex(wrap.nonce),
        phrase_salt: bytesToPgHex(wrap.salt),
      })
      if (recErr) throw recErr
    }

    setDataKey(ukey.dataKey)
    return { phrase }
  }, [persistUserKey])

  const fetchUserKeyRow = useCallback(async (userId) => {
    const { data, error } = await supabase
      .from('user_keys')
      .select('salt, encrypted_data_key, data_key_nonce, kdf_algo, kdf_params')
      .eq('user_id', userId)
      .single()
    if (error) throw error
    return {
      salt: pgValueToBytes(data.salt),
      encrypted_data_key: pgValueToBytes(data.encrypted_data_key),
      data_key_nonce: pgValueToBytes(data.data_key_nonce),
      kdf_algo: data.kdf_algo,
      kdf_params: data.kdf_params,
    }
  }, [])

  const signIn = useCallback(async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    const row = await fetchUserKeyRow(data.user.id)
    const key = await unlockDataKey(password, row)
    setDataKey(key)
  }, [fetchUserKeyRow])

  const unlock = useCallback(async (password) => {
    if (!session?.user) throw new Error('No hay sesión activa')
    const row = await fetchUserKeyRow(session.user.id)
    const key = await unlockDataKey(password, row)
    setDataKey(key)
  }, [session, fetchUserKeyRow])

  const signOut = useCallback(async () => {
    setDataKey(null)
    await supabase.auth.signOut()
  }, [])

  const recoverWithPhrase = useCallback(async (email, phrase, newPassword) => {
    // 1. Login con email para obtener sesión. Si no recuerda password,
    //    primero hay que mandar magic link / OTP via supabase.auth.resetPasswordForEmail.
    //    Aquí asumimos que el flujo de recovery ya restauró el password Supabase
    //    o que el usuario sí recuerda email + magic link.
    // 2. Cargar recovery_phrases del usuario.
    // 3. Descifrar data_key con la frase.
    // 4. Re-cifrar data_key con el nuevo password → actualizar user_keys.

    const { data: sessionData } = await supabase.auth.getSession()
    const user = sessionData?.session?.user
    if (!user) throw new Error('Sesión no activa — primero recuperá el password via email')

    const { data: rec, error: recErr } = await supabase
      .from('recovery_phrases')
      .select('encrypted_data_key_by_phrase, phrase_nonce, phrase_salt')
      .eq('user_id', user.id)
      .single()
    if (recErr) throw new Error('No tenés frase de recuperación guardada')

    const cipher = pgValueToBytes(rec.encrypted_data_key_by_phrase)
    const nonce = pgValueToBytes(rec.phrase_nonce)
    const salt = pgValueToBytes(rec.phrase_salt)
    const dataKeyRecovered = await decryptDataKeyWithPhrase(phrase, cipher, nonce, salt)

    // Re-wrap con nuevo password (sintetizamos un user_keys row falso para reusar rewrap).
    // En realidad: derivamos master_key nueva y cifrarmos data_key recuperada.
    const { exportRawKey, encryptBytes } = await import('../crypto/aead.js')
    const { deriveKey, DEFAULT_KDF_PARAMS, KDF_ALGO } = await import('../crypto/kdf.js')
    const { randomBytes } = await import('../crypto/encoding.js')
    const newSalt = randomBytes(16)
    const newMaster = await deriveKey(newPassword, newSalt, DEFAULT_KDF_PARAMS)
    const raw = await exportRawKey(dataKeyRecovered)
    const { cipher: enc, nonce: encNonce } = await encryptBytes(newMaster, raw)
    await persistUserKey(user.id, {
      salt: newSalt,
      encryptedDataKey: enc,
      dataKeyNonce: encNonce,
      kdfAlgo: KDF_ALGO,
      kdfParams: DEFAULT_KDF_PARAMS,
      dataKey: dataKeyRecovered,
    })
    setDataKey(dataKeyRecovered)
  }, [persistUserKey])

  const changePassword = useCallback(async (oldPassword, newPassword) => {
    if (!session?.user) throw new Error('No hay sesión activa')
    const row = await fetchUserKeyRow(session.user.id)
    const ukey = await rewrapDataKey(oldPassword, newPassword, row)
    await persistUserKey(session.user.id, ukey)
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) throw error
    setDataKey(ukey.dataKey)
  }, [session, fetchUserKeyRow, persistUserKey])

  let status = 'loading'
  if (!loading) {
    if (!session) status = 'signed-out'
    else if (!dataKey) status = 'locked'
    else status = 'unlocked'
  }

  const value = {
    session,
    user: session?.user ?? null,
    dataKey,
    loading,
    status,
    signUp,
    signIn,
    signOut,
    unlock,
    recoverWithPhrase,
    changePassword,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
