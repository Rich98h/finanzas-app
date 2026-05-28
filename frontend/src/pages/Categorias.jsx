import { useState } from 'react'
import { ChevronRight, X, CheckSquare, FolderInput } from 'lucide-react'
import { useCategorias } from '../hooks/useCategorias'
import TransaccionItem from '../components/TransaccionItem'
import TransaccionModal from '../components/TransaccionModal'
import { useTransacciones } from '../hooks/useTransacciones'
import { formatCRC, getNombreMes } from '../components/utils'
import { CATEGORIAS, CATEGORIA_COLORES } from '../lib/supabase'
import ReglasCategorias from '../components/ReglasCategorias'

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

// ─── Modal para elegir nueva categoría al hacer bulk ──────────────────────
function CategoriaPicker({ categoriaActual, onPick, onClose }) {
  return (
    <div
      className="fixed inset-0 z-[60] bg-black/40 flex items-end sm:items-center justify-center animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-surface-card-dark
                   rounded-t-3xl sm:rounded-3xl pb-safe overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="px-4 pt-4 pb-2">
          <div className="w-10 h-1 bg-ios-gray4 rounded-full mx-auto mb-3 sm:hidden" />
          <h3 className="text-headline font-semibold text-black dark:text-white text-center">
            Mover a categoría
          </h3>
        </div>
        <div className="max-h-[60vh] overflow-y-auto">
          {CATEGORIAS.filter(c => c !== categoriaActual).map(cat => {
            const color = CATEGORIA_COLORES[cat] || '#8E8E93'
            return (
              <button
                key={cat}
                onClick={() => onPick(cat)}
                className="w-full flex items-center gap-3 px-4 py-3.5 text-left
                           active:bg-ios-gray6 dark:active:bg-surface-card-dark2"
              >
                <div
                  className="w-9 h-9 rounded-[10px] flex items-center justify-center flex-shrink-0"
                  style={{ backgroundColor: color + '20' }}
                >
                  <div className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: color }} />
                </div>
                <span className="text-subhead font-medium text-black dark:text-white">
                  {cat}
                </span>
              </button>
            )
          })}
        </div>
        <button
          onClick={onClose}
          className="w-full py-4 text-subhead font-semibold text-ios-blue
                     border-t border-ios-gray5 dark:border-surface-card-dark2"
        >
          Cancelar
        </button>
      </div>
    </div>
  )
}

function CategoriaDetalle({ categoria, onClose }) {
  const { getTransaccionesByCategoria, recategorizarLote, isBulkSaving } = useCategorias()
  const { editarTransaccion, isEditing } = useTransacciones()
  const [txSeleccionada, setTxSeleccionada] = useState(null)

  // Estado del modo selección
  const [editMode, setEditMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [showPicker, setShowPicker] = useState(false)

  const txs = getTransaccionesByCategoria(categoria)

  const toggleId = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const seleccionarTodas = () => {
    setSelectedIds(new Set(txs.map(t => t.id)))
  }

  const limpiarSeleccion = () => {
    setSelectedIds(new Set())
  }

  const salirEditMode = () => {
    setEditMode(false)
    setSelectedIds(new Set())
  }

  const aplicarCategoria = async (nuevaCategoria) => {
    setShowPicker(false)
    await recategorizarLote(Array.from(selectedIds), nuevaCategoria)
    salirEditMode()
  }

  return (
    <div className="fixed inset-0 z-50 bg-surface-light dark:bg-surface-dark animate-slide-in overflow-y-auto">
      {/* Header iOS */}
      <div
        className="sticky top-0 bg-white/90 dark:bg-black/90
                   border-b border-ios-gray5 dark:border-surface-card-dark px-4 py-3
                   flex items-center gap-3"
        style={{ backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' }}
      >
        {editMode ? (
          <>
            <button
              onClick={salirEditMode}
              className="text-subhead font-semibold text-ios-blue"
            >
              Cancelar
            </button>
            <h2 className="text-headline font-semibold text-black dark:text-white flex-1 text-center">
              {selectedIds.size === 0
                ? 'Seleccionar'
                : selectedIds.size === 1
                  ? '1 seleccionada'
                  : `${selectedIds.size} seleccionadas`}
            </h2>
            <button
              onClick={selectedIds.size === txs.length ? limpiarSeleccion : seleccionarTodas}
              className="text-subhead font-semibold text-ios-blue"
            >
              {selectedIds.size === txs.length ? 'Ninguna' : 'Todas'}
            </button>
          </>
        ) : (
          <>
            <button
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center rounded-full
                         bg-ios-gray6 dark:bg-surface-card-dark2 text-black dark:text-white"
            >
              <X size={16} />
            </button>
            <h2 className="text-headline font-semibold text-black dark:text-white flex-1">
              {categoria}
            </h2>
            {txs.length > 0 && (
              <button
                onClick={() => setEditMode(true)}
                className="flex items-center gap-1 text-subhead font-semibold text-ios-blue"
              >
                <CheckSquare size={16} />
                Seleccionar
              </button>
            )}
          </>
        )}
      </div>

      <div className={`px-4 pt-3 max-w-md mx-auto ${editMode ? 'pb-32' : 'pb-28'}`}>
        {txs.length === 0 ? (
          <div className="text-center py-16 text-ios-gray">
            <p className="text-headline font-medium">Sin transacciones</p>
          </div>
        ) : (
          <div className="card overflow-hidden">
            {txs.map((tx, i) => (
              <div key={tx.id}>
                <TransaccionItem
                  tx={tx}
                  onClick={setTxSeleccionada}
                  selectionMode={editMode}
                  selected={selectedIds.has(tx.id)}
                  onToggle={toggleId}
                />
                {i < txs.length - 1 && (
                  <div className="h-px bg-ios-gray5 dark:bg-surface-card-dark2 ml-16" />
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Barra inferior cuando hay selección activa */}
      {editMode && (
        <div
          className="fixed bottom-0 left-0 right-0 z-40
                     bg-white/95 dark:bg-black/95 border-t border-ios-gray5 dark:border-surface-card-dark
                     pb-safe"
          style={{ backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' }}
        >
          <div className="max-w-md mx-auto px-4 py-3">
            <button
              onClick={() => setShowPicker(true)}
              disabled={selectedIds.size === 0 || isBulkSaving}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-ios
                         bg-ios-blue text-white font-semibold text-subhead
                         disabled:opacity-40 active:opacity-80 transition-opacity"
            >
              <FolderInput size={18} />
              {isBulkSaving
                ? 'Moviendo...'
                : `Mover ${selectedIds.size} a otra categoría`}
            </button>
          </div>
        </div>
      )}

      {/* Modal de selección de categoría */}
      {showPicker && (
        <CategoriaPicker
          categoriaActual={categoria}
          onPick={aplicarCategoria}
          onClose={() => setShowPicker(false)}
        />
      )}

      {txSeleccionada && (
        <TransaccionModal
          tx={txSeleccionada}
          onClose={() => setTxSeleccionada(null)}
          onSave={editarTransaccion}
          isSaving={isEditing}
        />
      )}
    </div>
  )
}

export default function Categorias() {
  const { resumen, isLoading, mes } = useCategorias()
  const [categoriaActiva, setCategoriaActiva] = useState(null)
  const [showReglas, setShowReglas] = useState(false)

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
        <div className="pt-safe-header px-4 pb-3 max-w-md mx-auto flex items-end justify-between">
          <div>
            <h1 className="text-title2 font-bold text-black dark:text-white leading-none">Categorías</h1>
            <p className="text-caption1 text-ios-gray mt-1 capitalize">{getNombreMes(mes)}</p>
          </div>
          <button
            onClick={() => setShowReglas(true)}
            className="text-subhead font-semibold text-ios-blue"
          >
            Reglas
          </button>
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

      {showReglas && <ReglasCategorias onClose={() => setShowReglas(false)} />}
    </div>
  )
}
