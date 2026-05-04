import { ChevronRight, CheckCircle2, Circle, EyeOff } from 'lucide-react'
import { CATEGORIA_COLORES } from '../lib/supabase'
import { formatMonto, formatFecha, getIniciales } from './utils'

export default function TransaccionItem({
  tx,
  onClick,
  showSeparator = true,
  selectionMode = false,
  selected = false,
  onToggle,
}) {
  const denegada = tx.estado === 'DENEGADA'
  const excluida = Boolean(tx.excluido)
  const color = CATEGORIA_COLORES[tx.categoria] || '#8E8E93'
  const iniciales = getIniciales(tx.comercio)
  const isIngreso = tx.tipo === 'DEPOSITO' || tx.categoria === 'Ingresos'

  const handleClick = () => {
    if (selectionMode && onToggle) {
      onToggle(tx.id)
    } else if (onClick) {
      onClick(tx)
    }
  }

  return (
    <button
      onClick={handleClick}
      className={`w-full flex items-center gap-3 px-4 py-3 text-left
                  active:bg-ios-gray6 dark:active:bg-surface-card-dark2
                  transition-colors duration-100
                  ${denegada ? 'opacity-40' : ''}
                  ${excluida ? 'opacity-60' : ''}`}
    >
      {/* Checkbox cuando está en modo selección */}
      {selectionMode && (
        <div className="flex-shrink-0">
          {selected
            ? <CheckCircle2 size={22} className="text-ios-blue" fill="currentColor" />
            : <Circle size={22} className="text-ios-gray3" />}
        </div>
      )}

      {/* Avatar circular */}
      <div
        className="w-10 h-10 rounded-full flex items-center justify-center
                   text-white text-[13px] font-bold flex-shrink-0"
        style={{ backgroundColor: color }}
      >
        {iniciales}
      </div>

      {/* Contenido */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[17px] font-semibold text-black dark:text-white truncate leading-snug">
            {tx.comercio || 'Sin nombre'}
          </p>
          <p className={`text-[17px] font-semibold flex-shrink-0 leading-snug ${
            isIngreso ? 'text-ios-green' : 'text-black dark:text-white'
          }`}>
            {isIngreso ? '+' : ''}{formatMonto(tx.monto, tx.moneda)}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 mt-0.5">
          <p className="text-[13px] text-ios-gray truncate">
            {formatFecha(tx.fecha)} · {tx.banco}
          </p>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {denegada && (
              <span className="chip bg-ios-red/10 text-ios-red">Denegada</span>
            )}
            {excluida && (
              <span
                title="Excluida de totales"
                className="flex items-center justify-center w-5 h-5 rounded-full
                           bg-ios-gray5 dark:bg-surface-card-dark2"
              >
                <EyeOff size={11} className="text-ios-gray" />
              </span>
            )}
            <span
              className="chip font-medium"
              style={{ backgroundColor: color + '1A', color }}
            >
              {tx.categoria || 'Otros'}
            </span>
            {!selectionMode && (
              <ChevronRight size={14} className="text-ios-gray3 flex-shrink-0" />
            )}
          </div>
        </div>
      </div>
    </button>
  )
}
