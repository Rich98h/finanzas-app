import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { Mail, RefreshCw, CheckCircle } from 'lucide-react'
import { useGmail } from '../hooks/useGmail'
import { useSync } from '../hooks/useSync'
import { conectarGmail, leerResultadoOAuth } from '../lib/gmail'
import { mensajeDeError } from '../lib/api'
import { resumenSync } from '../lib/sync'

const PERIODOS = [
  { label: 'Este mes',       desde: hoy => new Date(hoy.getFullYear(), hoy.getMonth(), 1) },
  { label: 'Últimos 3 meses', desde: hoy => new Date(hoy.getFullYear(), hoy.getMonth() - 2, 1) },
  { label: 'Este año',       desde: hoy => new Date(hoy.getFullYear(), 0, 1) },
]

function aYMD(d) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}

function Paso({ icon: Icon, titulo, subtitulo, children }) {
  return (
    <div className="w-full max-w-sm">
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-ios-blue mb-4">
          <Icon size={28} color="white" />
        </div>
        <h1 className="text-title2 font-bold text-black dark:text-white">{titulo}</h1>
        <p className="text-subhead text-ios-gray mt-1 break-words">{subtitulo}</p>
      </div>
      {children}
    </div>
  )
}

const BOTON = `block w-full py-3.5 rounded-xl bg-ios-blue text-white font-semibold text-body text-center
               active:opacity-70 disabled:opacity-50 transition`

function ErrorTexto({ children }) {
  return <p role="alert" className="text-caption1 text-red-500">{children}</p>
}

function Conectar({ gmail, errorOAuth }) {
  const conectar = useMutation({ mutationFn: conectarGmail })
  // Sigue "ocupado" tras el éxito: el navegador ya está yendo a Google.
  const ocupado = conectar.isPending || conectar.isSuccess
  const error = conectar.isError ? mensajeDeError(conectar.error) : errorOAuth

  return (
    <Paso
      icon={Mail}
      titulo={gmail.inactivo ? 'Reconectá tu Gmail' : 'Conectá tu Gmail'}
      subtitulo="Para importar los avisos de compra de tus bancos"
    >
      <div className="card p-5 space-y-4">
        <ul className="text-subhead text-black dark:text-white space-y-2 list-disc pl-5">
          <li>El permiso es solo de lectura: la app no puede enviar ni borrar correos.</li>
          <li>Solo importa los correos de los bancos de tu lista.</li>
          <li>Al volver de Google te pediremos la contraseña otra vez, porque tu clave nunca se guarda.</li>
        </ul>
        {error && <ErrorTexto>{error}</ErrorTexto>}
        <button onClick={() => conectar.mutate()} disabled={ocupado} className={BOTON}>
          {ocupado ? 'Abriendo Google…' : 'Conectar Gmail'}
        </button>
      </div>
      <Link to="/" className="block mt-4 text-center text-subhead text-ios-blue font-semibold">
        Ahora no
      </Link>
    </Paso>
  )
}

function PrimerSync({ gmail, errorOAuth }) {
  const [periodo, setPeriodo] = useState(0)
  const sync = useSync()

  if (sync.isSuccess) {
    return (
      <Paso icon={CheckCircle} titulo="Todo listo" subtitulo={resumenSync(sync.data)}>
        <Link to="/" className={BOTON}>Ver mis finanzas</Link>
        <Link to="/settings" className="block mt-4 text-center text-subhead text-ios-blue font-semibold">
          Revisar mis bancos
        </Link>
      </Paso>
    )
  }

  const importar = () => sync.mutate(
    gmail.yaSincronizo ? undefined : { since: aYMD(PERIODOS[periodo].desde(new Date())) }
  )

  return (
    <Paso icon={RefreshCw} titulo="Gmail conectado" subtitulo={gmail.email}>
      <div className="card p-5 space-y-4">
        {gmail.yaSincronizo ? (
          <p className="text-subhead text-black dark:text-white">
            Ya podés volver a sincronizar tus transacciones.
          </p>
        ) : (
          <div>
            <p className="text-caption1 font-semibold text-ios-gray uppercase tracking-wide mb-2">
              ¿Desde cuándo importar?
            </p>
            <div className="flex flex-wrap gap-2">
              {PERIODOS.map((p, i) => (
                <button
                  key={p.label}
                  onClick={() => setPeriodo(i)}
                  disabled={sync.isPending}
                  aria-pressed={periodo === i}
                  className={`chip font-semibold transition-colors ${periodo === i
                    ? 'bg-ios-blue text-white'
                    : 'bg-ios-gray6 dark:bg-surface-card-dark2 text-black dark:text-white'}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {sync.isPending && (
          <p className="text-caption1 text-ios-gray">Puede tardar unos minutos. No cierres la app.</p>
        )}
        {sync.isError
          ? <ErrorTexto>{mensajeDeError(sync.error)}</ErrorTexto>
          : errorOAuth && <ErrorTexto>{errorOAuth}</ErrorTexto>}
        <button onClick={importar} disabled={sync.isPending} className={BOTON}>
          {sync.isPending ? 'Importando…' : gmail.yaSincronizo ? 'Sincronizar' : 'Importar transacciones'}
        </button>
      </div>
      {!sync.isPending && (
        <Link to="/" className="block mt-4 text-center text-subhead text-ios-blue font-semibold">
          Ahora no
        </Link>
      )}
    </Paso>
  )
}

export default function Onboarding() {
  const { search } = useLocation()
  const { gmail, isError, refetch } = useGmail()
  const { error: errorOAuth } = leerResultadoOAuth(search)

  // La URL solo aporta el mensaje de error; si está conectado o no lo dice la base.
  return (
    <div className="min-h-screen bg-surface-light dark:bg-surface-dark flex items-center justify-center px-4 pt-safe pb-28">
      {gmail
        ? gmail.conectado
          ? <PrimerSync gmail={gmail} errorOAuth={errorOAuth} />
          : <Conectar gmail={gmail} errorOAuth={errorOAuth} />
        : isError
          ? (
            <div className="card p-5 w-full max-w-sm space-y-4">
              <ErrorTexto>No se pudo consultar el estado de Gmail.</ErrorTexto>
              <button onClick={() => refetch()} className={BOTON}>Reintentar</button>
            </div>
          )
          : <div className="skeleton h-64 w-full max-w-sm rounded-card" />}
    </div>
  )
}
