import { useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { login } from '../lib/auth.js'
import { Lock } from 'lucide-react'

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const sesionExpirada = location.state?.motivo === 'sesion_expirada'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setCargando(true)
    try {
      await login(email.trim(), password)
      navigate('/', { replace: true })
    } catch (err) {
      setError(err.message || 'Error al iniciar sesión')
    } finally {
      setCargando(false)
    }
  }

  return (
    <div className="min-h-screen bg-surface-light dark:bg-surface-dark flex items-center justify-center px-4">
      <div className="w-full max-w-sm">

        {/* Logo / título */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-ios-blue mb-4">
            <Lock size={28} color="white" />
          </div>
          <h1 className="text-title2 font-bold text-black dark:text-white">Mis Finanzas</h1>
          <p className="text-subhead text-ios-gray mt-1">Inicia sesión para continuar</p>
        </div>

        {sesionExpirada && (
          <div className="mb-4 px-4 py-3 rounded-xl bg-yellow-50 dark:bg-yellow-900/20 text-yellow-700 dark:text-yellow-400 text-subhead">
            Sesión expirada. Ingresa tu contraseña para volver a desbloquear.
          </div>
        )}

        <form onSubmit={handleSubmit} className="card p-5 space-y-4">
          <div>
            <label className="text-caption1 font-semibold text-ios-gray uppercase tracking-wide block mb-1.5">
              Correo
            </label>
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              className="w-full px-4 py-3 rounded-xl bg-ios-gray6 dark:bg-surface-card-dark
                         text-black dark:text-white text-body outline-none
                         focus:ring-2 focus:ring-ios-blue transition"
              placeholder="tu@correo.com"
            />
          </div>

          <div>
            <label className="text-caption1 font-semibold text-ios-gray uppercase tracking-wide block mb-1.5">
              Contraseña
            </label>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              className="w-full px-4 py-3 rounded-xl bg-ios-gray6 dark:bg-surface-card-dark
                         text-black dark:text-white text-body outline-none
                         focus:ring-2 focus:ring-ios-blue transition"
              placeholder="••••••••"
            />
          </div>

          {error && (
            <p className="text-caption1 text-red-500">{error}</p>
          )}

          <button
            type="submit"
            disabled={cargando}
            className="w-full py-3.5 rounded-xl bg-ios-blue text-white font-semibold text-body
                       active:opacity-70 disabled:opacity-50 transition"
          >
            {cargando ? 'Verificando…' : 'Iniciar sesión'}
          </button>
        </form>

        <div className="mt-4 text-center space-y-2">
          <p className="text-subhead text-ios-gray">
            ¿No tienes cuenta?{' '}
            <Link to="/signup" className="text-ios-blue font-semibold">Registrarse</Link>
          </p>
          <p className="text-subhead text-ios-gray">
            ¿Perdiste acceso?{' '}
            <Link to="/recover" className="text-ios-blue font-semibold">Recuperar cuenta</Link>
          </p>
        </div>

      </div>
    </div>
  )
}
