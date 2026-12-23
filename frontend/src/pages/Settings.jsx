import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Search, Trash2 } from 'lucide-react'
import { useGmail } from '../hooks/useGmail'
import { useToast } from '../hooks/useToast'
import { useSync } from '../hooks/useSync'
import { desconectarGmail } from '../lib/gmail'
import { mensajeDeError } from '../lib/api'
import { resumenSync } from '../lib/sync'
import {
  fetchBankSenders, agregarBankSender, quitarBankSender, buscarBankSenders,
} from '../lib/bankSenders'

const BOTON_SECUNDARIO = `w-full flex items-center justify-center gap-2 py-3 rounded-ios
  bg-ios-gray6 dark:bg-surface-card-dark2 text-ios-blue font-semibold text-subhead
  disabled:opacity-40 active:opacity-70 transition-opacity`

const Separador = () => <div className="h-px bg-ios-gray5 dark:bg-surface-card-dark2 ml-4" />

// ─── Gmail ────────────────────────────────────────────────────────────────────
function SeccionGmail() {
  const { gmail, isError, refetch } = useGmail()
  const qc = useQueryClient()
  const { showToast } = useToast()
  const [confirmando, setConfirmando] = useState(false)

  const desconectar = useMutation({
    mutationFn: desconectarGmail,
    onSuccess: () => showToast('Gmail desconectado'),
    onError: (e) => showToast(mensajeDeError(e), 'error'),
    onSettled: () => {
      setConfirmando(false)
      qc.invalidateQueries({ queryKey: ['gmail'] })
    },
  })

  if (!gmail) {
    return isError
      ? <button onClick={() => refetch()} className={BOTON_SECUNDARIO}>No se pudo cargar. Reintentar</button>
      : <div className="skeleton h-24 w-full rounded-card" />
  }

  return (
    <div className="card p-4 space-y-3">
      <div className="flex items-center gap-3">
        <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${
          gmail.conectado ? 'bg-ios-green' : gmail.inactivo ? 'bg-ios-orange' : 'bg-ios-gray3'}`} />
        <div className="min-w-0">
          <p className="text-subhead font-semibold text-black dark:text-white">
            {gmail.conectado ? 'Conectado' : gmail.inactivo ? 'Vencido o desconectado' : 'Sin conectar'}
          </p>
          {gmail.email && <p className="text-caption1 text-ios-gray truncate">{gmail.email}</p>}
        </div>
      </div>

      {!gmail.conectado ? (
        <Link to="/onboarding" className="block btn-primary text-center">
          {gmail.inactivo ? 'Reconectar Gmail' : 'Conectar Gmail'}
        </Link>
      ) : confirmando ? (
        <>
          <p className="text-caption1 text-ios-gray">
            Tus transacciones se quedan. Solo dejan de importarse las nuevas.
          </p>
          <div className="flex gap-2">
            <button onClick={() => setConfirmando(false)} className={BOTON_SECUNDARIO}>Cancelar</button>
            <button
              onClick={() => desconectar.mutate()}
              disabled={desconectar.isPending}
              className="w-full py-3 rounded-ios bg-ios-red text-white font-semibold text-subhead
                         disabled:opacity-40 active:opacity-70 transition-opacity"
            >
              Desconectar
            </button>
          </div>
        </>
      ) : (
        <button onClick={() => setConfirmando(true)} className="text-subhead font-semibold text-ios-red">
          Desconectar
        </button>
      )}
    </div>
  )
}

// ─── Importar un mes ──────────────────────────────────────────────────────────
// Para lo que un sync normal ya no alcanza: solo mira desde el último sync, y
// cada corrida tiene un tope de correos que puede interpretar la IA.
const mesDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`

function SeccionImportar() {
  const { gmail } = useGmail()
  const [mes, setMes] = useState(() => mesDe(new Date()))
  const sync = useSync()
  if (!gmail?.conectado) return null

  const importar = () => {
    const [anio, m] = mes.split('-').map(Number)
    // En Date los meses van de 0 a 11, así que `m` ya es el mes siguiente
    sync.mutate({ since: `${mes}-01`, until: `${mesDe(new Date(anio, m, 1))}-01` })
  }

  return (
    <>
      <h2 className="ios-section-header">Importar un mes</h2>
      <div className="card p-4 space-y-3">
        <p className="text-caption1 text-ios-gray">
          Vuelve a revisar los correos de ese mes. No duplica lo que ya tenés.
        </p>
        <input
          type="month"
          value={mes}
          max={mesDe(new Date())}
          onChange={e => { setMes(e.target.value); sync.reset() }}
          disabled={sync.isPending}
          aria-label="Mes a importar"
          className="ios-input"
        />
        <button onClick={importar} disabled={!mes || sync.isPending} className="w-full btn-primary disabled:opacity-50">
          {sync.isPending ? 'Importando…' : 'Importar mes'}
        </button>
        {sync.isPending && (
          <p className="text-caption1 text-ios-gray">Puede tardar unos minutos. No cierres la app.</p>
        )}
        {sync.isSuccess && <p className="text-caption1 text-ios-green">{resumenSync(sync.data)}</p>}
        {sync.isError && <p role="alert" className="text-caption1 text-red-500">{mensajeDeError(sync.error)}</p>}
      </div>
    </>
  )
}

// ─── Bancos ───────────────────────────────────────────────────────────────────
function SeccionBancos() {
  const { gmail } = useGmail()
  const qc = useQueryClient()
  const { showToast } = useToast()
  const [email, setEmail] = useState('')
  const [label, setLabel] = useState('')

  const { data: bancos, isError, refetch } = useQuery({
    queryKey: ['bank-senders'],
    queryFn: fetchBankSenders,
  })

  const onError = (e) => {
    showToast(e?.codigo === 'http_400' ? 'Revisá el correo del banco' : mensajeDeError(e), 'error')
    // Un token vencido se descubre recién al usarlo: refrescar el estado
    qc.invalidateQueries({ queryKey: ['gmail'] })
  }

  const buscar = useMutation({ mutationFn: buscarBankSenders, onError })
  const agregar = useMutation({
    mutationFn: agregarBankSender,
    onSuccess: (_, banco) => {
      showToast(`${banco.label} agregado`)
      if (banco.email === email.trim()) { setEmail(''); setLabel('') }
    },
    onError,
    onSettled: () => qc.invalidateQueries({ queryKey: ['bank-senders'] }),
  })
  const quitar = useMutation({
    mutationFn: quitarBankSender,
    onSuccess: () => showToast('Banco quitado'),
    onError,
    onSettled: () => qc.invalidateQueries({ queryKey: ['bank-senders'] }),
  })

  const activos = new Set((bancos || []).map(b => b.sender_email.toLowerCase()))
  const sugerencias = (buscar.data || []).filter(s => !activos.has(s.email))

  const submit = (e) => {
    e.preventDefault()
    agregar.mutate({ email: email.trim(), label: label.trim() })
  }

  return (
    <div className="space-y-4">
      {!bancos ? (
        isError
          ? <button onClick={() => refetch()} className={BOTON_SECUNDARIO}>No se pudo cargar. Reintentar</button>
          : <div className="skeleton h-40 w-full rounded-card" />
      ) : bancos.length === 0 ? (
        <p className="card p-4 text-subhead text-ios-gray">
          {gmail?.yaSincronizo
            ? 'No tenés bancos activos, así que el sync no va a importar nada.'
            : 'BAC, BCR y CrediSiman se agregan solos en tu primer sync.'}
        </p>
      ) : (
        <div className="card overflow-hidden">
          {bancos.map((b, i) => (
            <div key={b.sender_email}>
              <div className="flex items-center gap-3 px-4 py-3">
                <div className="flex-1 min-w-0">
                  <p className="text-subhead font-medium text-black dark:text-white truncate">{b.label}</p>
                  <p className="text-caption1 text-ios-gray truncate">{b.sender_email}</p>
                </div>
                <button
                  onClick={() => quitar.mutate(b.sender_email)}
                  disabled={quitar.isPending}
                  className="w-8 h-8 flex items-center justify-center rounded-full text-ios-red
                             active:opacity-60 disabled:opacity-40"
                  aria-label={`Quitar ${b.label}`}
                >
                  <Trash2 size={16} />
                </button>
              </div>
              {i < bancos.length - 1 && <Separador />}
            </div>
          ))}
        </div>
      )}

      {gmail?.conectado && (
        <button onClick={() => buscar.mutate()} disabled={buscar.isPending} className={BOTON_SECUNDARIO}>
          <Search size={18} />
          {buscar.isPending ? 'Buscando en tu Gmail…' : 'Buscar otros bancos en mi Gmail'}
        </button>
      )}

      {buscar.isSuccess && (sugerencias.length === 0 ? (
        <p className="text-center text-ios-gray text-subhead">No encontramos otros bancos.</p>
      ) : (
        <div className="card overflow-hidden">
          {sugerencias.map((s, i) => (
            <div key={s.email}>
              <div className="flex items-center gap-3 px-4 py-3">
                <div className="flex-1 min-w-0">
                  <p className="text-subhead font-medium text-black dark:text-white truncate">{s.email}</p>
                  <p className="text-caption1 text-ios-gray">
                    {s.count} {s.count === 1 ? 'correo' : 'correos'}
                    {s.high_confidence && ' · Banco conocido'}
                  </p>
                </div>
                <button
                  onClick={() => agregar.mutate({ email: s.email, label: s.suggested_label })}
                  disabled={agregar.isPending}
                  className="w-8 h-8 flex items-center justify-center rounded-full text-ios-blue
                             active:opacity-60 disabled:opacity-40"
                  aria-label={`Agregar ${s.email}`}
                >
                  <Plus size={18} />
                </button>
              </div>
              {i < sugerencias.length - 1 && <Separador />}
            </div>
          ))}
        </div>
      ))}

      <form onSubmit={submit} className="card p-4 space-y-3">
        <p className="text-footnote font-semibold text-ios-gray uppercase tracking-wide">Agregar a mano</p>
        <input
          value={label}
          onChange={e => setLabel(e.target.value)}
          required
          aria-label="Nombre del banco"
          placeholder="Nombre del banco"
          className="ios-input"
        />
        <input
          type="email"
          autoCapitalize="none"
          value={email}
          onChange={e => setEmail(e.target.value)}
          required
          aria-label="Correo del que llegan los avisos"
          placeholder="Correo del que llegan los avisos"
          className="ios-input"
        />
        <button
          type="submit"
          disabled={!email.trim() || !label.trim() || agregar.isPending}
          className="w-full btn-primary flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <Plus size={18} /> Agregar banco
        </button>
        <p className="text-caption1 text-ios-gray">
          Los correos de bancos sin lector propio los interpreta una IA externa (OpenRouter).
        </p>
      </form>
    </div>
  )
}

export default function Settings() {
  return (
    <div className="min-h-screen bg-surface-light dark:bg-surface-dark pb-28">
      <div
        className="sticky top-0 z-30 bg-white/90 dark:bg-black/90
                   border-b border-ios-gray5 dark:border-surface-card-dark"
        style={{ backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' }}
      >
        <div className="pt-safe-header px-4 pb-3 max-w-md mx-auto">
          <h1 className="text-title2 font-bold text-black dark:text-white leading-none">Ajustes</h1>
        </div>
      </div>
      <div className="px-4 max-w-md mx-auto animate-fade-in">
        <h2 className="ios-section-header">Gmail</h2>
        <SeccionGmail />
        <SeccionImportar />
        <h2 className="ios-section-header">Bancos</h2>
        <SeccionBancos />
      </div>
    </div>
  )
}
