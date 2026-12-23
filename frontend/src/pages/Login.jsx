import { useEffect, useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { login, getSession } from '../lib/auth.js'
import { leerResultadoOAuth } from '../lib/gmail'
import { Lock } from 'lucide-react'

export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const sesionExpirada = location.state?.motivo === 'sesion_expirada'

  // Página que pidió el login. Al volver de Google trae el resultado en la URL.
  const from = location.state?.from
  const oauth = leerResultadoOAuth(from?.search)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')

  // Si la sesión sigue viva solo falta la contraseña: no pedir el correo otra vez.
  useEffect(() => {
    getSession().then(s => s && setEmail(actual => actual || s.user.email || ''))
  }, [])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setCargando(true)
    try {
      const { primerIngreso } = await login(email.trim(), password)
      const destino = from ? from.pathname + from.search : '/'
      navigate(primerIngreso ? '/onboarding' : destino, { replace: true })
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

        {oauth.conectado ? (
          <div className="mb-4 px-4 py-3 rounded-xl bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 text-subhead">
            Gmail quedó conectado. Ingresá tu contraseña para seguir. Si usás la app instalada,
            también podés volver a ella.
          </div>
        ) : oauth.error ? (
          <div className="mb-4 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 text-subhead">
            {oauth.error} Ingresá tu contraseña para seguir.
          </div>
        ) : sesionExpirada && (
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
