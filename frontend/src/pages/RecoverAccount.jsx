import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { recoverWithPhrase } from '../lib/auth.js'
import { KeyRound } from 'lucide-react'

export default function RecoverAccount() {
  const navigate = useNavigate()
  const [frase, setFrase] = useState('')
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setCargando(true)
    try {
      await recoverWithPhrase(frase.trim())
      navigate('/', { replace: true })
    } catch (err) {
      setError(err.message || 'No se pudo recuperar la cuenta')
    } finally {
      setCargando(false)
    }
  }

  return (
    <div className="min-h-screen bg-surface-light dark:bg-surface-dark flex items-center justify-center px-4">
      <div className="w-full max-w-sm">

        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-ios-blue mb-4">
            <KeyRound size={28} color="white" />
          </div>
          <h1 className="text-title2 font-bold text-black dark:text-white">Recuperar cuenta</h1>
          <p className="text-subhead text-ios-gray mt-1">
            Ingresa tus 12 palabras de recuperación
          </p>
        </div>

        <form onSubmit={handleSubmit} className="card p-5 space-y-4">
          <div>
            <label className="text-caption1 font-semibold text-ios-gray uppercase tracking-wide block mb-1.5">
              Frase de recuperación
            </label>
            <textarea
              value={frase}
              onChange={e => setFrase(e.target.value)}
              required
              rows={4}
              className="w-full px-4 py-3 rounded-xl bg-ios-gray6 dark:bg-surface-card-dark
                         text-black dark:text-white text-body outline-none
                         focus:ring-2 focus:ring-ios-blue transition resize-none"
              placeholder="palabra1 palabra2 palabra3 … (12 palabras)"
            />
            <p className="text-caption1 text-ios-gray mt-1.5">
              Escribe las 12 palabras separadas por espacios, en el orden correcto.
            </p>
          </div>

          {error && <p className="text-caption1 text-red-500">{error}</p>}

          <button
            type="submit"
            disabled={cargando || frase.trim().split(/\s+/).length !== 12}
            className="w-full py-3.5 rounded-xl bg-ios-blue text-white font-semibold text-body
                       active:opacity-70 disabled:opacity-40 transition"
          >
            {cargando ? 'Verificando…' : 'Recuperar acceso'}
          </button>
        </form>

        <p className="mt-4 text-center text-subhead text-ios-gray">
          <Link to="/login" className="text-ios-blue font-semibold">Volver al inicio de sesión</Link>
        </p>

      </div>
    </div>
  )
}
