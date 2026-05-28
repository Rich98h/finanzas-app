import { useState, useCallback, useRef, useMemo } from 'react'
import { Search, SlidersHorizontal, X, RefreshCw, Plus } from 'lucide-react'
import { useTransacciones } from '../hooks/useTransacciones'
import { SkeletonList } from '../components/SkeletonCard'
import TransaccionItem from '../components/TransaccionItem'
import TransaccionModal from '../components/TransaccionModal'
import NuevaTransaccionModal from '../components/NuevaTransaccionModal'
import { CATEGORIAS } from '../lib/supabase'
import { isUnlocked } from '../crypto/keys'
import { formatFecha } from '../components/utils'
import { parseFecha } from '../lib/supabase'

const TIPOS   = ['COMPRA', 'SINPE', 'DEPOSITO']
const MONEDAS = ['CRC', 'USD']

function getMeses() {
  const meses = []
  const d = new Date()
  for (let i = 0; i < 12; i++) {
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const label = d.toLocaleDateString('es-CR', { month: 'long', year: 'numeric' })
    meses.push({ value: `${y}-${m}`, label })
    d.setMonth(d.getMonth() - 1)
  }
  return meses
}

function formatFechaHeader(fechaStr) {
  if (!fechaStr) return ''
  const d = parseFecha(fechaStr)
  if (!d) return fechaStr
  const hoy    = new Date()
  const ayer   = new Date(); ayer.setDate(hoy.getDate() - 1)
  const isHoy  = d.toDateString() === hoy.toDateString()
  const isAyer = d.toDateString() === ayer.toDateString()
  if (isHoy)  return 'Hoy'
  if (isAyer) return 'Ayer'
  return d.toLocaleDateString('es-CR', { weekday: 'long', day: 'numeric', month: 'long' })
}

function FilterChip({ label, active, onClear, onClick }) {
  return (
    <button
      onClick={active ? onClear : onClick}
      className={`chip whitespace-nowrap font-semibold transition-all duration-150 ${
        active
          ? 'bg-ios-blue text-white'
          : 'bg-ios-gray6 dark:bg-surface-card-dark2 text-black dark:text-white'
      }`}
    >
      {label}
      {active && <X size={10} className="ml-0.5" />}
    </button>
  )
}

export default function Transacciones() {
  const {
    transacciones, isLoading, filtros, setFiltro,
    limpiarFiltros, bancos, actualizarTransaccion, isSaving, refetch,
    crearTransaccion, eliminarTransaccion, isCreating, isDeleting,
  } = useTransacciones()

  const [txSeleccionada, setTxSeleccionada] = useState(null)
  const [showFiltros,    setShowFiltros]    = useState(false)
  const [isRefreshing,   setIsRefreshing]   = useState(false)
  const [showNueva,      setShowNueva]      = useState(false)

  const startY    = useRef(null)
  const contentRef = useRef(null)

  const handleTouchStart = useCallback((e) => {
    if (contentRef.current?.scrollTop === 0) {
      startY.current = e.touches[0].clientY
    }
  }, [])

  const handleTouchEnd = useCallback(async (e) => {
    if (startY.current === null) return
    const delta = e.changedTouches[0].clientY - startY.current
    if (delta > 60) {
      setIsRefreshing(true)
      await refetch()
      setIsRefreshing(false)
    }
    startY.current = null
  }, [refetch])

  const meses = getMeses()
  const hayFiltrosActivos = filtros.banco || filtros.moneda || filtros.tipo || filtros.categoria

  // Agrupar por fecha
  const grupos = useMemo(() => {
    if (!transacciones.length) return []
    const map = new Map()
    transacciones.forEach(tx => {
      const key = tx.fecha ? tx.fecha.slice(0, 10) : 'Sin fecha'
      if (!map.has(key)) map.set(key, [])
      map.get(key).push(tx)
    })
    return Array.from(map.entries()).map(([fecha, txs]) => ({ fecha, txs }))
  }, [transacciones])

  return (
    <div className="min-h-screen bg-surface-light dark:bg-surface-dark pb-28">

      {/* ── Header sticky ── */}
      <div
        className="sticky top-0 z-30 bg-white/90 dark:bg-black/90
                   border-b border-ios-gray5 dark:border-surface-card-dark"
        style={{ backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' }}
      >
        <div className="pt-safe-header px-4 pb-2 max-w-md mx-auto">

          {/* Título + buscador */}
          <h1 className="text-title2 font-bold text-black dark:text-white mb-3">Movimientos</h1>

          <div className="flex items-center gap-2 mb-2.5">
            {/* Search bar estilo iOS */}
            <div className="flex-1 relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ios-gray" />
              <input
                type="text"
                value={filtros.busqueda}
                onChange={e => setFiltro('busqueda', e.target.value)}
                placeholder="Buscar comercio..."
                className="w-full pl-9 pr-4 py-2 rounded-ios bg-ios-gray6 dark:bg-surface-card-dark2
                           text-subhead text-black dark:text-white placeholder-ios-gray
                           border-0 focus:outline-none"
              />
              {filtros.busqueda && (
                <button
                  onClick={() => setFiltro('busqueda', '')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ios-gray"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Filtros btn */}
            <button
              onClick={() => setShowFiltros(v => !v)}
              className={`w-9 h-9 flex items-center justify-center rounded-ios transition-colors ${
                hayFiltrosActivos || showFiltros
                  ? 'bg-ios-blue text-white'
                  : 'bg-ios-gray6 dark:bg-surface-card-dark2 text-ios-gray'
              }`}
            >
              <SlidersHorizontal size={17} />
            </button>
          </div>

          {/* Selector de mes — scroll horizontal */}
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {meses.map(m => (
              <button
                key={m.value}
                onClick={() => setFiltro('mes', m.value)}
                className={`chip whitespace-nowrap shrink-0 capitalize font-semibold transition-colors ${
                  filtros.mes === m.value
                    ? 'bg-ios-blue text-white'
                    : 'bg-ios-gray6 dark:bg-surface-card-dark2 text-black dark:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Panel de filtros expandible */}
        {showFiltros && (
          <div className="px-4 pb-3 border-t border-ios-gray5 dark:border-surface-card-dark pt-3 space-y-3 max-w-md mx-auto animate-fade-in">
            {[
              { label: 'Banco',    items: bancos,   key: 'banco' },
              { label: 'Moneda',   items: MONEDAS,  key: 'moneda' },
              { label: 'Tipo',     items: TIPOS,    key: 'tipo' },
              { label: 'Categoría', items: CATEGORIAS, key: 'categoria' },
            ].map(({ label, items, key }) => (
              <div key={key}>
                <p className="text-caption2 font-semibold text-ios-gray uppercase tracking-wide mb-1.5">{label}</p>
                <div className="flex gap-2 flex-wrap">
                  {items.map(item => (
                    <FilterChip
                      key={item} label={item} active={filtros[key] === item}
                      onClick={() => setFiltro(key, item)}
                      onClear={() => setFiltro(key, '')}
                    />
                  ))}
                </div>
              </div>
            ))}
            {hayFiltrosActivos && (
              <button onClick={limpiarFiltros} className="text-ios-red text-subhead font-semibold">
                Limpiar filtros
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Lista ── */}
      <div
        ref={contentRef}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="px-4 pt-3 max-w-md mx-auto"
      >
        {isRefreshing && (
          <div className="ptr-indicator">
            <RefreshCw size={14} className="animate-spin" /> Actualizando...
          </div>
        )}

        {isLoading ? (
          <SkeletonList rows={8} />
        ) : transacciones.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center animate-fade-in">
            <div className="w-16 h-16 bg-ios-gray6 dark:bg-surface-card-dark rounded-full
                            flex items-center justify-center mb-4">
              <Search size={24} className="text-ios-gray3" />
            </div>
            <p className="text-headline font-semibold text-black dark:text-white">Sin transacciones</p>
            <p className="text-subhead text-ios-gray mt-1">Probá ajustando los filtros</p>
            {hayFiltrosActivos && (
              <button onClick={limpiarFiltros} className="mt-4 btn-primary px-6">
                Limpiar filtros
              </button>
            )}
          </div>
        ) : (
          <div className="animate-fade-in">
            <p className="text-caption1 text-ios-gray mb-2 px-0.5">
              {transacciones.length} transacciones
            </p>

            {/* Grupos por fecha */}
            {grupos.map(({ fecha, txs }) => (
              <div key={fecha}>
                {/* Section header estilo iOS */}
                <p className="text-footnote font-semibold text-ios-gray uppercase tracking-wide
                              pt-4 pb-1.5 px-0.5 capitalize">
                  {formatFechaHeader(fecha)}
                </p>

                {/* Card agrupada */}
                <div className="card overflow-hidden mb-1">
                  {txs.map((tx, i) => (
                    <div key={tx.id}>
                      <TransaccionItem tx={tx} onClick={setTxSeleccionada} />
                      {i < txs.length - 1 && (
                        <div className="h-px bg-ios-gray5 dark:bg-surface-card-dark2 ml-16" />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {txSeleccionada && (
        <TransaccionModal
          tx={txSeleccionada}
          onClose={() => setTxSeleccionada(null)}
          onSave={actualizarTransaccion}
          isSaving={isSaving}
          onDelete={(id) => {
            eliminarTransaccion(id)
            setTxSeleccionada(null)
          }}
          isDeleting={isDeleting}
        />
      )}

      {showNueva && (
        <NuevaTransaccionModal
          onClose={() => setShowNueva(false)}
          onSave={(campos) => {
            crearTransaccion(campos)
            setShowNueva(false)
          }}
          isSaving={isCreating}
        />
      )}

      {/* FAB — agregar transacción manual */}
      <div
        className="fixed bottom-24 z-40 w-full max-w-md"
        style={{ left: '50%', transform: 'translateX(-50%)', pointerEvents: 'none' }}
      >
        <button
          onClick={() => setShowNueva(true)}
          style={{ pointerEvents: 'auto' }}
          className="absolute right-4 w-14 h-14 rounded-full bg-ios-blue text-white
                     flex items-center justify-center shadow-lg
                     active:opacity-80 transition-opacity"
          aria-label="Agregar transacción manual"
        >
          <Plus size={28} />
        </button>
      </div>
    </div>
  )
}
