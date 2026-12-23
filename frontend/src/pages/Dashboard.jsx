import { useState, useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase, encryptPendingRows } from '../lib/supabase'
import { getMasterKey } from '../crypto/keys'
import { useDashboard } from '../hooks/useDashboard'
import { SkeletonCard, SkeletonChart } from '../components/SkeletonCard'
import DonutChart from '../components/charts/DonutChart'
import WeekBarChart from '../components/charts/BarChart'
import ThemeToggle from '../components/ThemeToggle'
import GmailBanner from '../components/GmailBanner'
import { formatCRC, formatMonto, getNombreMes } from '../components/utils'
import { TrendingUp, TrendingDown, Minus, Store, RefreshCw } from 'lucide-react'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

// ─── Hook de sincronización ───────────────────────────────────────────────────
function useSyncButton() {
  const queryClient = useQueryClient()
  const [estado, setEstado] = useState('idle') // 'idle' | 'syncing' | 'done' | 'error'
  const [ultimaSync, setUltimaSync] = useState(() => {
    const guardado = localStorage.getItem('ultima_sync')
    return guardado ? new Date(guardado) : null
  })
  const pollRef = useRef(null)

  const detenerPoll = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current)
      pollRef.current = null
    }
  }

  const iniciarPoll = () => {
    detenerPoll()
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`${API_URL}/sync/status`)
        const data = await res.json()
        if (!data.en_progreso) {
          detenerPoll()
          if (data.ultimo_error) {
            setEstado('error')
          } else {
            const ahora = new Date()
            setUltimaSync(ahora)
            localStorage.setItem('ultima_sync', ahora.toISOString())
            setEstado('done')
            encryptPendingRows(getMasterKey()).catch(console.error)
            // Refrescar datos del dashboard automáticamente
            queryClient.invalidateQueries({ queryKey: ['transacciones'] })
          }
          setTimeout(() => setEstado('idle'), 3000)
        }
      } catch {
        detenerPoll()
        setEstado('error')
        setTimeout(() => setEstado('idle'), 3000)
      }
    }, 2000)
  }

  const sincronizar = async () => {
    if (estado === 'syncing') return
    setEstado('syncing')
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        setEstado('error')
        setTimeout(() => setEstado('idle'), 3000)
        return
      }
      const res = await fetch(`${API_URL}/sync`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${session.access_token}` },
      })
      if (!res.ok) {
        setEstado('error')
        setTimeout(() => setEstado('idle'), 3000)
        return
      }
      iniciarPoll()
    } catch {
      setEstado('error')
      setTimeout(() => setEstado('idle'), 3000)
    }
  }

  useEffect(() => () => detenerPoll(), [])

  return { estado, ultimaSync, sincronizar }
}

// ─── Componente del botón ─────────────────────────────────────────────────────
function SyncButton({ estado, ultimaSync, onClick }) {
  const syncing = estado === 'syncing'

  const tiempoDesde = (fecha) => {
    if (!fecha) return null
    const mins = Math.floor((Date.now() - fecha.getTime()) / 60000)
    if (mins < 1)  return 'ahora'
    if (mins === 1) return 'hace 1 min'
    if (mins < 60)  return `hace ${mins} min`
    const hrs = Math.floor(mins / 60)
    return hrs === 1 ? 'hace 1 h' : `hace ${hrs} h`
  }

  const label = tiempoDesde(ultimaSync)

  return (
    <button
      onClick={onClick}
      disabled={syncing}
      title={label ? `Última sync: ${label}` : 'Sincronizar'}
      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl
                 text-caption1 font-semibold
                 bg-ios-gray6 dark:bg-surface-card-dark
                 text-ios-gray dark:text-ios-gray
                 active:opacity-60 transition-opacity
                 disabled:opacity-50"
    >
      <RefreshCw
        size={13}
        strokeWidth={2.5}
        className={syncing ? 'animate-spin' : ''}
      />
      {syncing
        ? 'Sincronizando…'
        : estado === 'done'
          ? 'Listo'
          : estado === 'error'
            ? 'Error'
            : label
              ? label
              : 'Sync'}
    </button>
  )
}

function DeltaBadge({ diferencia, porcentajeDif }) {
  const sube = diferencia > 0
  const neutro = diferencia === 0
  const Icon = neutro ? Minus : sube ? TrendingUp : TrendingDown
  const color = neutro ? '#8E8E93' : sube ? '#FF3B30' : '#34C759'
  const bg   = neutro ? '#8E8E9320' : sube ? '#FF3B3015' : '#34C75915'

  return (
    <span
      className="chip text-caption1 font-semibold"
      style={{ backgroundColor: bg, color }}
    >
      <Icon size={11} strokeWidth={2.5} />
      {neutro ? 'Igual' : `${sube ? '+' : ''}${porcentajeDif.toFixed(1)}%`}
    </span>
  )
}

function SummaryWidget({ label, value, sub, badge }) {
  return (
    <div className="card p-4 flex-1">
      <p className="text-caption1 font-semibold text-ios-gray uppercase tracking-wide mb-2">{label}</p>
      <p className="text-title2 font-bold text-black dark:text-white leading-none mb-2"
         style={{ fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </p>
      {badge && <div className="mb-1">{badge}</div>}
      {sub && <p className="text-caption1 text-ios-gray">{sub}</p>}
    </div>
  )
}

export default function Dashboard() {
  const {
    isLoading, mesActual, tipoCambio,
    totalesActual, totalesAnterior,
    diferencia, porcentajeDif,
    topComercios, categoriasDonut, gastosSemanas,
    totalTxActual
  } = useDashboard()

  const { estado: syncEstado, ultimaSync, sincronizar } = useSyncButton()
  const nombreMes = getNombreMes(mesActual)

  return (
    <div className="min-h-screen bg-surface-light dark:bg-surface-dark pb-28">

      {/* ── iOS Large Title Header ── */}
      <div
        className="sticky top-0 z-30 bg-white/80 dark:bg-black/80
                   border-b border-ios-gray5 dark:border-surface-card-dark"
        style={{ backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' }}
      >
        <div className="pt-safe-header px-4 pb-3 max-w-md mx-auto">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-caption1 font-semibold text-ios-gray uppercase tracking-wide mb-0.5">
                {nombreMes}
              </p>
              <h1 className="text-title1 font-bold text-black dark:text-white leading-none">
                Mis Finanzas
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <SyncButton
                estado={syncEstado}
                ultimaSync={ultimaSync}
                onClick={sincronizar}
              />
              <ThemeToggle />
            </div>
          </div>
          {!isLoading && (
            <p className="text-caption1 text-ios-gray mt-1.5">
              {totalTxActual} transacciones · TC {formatCRC(tipoCambio)}
            </p>
          )}
        </div>
      </div>

      <div className="px-4 pt-4 space-y-4 max-w-md mx-auto animate-fade-in">

        <GmailBanner />

        {/* ── Widgets CRC / USD ── */}
        {isLoading ? (
          <div className="flex gap-3">
            <SkeletonCard className="flex-1" />
            <SkeletonCard className="flex-1" />
          </div>
        ) : (
          <div className="flex gap-3">
            <SummaryWidget
              label="Gastos CRC"
              value={formatCRC(totalesActual.crc)}
              badge={<DeltaBadge diferencia={diferencia} porcentajeDif={porcentajeDif} />}
            />
            <SummaryWidget
              label="Gastos USD"
              value={formatMonto(totalesActual.usd, 'USD')}
              sub={`≈ ${formatCRC(totalesActual.usd * tipoCambio)}`}
            />
          </div>
        )}

        {/* ── Total unificado ── */}
        {!isLoading && (
          <div className="card p-4">
            <p className="text-caption1 font-semibold text-ios-gray uppercase tracking-wide mb-2">
              Total unificado este mes
            </p>
            <div className="flex items-center justify-between">
              <p
                className="text-title1 font-bold text-black dark:text-white leading-none"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {formatCRC(totalesActual.totalUnificado)}
              </p>
              <DeltaBadge diferencia={diferencia} porcentajeDif={porcentajeDif} />
            </div>
            <div className="mt-3 pt-3 border-t border-ios-gray5 dark:border-surface-card-dark2
                            flex items-center justify-between">
              <p className="text-subhead text-ios-gray">Mes anterior</p>
              <p className="text-subhead font-semibold text-ios-gray">
                {formatCRC(totalesAnterior.totalUnificado)}
              </p>
            </div>
          </div>
        )}

        {/* ── Top comercios ── */}
        <div className="card overflow-hidden">
          <div className="flex items-center gap-2 px-4 pt-4 pb-3">
            <Store size={16} className="text-ios-blue" />
            <h2 className="text-headline font-semibold text-black dark:text-white">Top comercios</h2>
          </div>
          {isLoading ? (
            <div className="px-4 pb-4 space-y-3">
              {[1,2,3,4,5].map(i => <div key={i} className="skeleton h-3 w-full rounded-full" />)}
            </div>
          ) : topComercios.length === 0 ? (
            <p className="text-subhead text-ios-gray text-center py-6 px-4">Sin datos</p>
          ) : (
            <div className="px-4 pb-4 space-y-3">
              {topComercios.map((c, i) => {
                const maxTotal = topComercios[0].total
                const pct = (c.total / maxTotal) * 100
                return (
                  <div key={i}>
                    <div className="flex justify-between items-baseline mb-1.5">
                      <p className="text-subhead font-semibold text-black dark:text-white truncate max-w-[58%]">
                        {i + 1}. {c.nombre}
                      </p>
                      <p className="text-subhead font-semibold text-black dark:text-white"
                         style={{ fontVariantNumeric: 'tabular-nums' }}>
                        {formatCRC(c.total)}
                      </p>
                    </div>
                    <div className="h-1.5 bg-ios-gray6 dark:bg-surface-card-dark2 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-ios-blue rounded-full transition-all duration-700"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* ── Donut ── */}
        <div className="card p-4">
          <h2 className="text-headline font-semibold text-black dark:text-white mb-3">
            Gastos por categoría
          </h2>
          {isLoading
            ? <SkeletonChart height={200} />
            : <DonutChart data={categoriasDonut} />}
        </div>

        {/* ── Barras semana ── */}
        <div className="card p-4">
          <h2 className="text-headline font-semibold text-black dark:text-white mb-3">
            Gastos por semana
          </h2>
          {isLoading
            ? <SkeletonChart height={160} />
            : <WeekBarChart data={gastosSemanas} />}
        </div>

      </div>
    </div>
  )
}
