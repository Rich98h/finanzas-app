import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'

export default function Signup() {
  const { signUp } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [phrase, setPhrase] = useState(null)
  const [phraseConfirmed, setPhraseConfirmed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (password.length < 8) {
      setError('Password debe tener al menos 8 caracteres')
      return
    }
    if (password !== confirm) {
      setError('Los passwords no coinciden')
      return
    }
    setLoading(true)
    try {
      const { phrase } = await signUp(email, password, true)
      setPhrase(phrase)
    } catch (e) {
      setError(e.message || 'Error al registrarse')
    } finally {
      setLoading(false)
    }
  }

  if (phrase) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-gray-50 dark:bg-gray-900">
        <div className="max-w-md w-full bg-white dark:bg-gray-800 rounded-2xl shadow p-6 space-y-4">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Guardá tu frase de recuperación</h1>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            Esta frase de 12 palabras es la <strong>única forma</strong> de recuperar tus datos si olvidás el password.
            Guardala en un gestor de contraseñas o anotala en papel y guardala en un lugar seguro.
            <br /><br />
            <strong>Nunca</strong> la compartas con nadie. Ni siquiera con nosotros.
          </p>
          <div className="bg-gray-100 dark:bg-gray-700 rounded-lg p-4 font-mono text-sm leading-relaxed text-gray-900 dark:text-white select-all">
            {phrase}
          </div>
          <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
            <input
              type="checkbox"
              checked={phraseConfirmed}
              onChange={(e) => setPhraseConfirmed(e.target.checked)}
              className="mt-1"
            />
            <span>Ya la guardé en un lugar seguro. Entiendo que si la pierdo y olvido el password, mis datos serán irrecuperables.</span>
          </label>
          <button
            disabled={!phraseConfirmed}
            onClick={() => navigate('/')}
            className="w-full py-3 rounded-lg bg-blue-600 text-white font-medium disabled:opacity-40"
          >
            Continuar
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-gray-50 dark:bg-gray-900">
      <form onSubmit={handleSubmit} className="max-w-md w-full bg-white dark:bg-gray-800 rounded-2xl shadow p-6 space-y-4">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Crear cuenta</h1>
        <p className="text-sm text-gray-600 dark:text-gray-300">
          Tus datos bancarios se cifran en tu dispositivo. Ni siquiera nosotros podemos verlos.
        </p>
        <input
          type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
          placeholder="Email"
          className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
        />
        <input
          type="password" required value={password} onChange={(e) => setPassword(e.target.value)}
          placeholder="Password (mínimo 8 caracteres)"
          className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
        />
        <input
          type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)}
          placeholder="Confirmar password"
          className="w-full px-4 py-3 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white"
        />
        {error && <div className="text-sm text-red-600 dark:text-red-400">{error}</div>}
        <button
          type="submit" disabled={loading}
          className="w-full py-3 rounded-lg bg-blue-600 text-white font-medium disabled:opacity-40"
        >
          {loading ? 'Generando llaves...' : 'Crear cuenta'}
        </button>
        <p className="text-sm text-center text-gray-600 dark:text-gray-300">
          ¿Ya tenés cuenta? <Link to="/login" className="text-blue-600 dark:text-blue-400">Iniciar sesión</Link>
        </p>
      </form>
    </div>
  )
}
