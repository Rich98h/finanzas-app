import { useState, useEffect, useRef } from 'react'
import { Tag, Edit3, EyeOff, Trash2 } from 'lucide-react'
import { CATEGORIAS, CATEGORIA_COLORES } from '../lib/supabase'
import { formatMonto, formatFecha, getIniciales } from './utils'

// Toggle estilo iOS
function ToggleSwitch({ checked, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative w-[51px] h-[31px] rounded-full transition-colors duration-200
                  ${checked ? 'bg-ios-green' : 'bg-ios-gray4 dark:bg-surface-card-dark2'}`}
    >
      <span
        className={`absolute top-[2px] left-[2px] w-[27px] h-[27px] bg-white rounded-full
                    shadow-md transition-transform duration-200
                    ${checked ? 'translate-x-[20px]' : 'translate-x-0'}`}
      />
    </button>
  )
}

export default function TransaccionModal({ tx, onClose, onSave, isSaving, onDelete, isDeleting }) {
  const [comercio, setComercio] = useState(tx?.comercio || '')
  const [categoria, setCategoria] = useState(tx?.categoria || 'Otros')
  const [excluido, setExcluido] = useState(Boolean(tx?.excluido))
  const [confirmando, setConfirmando] = useState(false)
  const sheetRef = useRef(null)

  useEffect(() => {
    if (tx) {
      setComercio(tx.comercio || '')
      setCategoria(tx.categoria || 'Otros')
      setExcluido(Boolean(tx.excluido))
      setConfirmando(false)
    }
  }, [tx])

  // Cerrar con swipe down
  const startY = useRef(null)
  const handleTouchStart = (e) => { startY.current = e.touches[0].clientY }
  const handleTouchEnd = (e) => {
    if (startY.current === null) return
    const delta = e.changedTouches[0].clientY - startY.current
    if (delta > 80) onClose()
    startY.current = null
  }

  if (!tx) return null

  function handleSave() {
    onSave(tx.id, { comercio, categoria, excluido })
    onClose()
  }

  const denegada = tx.estado === 'DENEGADA'
  const color = CATEGORIA_COLORES[tx.categoria] || '#8E8E93'
  const iniciales = getIniciales(tx.comercio)
  const isIngreso = tx.tipo === 'DEPOSITO' || tx.categoria === 'Ingresos'

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 animate-fade-in"
        style={{ backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' }}
        onClick={onClose}
      />

      {/* Bottom Sheet */}
      <div
        ref={sheetRef}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative w-full max-w-md bg-white dark:bg-surface-card-dark
                   rounded-t-[20px] shadow-sheet animate-slide-up
                   max-h-[92vh] overflow-y-auto"
      >
        {/* Handle bar */}
        <div className="flex justify-center pt-3 pb-2 cursor-grab">
          <div className="w-[36px] h-[5px] bg-ios-gray4 dark:bg-surface-card-dark2 rounded-full" />
        </div>

        <div className="px-5 pb-8 pt-1">
          {/* Avatar + nombre */}
          <div className="flex items-center gap-4 mb-5">
            <div
              className="w-14 h-14 rounded-full flex items-center justify-center
                         text-white text-lg font-bold flex-shrink-0"
              style={{ backgroundColor: color }}
            >
              {iniciales}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-title3 font-semibold text-black dark:text-white leading-snug truncate">
                {tx.comercio || 'Sin nombre'}
              </p>
              <p className="text-footnote text-ios-gray mt-0.5">
                {tx.banco} · {tx.tarjeta} · {formatFecha(tx.fecha)}
              </p>
              {denegada && (
                <span className="chip bg-ios-red/10 text-ios-red mt-1">Denegada</span>
              )}
            </div>
          </div>

          {/* Monto */}
          <div className="bg-ios-gray6 dark:bg-surface-card-dark2 rounded-card p-4 mb-5">
            <p className="text-caption1 text-ios-gray mb-1 uppercase tracking-wide font-semibold">
              {tx.tipo} · {tx.moneda}
            </p>
            <p className={`text-title1 font-bold ${
              denegada ? 'text-ios-gray' : isIngreso ? 'text-ios-green' : 'text-black dark:text-white'
            }`}>
              {isIngreso ? '+' : ''}{formatMonto(tx.monto, tx.moneda)}
            </p>
          </div>

          {/* Editar comercio */}
          <div className="mb-5">
            <label className="flex items-center gap-1.5 text-footnote font-semibold text-ios-gray mb-2 uppercase tracking-wide">
              <Edit3 size={12} /> Nombre del comercio
            </label>
            <input
              type="text"
              value={comercio}
              onChange={e => setComercio(e.target.value)}
              className="ios-input"
              placeholder="Nombre del comercio"
            />
          </div>

          {/* Categoría */}
          <div className="mb-5">
            <label className="flex items-center gap-1.5 text-footnote font-semibold text-ios-gray mb-3 uppercase tracking-wide">
              <Tag size={12} /> Categoría
            </label>
            <div className="flex flex-wrap gap-2">
              {CATEGORIAS.map(cat => {
                const isActive = categoria === cat
                const c = CATEGORIA_COLORES[cat]
                return (
                  <button
                    key={cat}
                    onClick={() => setCategoria(cat)}
                    className="chip transition-all duration-150 active:scale-95 font-semibold"
                    style={
                      isActive
                        ? { backgroundColor: c, color: '#fff' }
                        : { backgroundColor: c + '1A', color: c }
                    }
                  >
                    {cat}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Toggle: excluir de totales */}
          <div className="bg-ios-gray6 dark:bg-surface-card-dark2 rounded-card p-4 mb-6
                          flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-white dark:bg-surface-card-dark
                            flex items-center justify-center flex-shrink-0">
              <EyeOff size={16} className="text-ios-gray" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-subhead font-semibold text-black dark:text-white">
                Excluir de totales
              </p>
              <p className="text-caption1 text-ios-gray leading-tight mt-0.5">
                Útil para transferencias entre tus cuentas o reembolsos
              </p>
            </div>
            <ToggleSwitch checked={excluido} onChange={setExcluido} />
          </div>

          {/* Guardar */}
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="w-full btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSaving ? 'Guardando...' : 'Guardar cambios'}
          </button>

          {/* Eliminar transacción */}
          {onDelete && (
            <div className="mt-3">
              {confirmando ? (
                <div className="flex gap-2">
                  <button
                    onClick={() => setConfirmando(false)}
                    className="flex-1 py-3 rounded-ios text-subhead font-semibold
                               bg-ios-gray6 dark:bg-surface-card-dark2 text-black dark:text-white
                               active:opacity-70 transition-opacity"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={() => { onDelete(tx.id); onClose() }}
                    disabled={isDeleting}
                    className="flex-1 py-3 rounded-ios text-subhead font-semibold
                               bg-ios-red text-white active:opacity-70 transition-opacity
                               disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isDeleting ? 'Eliminando...' : 'Eliminar'}
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmando(true)}
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-ios
                             text-subhead font-semibold text-ios-red
                             active:opacity-70 transition-opacity"
                >
                  <Trash2 size={16} />
                  Eliminar transacción
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
