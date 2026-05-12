import { useState } from 'react'
import { useAuth } from '../auth/AuthContext.jsx'

// Pantalla que aparece cuando hay sesión activa pero la data_key no está en memoria
// (refresh de página, app recién abierta, etc.). Re-pide el password para descifrar.
export default function Unlock() {
  const { unlock, signOut, user } = useAuth()
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await unlock(password)
    } catch (e) {
      setError(e.message || 'Password incorrecto')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-gray-50 dark:bg-gray-900">
      <form onSubmit={handleSubmit} className="max-w-md w-full bg-white dark:bg-gray-800 rounded-2xl shadow p-6 space-y-4">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Desbloquear</h1>
        <p className="text-sm text-gray-600 dark:text-gray-300">
          Sesión activa como <strong>{user?.email}</strong>. Ingresá tu password para descifrar tus datos.
        </p>
        <input
          type="password" required autoFocus value={password} onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
        />
        {error && <div className="text-sm text-red-600 dark:text-red-400">{error}</div>}
        <button
          type="submit" disabled={loading}
          className="w-full py-3 rounded-lg bg-blue-600 text-white font-medium disabled:opacity-40"
        >
          {loading ? 'Descifrando...' : 'Desbloquear'}
        </button>
        <button
          type="button"
          onClick={signOut}
          className="w-full py-2 text-sm text-gray-500 dark:text-gray-400 hover:underline"
        >
          Cerrar sesión
        </button>
      </form>
    </div>
  )
}
