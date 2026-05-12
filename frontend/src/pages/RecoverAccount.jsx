import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../auth/AuthContext.jsx'

// Flujo de recuperación:
//   1. Usuario pide reset → Supabase manda email con link de recovery.
//   2. Link abre /recover#access_token=... → Supabase ya creó sesión.
//   3. Usuario pega frase BIP39 + define nuevo password.
//   4. recoverWithPhrase() descifra data_key con la frase y la re-cifra
//      con el nuevo password.
export default function RecoverAccount() {
  const { recoverWithPhrase } = useAuth()
  const navigate = useNavigate()
  const [mode, setMode] = useState('request') // 'request' | 'restore'
  const [email, setEmail] = useState('')
  const [phrase, setPhrase] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  // Si llegamos con hash de Supabase (de un link de recovery email), saltamos a 'restore'.
  if (mode === 'request' && window.location.hash.includes('access_token')) {
    setMode('restore')
  }

  const requestReset = async (e) => {
    e.preventDefault()
    setError('')
    setMsg('')
    setLoading(true)
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + '/recover',
      })
      if (error) throw error
      setMsg('Te enviamos un email con un link para recuperar tu cuenta. Revisalo.')
    } catch (e) {
      setError(e.message || 'No se pudo enviar el email')
    } finally {
      setLoading(false)
    }
  }

  const restore = async (e) => {
    e.preventDefault()
    setError('')
    if (newPassword.length < 8) { setError('Password mínimo 8 caracteres'); return }
    if (newPassword !== confirm) { setError('Passwords no coinciden'); return }
    setLoading(true)
    try {
      await recoverWithPhrase(email, phrase, newPassword)
      navigate('/')
    } catch (e) {
      setError(e.message || 'No se pudo recuperar la cuenta')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-gray-50 dark:bg-gray-900">
      {mode === 'request' ? (
        <form onSubmit={requestReset} className="max-w-md w-full bg-white dark:bg-gray-800 rounded-2xl shadow p-6 space-y-4">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Recuperar cuenta</h1>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Te enviaremos un link a tu email para restablecer el password. Vas a necesitar tu <strong>frase de recuperación de 12 palabras</strong> que guardaste al crear la cuenta.
          </p>
          <input
            type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
          />
          {msg && <div className="text-sm text-green-600 dark:text-green-400">{msg}</div>}
          {error && <div className="text-sm text-red-600 dark:text-red-400">{error}</div>}
          <button
            type="submit" disabled={loading}
            className="w-full py-3 rounded-lg bg-blue-600 text-white font-medium disabled:opacity-40"
          >
            {loading ? 'Enviando...' : 'Enviar link de recuperación'}
          </button>
          <p className="text-sm text-center text-gray-600 dark:text-gray-300">
            <Link to="/login" className="text-blue-600 dark:text-blue-400">Volver al login</Link>
          </p>
        </form>
      ) : (
        <form onSubmit={restore} className="max-w-md w-full bg-white dark:bg-gray-800 rounded-2xl shadow p-6 space-y-4">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Restaurar acceso</h1>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Pegá las 12 palabras de tu frase de recuperación (separadas por espacios) y definí un nuevo password.
          </p>
          <textarea
            required value={phrase} onChange={(e) => setPhrase(e.target.value)}
            placeholder="palabra1 palabra2 ... palabra12"
            rows={3}
            className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white font-mono text-sm"
          />
          <input
            type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Nuevo password"
            className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
          />
          <input
            type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)}
            placeholder="Confirmar nuevo password"
            className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
          />
          {error && <div className="text-sm text-red-600 dark:text-red-400">{error}</div>}
          <button
            type="submit" disabled={loading}
            className="w-full py-3 rounded-lg bg-blue-600 text-white font-medium disabled:opacity-40"
          >
            {loading ? 'Restaurando...' : 'Restaurar cuenta'}
          </button>
        </form>
      )}
    </div>
  )
}
