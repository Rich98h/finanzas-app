import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { signUp } from '../lib/auth.js'
import { generateMnemonic } from '../crypto/bip39.js'
import { ShieldCheck, Copy, Check } from 'lucide-react'

// Recovery phrase is generated once and shown to the user before the account
// is actually created, so we don't store it server-side.
export default function Signup() {
  const navigate = useNavigate()

  // Step 1: fill in email + password
  // Step 2: write down recovery phrase
  const [paso, setPaso] = useState(1)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [mnemonic] = useState(() => generateMnemonic())
  const [copiado, setCopiado] = useState(false)
  const [confirmado, setConfirmado] = useState(false)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')

  const palabras = mnemonic.split(' ')

  const irAPaso2 = (e) => {
    e.preventDefault()
    setError('')
    if (password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres')
      return
    }
    if (password !== confirmPassword) {
      setError('Las contraseñas no coinciden')
      return
    }
    setPaso(2)
  }

  const copiarFrase = () => {
    navigator.clipboard.writeText(mnemonic)
    setCopiado(true)
    setTimeout(() => setCopiado(false), 2000)
  }

  const crearCuenta = async () => {
    if (!confirmado) return
    setCargando(true)
    setError('')
    try {
      const { confirmed } = await signUp(email.trim(), password, mnemonic)
      if (confirmed) {
        navigate('/onboarding', { replace: true })
      } else {
        // Email confirmation required — show instructions
        setPaso(3)
      }
    } catch (err) {
      setError(err.message || 'Error al crear la cuenta')
      setCargando(false)
    }
  }

  return (
    <div className="min-h-screen bg-surface-light dark:bg-surface-dark flex items-center justify-center px-4">
      <div className="w-full max-w-sm">

        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-ios-blue mb-4">
            <ShieldCheck size={28} color="white" />
          </div>
          <h1 className="text-title2 font-bold text-black dark:text-white">
            {paso === 1 ? 'Crear cuenta' : paso === 2 ? 'Guarda tu frase' : 'Casi listo'}
          </h1>
          <p className="text-subhead text-ios-gray mt-1">
            {paso === 1
              ? 'Tus datos son cifrados en tu dispositivo'
              : paso === 2
              ? 'Sin esta frase no podrás recuperar tu cuenta'
              : 'Un último paso'}
          </p>
        </div>

        {/* ── Paso 1: email + contraseña ── */}
        {paso === 1 && (
          <form onSubmit={irAPaso2} className="card p-5 space-y-4">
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
                autoComplete="new-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                required
                className="w-full px-4 py-3 rounded-xl bg-ios-gray6 dark:bg-surface-card-dark
                           text-black dark:text-white text-body outline-none
                           focus:ring-2 focus:ring-ios-blue transition"
                placeholder="Mínimo 8 caracteres"
              />
            </div>

            <div>
              <label className="text-caption1 font-semibold text-ios-gray uppercase tracking-wide block mb-1.5">
                Confirmar contraseña
              </label>
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                required
                className="w-full px-4 py-3 rounded-xl bg-ios-gray6 dark:bg-surface-card-dark
                           text-black dark:text-white text-body outline-none
                           focus:ring-2 focus:ring-ios-blue transition"
                placeholder="••••••••"
              />
            </div>

            {error && <p className="text-caption1 text-red-500">{error}</p>}

            <button
              type="submit"
              className="w-full py-3.5 rounded-xl bg-ios-blue text-white font-semibold text-body
                         active:opacity-70 transition"
            >
              Continuar
            </button>
          </form>
        )}

        {/* ── Paso 2: frase de recuperación ── */}
        {paso === 2 && (
          <div className="space-y-4">
            <div className="card p-5">
              <p className="text-caption1 font-semibold text-ios-gray uppercase tracking-wide mb-3">
                Tus 12 palabras de recuperación
              </p>

              {/* Grid 3×4 con las palabras numeradas */}
              <div className="grid grid-cols-3 gap-2 mb-4">
                {palabras.map((p, i) => (
                  <div key={i} className="flex items-center gap-1.5 bg-ios-gray6 dark:bg-surface-card-dark
                                          rounded-lg px-2.5 py-2">
                    <span className="text-caption1 text-ios-gray w-4 shrink-0">{i + 1}.</span>
                    <span className="text-caption1 font-semibold text-black dark:text-white">{p}</span>
                  </div>
                ))}
              </div>

              <button
                onClick={copiarFrase}
                className="flex items-center gap-2 text-ios-blue text-subhead font-semibold"
              >
                {copiado ? <Check size={15} /> : <Copy size={15} />}
                {copiado ? 'Copiado' : 'Copiar frase'}
              </button>
            </div>

            <label className="flex items-start gap-3 card p-4 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmado}
                onChange={e => setConfirmado(e.target.checked)}
                className="mt-0.5 w-5 h-5 rounded accent-ios-blue shrink-0"
              />
              <span className="text-subhead text-black dark:text-white">
                Guardé mis 12 palabras en un lugar seguro. Entiendo que sin ellas no podré
                recuperar mi cuenta si olvido mi contraseña.
              </span>
            </label>

            {error && <p className="text-caption1 text-red-500 px-1">{error}</p>}

            <button
              onClick={crearCuenta}
              disabled={!confirmado || cargando}
              className="w-full py-3.5 rounded-xl bg-ios-blue text-white font-semibold text-body
                         active:opacity-70 disabled:opacity-40 transition"
            >
              {cargando ? 'Creando cuenta…' : 'Crear cuenta'}
            </button>
          </div>
        )}

        {/* ── Paso 3: confirmar email ── */}
        {paso === 3 && (
          <div className="card p-5 text-center space-y-3">
            <p className="text-title3 font-bold text-black dark:text-white">Revisa tu correo</p>
            <p className="text-subhead text-ios-gray">
              Te enviamos un enlace de confirmación a <strong>{email}</strong>.
              Haz clic en él y luego inicia sesión.
            </p>
            <Link
              to="/login"
              className="block w-full py-3.5 rounded-xl bg-ios-blue text-white font-semibold text-body text-center"
            >
              Ir al inicio de sesión
            </Link>
          </div>
        )}

        {paso === 1 && (
          <p className="mt-4 text-center text-subhead text-ios-gray">
            ¿Ya tienes cuenta?{' '}
            <Link to="/login" className="text-ios-blue font-semibold">Iniciar sesión</Link>
          </p>
        )}

      </div>
    </div>
  )
}
