import { useState } from 'react'
import { ChevronRight, X } from 'lucide-react'
import { useCategorias } from '../hooks/useCategorias'
import TransaccionItem from '../components/TransaccionItem'
import TransaccionModal from '../components/TransaccionModal'
import { useTransacciones } from '../hooks/useTransacciones'
import { formatCRC, getNombreMes } from '../components/utils'

function CategoriaRow({ item, maxTotal, onClick }) {
  const pct = maxTotal > 0 ? (item.total / maxTotal) * 100 : 0

  return (
    <button
      onClick={() => onClick(item.categoria)}
      className="w-full flex items-center gap-3 px-4 py-3 text-left
                 active:bg-ios-gray6 dark:active:bg-surface-card-dark2
                 transition-colors duration-100"
    >
      {/* Ícono de color */}
      <div
        className="w-9 h-9 rounded-[10px] flex items-center justify-center flex-shrink-0"
        style={{ backgroundColor: item.color + '20' }}
      >
        <div className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: item.color }} />
      </div>

      {/* Contenido */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <p className="text-subhead font-semibold text-black dark:text-white truncate">
            {item.categoria}
          </p>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <p className="text-subhead font-semibold text-black dark:text-white"
               style={{ fontVariantNumeric: 'tabular-nums' }}>
              {formatCRC(item.total)}
            </p>
            <ChevronRight size={14} className="text-ios-gray3" />
          </div>
        </div>

        {/* Barra de progreso */}
        <div className="h-1 bg-ios-gray5 dark:bg-surface-card-dark2 rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-700"
            style={{ width: `${pct}%`, backgroundColor: item.color }}
          />
        </div>

        <p className="text-caption2 text-ios-gray mt-1">{item.count} transacciones</p>
      </div>
    </button>
  )
}

function CategoriaDetalle({ categoria, onClose }) {
  const { getTransaccionesByCategoria } = useCategorias()
  const { actualizarTransaccion, isSaving } = useTransacciones()
  const [txSeleccionada, setTxSeleccionada] = useState(null)

  const txs = getTransaccionesByCategoria(categoria)

  return (
    <div className="fixed inset-0 z-50 bg-surface-light dark:bg-surface-dark animate-slide-in overflow-y-auto">
      {/* Header estilo iOS con botón de cierre */}
      <div
        className="sticky top-0 bg-white/90 dark:bg-black/90
                   border-b border-ios-gray5 dark:border-surface-card-dark px-4 py-3
                   flex items-center gap-3"
        style={{ backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' }}
      >
        <button
          onClick={onClose}
          className="w-8 h-8 flex items-center justify-center rounded-full
                     bg-ios-gray6 dark:bg-surface-card-dark2 text-black dark:text-white"
        >
          <X size={16} />
        </button>
        <h2 className="text-headline font-semibold text-black dark:text-white flex-1">{categoria}</h2>
        <span className="text-caption1 text-ios-gray">{txs.length} transacciones</span>
      </div>

      <div className="px-4 pt-3 pb-28 max-w-md mx-auto">
        {txs.length === 0 ? (
          <div className="text-center py-16 text-ios-gray">
            <p className="text-headline font-medium">Sin transacciones</p>
          </div>
        ) : (
          <div className="card overflow-hidden">
            {txs.map((tx, i) => (
              <div key={tx.id}>
                <TransaccionItem tx={tx} onClick={setTxSeleccionada} />
                {i < txs.length - 1 && (
                  <div className="h-px bg-ios-gray5 dark:bg-surface-card-dark2 ml-16" />
                )}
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
        />
      )}
    </div>
  )
}

export default function Categorias() {
  const { resumen, isLoading, mes } = useCategorias()
  const [categoriaActiva, setCategoriaActiva] = useState(null)

  const totalGeneral = resumen.reduce((a, c) => a + c.total, 0)
  const maxTotal     = resumen[0]?.total || 1

  return (
    <div className="min-h-screen bg-surface-light dark:bg-surface-dark pb-28">

      {/* ── Header ── */}
      <div
        className="sticky top-0 z-30 bg-white/90 dark:bg-black/90
                   border-b border-ios-gray5 dark:border-surface-card-dark"
        style={{ backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' }}
      >
        <div className="pt-safe-header px-4 pb-3 max-w-md mx-auto">
          <h1 className="text-title2 font-bold text-black dark:text-white leading-none">Categorías</h1>
          <p className="text-caption1 text-ios-gray mt-1 capitalize">{getNombreMes(mes)}</p>
        </div>
      </div>

      <div className="px-4 pt-4 max-w-md mx-auto animate-fade-in">

        {/* ── Total del mes ── */}
        {!isLoading && (
          <div className="card p-4 mb-4 bg-ios-blue dark:bg-ios-blue">
            <p className="text-caption1 font-semibold text-white/70 uppercase tracking-wide mb-1">
              Total del mes
            </p>
            <p className="text-title1 font-bold text-white leading-none"
               style={{ fontVariantNumeric: 'tabular-nums' }}>
              {formatCRC(totalGeneral)}
            </p>
          </div>
        )}

        {/* ── Lista ── */}
        {isLoading ? (
          <div className="card overflow-hidden">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i}>
                <div className="flex items-center gap-3 px-4 py-3">
                  <div className="skeleton h-9 w-9 rounded-[10px] flex-shrink-0" />
                  <div className="flex-1 space-y-2">
                    <div className="skeleton h-3 w-24 rounded-full" />
                    <div className="skeleton h-1 w-full rounded-full" />
                    <div className="skeleton h-2.5 w-16 rounded-full" />
                  </div>
                  <div className="skeleton h-3 w-16 rounded-full" />
                </div>
                {i < 5 && <div className="h-px bg-ios-gray5 dark:bg-surface-card-dark2 ml-16" />}
              </div>
            ))}
          </div>
        ) : resumen.length === 0 ? (
          <div className="text-center py-16 text-ios-gray">
            <p className="text-title2 mb-2">📊</p>
            <p className="text-headline font-semibold text-black dark:text-white">Sin datos este mes</p>
          </div>
        ) : (
          <div className="card overflow-hidden">
            {resumen.map((item, i) => (
              <div key={item.categoria}>
                <CategoriaRow item={item} maxTotal={maxTotal} onClick={setCategoriaActiva} />
                {i < resumen.length - 1 && (
                  <div className="h-px bg-ios-gray5 dark:bg-surface-card-dark2 ml-16" />
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {categoriaActiva && (
        <CategoriaDetalle
          categoria={categoriaActiva}
          onClose={() => setCategoriaActiva(null)}
        />
      )}
    </div>
  )
}
