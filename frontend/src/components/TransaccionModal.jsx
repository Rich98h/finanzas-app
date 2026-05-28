import { useState, useEffect, useRef } from 'react'
import { Tag, Edit3, EyeOff, Trash2, Calendar } from 'lucide-react'
import { CATEGORIAS, CATEGORIA_COLORES } from '../lib/supabase'
import { getIniciales, fechaToYMD, ymdToStorage } from './utils'

const TIPOS = [
  { value: 'COMPRA',   label: 'Compra' },
  { value: 'SINPE',    label: 'SINPE' },
  { value: 'DEPOSITO', label: 'Depósito' },
]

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
  const [monto, setMonto] = useState('')
  const [moneda, setMoneda] = useState('CRC')
  const [comercio, setComercio] = useState('')
  const [categoria, setCategoria] = useState('Otros')
  const [fecha, setFecha] = useState('')
  const [tipo, setTipo] = useState('COMPRA')
  const [excluido, setExcluido] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const sheetRef = useRef(null)
  const startY = useRef(null)

  useEffect(() => {
    if (tx) {
      setMonto(tx.monto != null ? String(tx.monto) : '')
      setMoneda(tx.moneda || 'CRC')
      setComercio(tx.comercio || '')
      setCategoria(tx.categoria || 'Otros')
      setFecha(fechaToYMD(tx.fecha))
      setTipo(tx.tipo || 'COMPRA')
      setExcluido(Boolean(tx.excluido))
      setConfirmando(false)
    }
  }, [tx])

  const handleTouchStart = (e) => { startY.current = e.touches[0].clientY }
  const handleTouchEnd = (e) => {
    if (startY.current === null) return
    const delta = e.changedTouches[0].clientY - startY.current
    if (delta > 80) onClose()
    startY.current = null
  }

  if (!tx) return null

  const montoNum = parseFloat(monto)
  const canSave = (
    !isSaving &&
    Number.isFinite(montoNum) && montoNum > 0 && montoNum < 1e9 &&
    comercio.trim().length > 0 &&
    fecha.length > 0
  )

  function handleSave() {
    if (!canSave) return
    onSave(tx.id, {
      monto: montoNum,
      moneda,
      comercio: comercio.trim(),
      categoria,
      fecha: ymdToStorage(fecha),
      tipo,
      excluido,
    })
    onClose()
  }

  const denegada = tx.estado === 'DENEGADA'
  const color = CATEGORIA_COLORES[categoria] || '#8E8E93'
  const iniciales = getIniciales(comercio)

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div
        className="absolute inset-0 bg-black/50 animate-fade-in"
        style={{ backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' }}
        onClick={onClose}
      />
      <div
        ref={sheetRef}
        className="relative w-full max-w-md bg-white dark:bg-surface-card-dark
                   rounded-t-[20px] shadow-sheet animate-slide-up
                   max-h-[92vh] overflow-y-auto"
      >
        {/* Handle bar (swipe solo acá) */}
        <div
          className="flex justify-center pt-3 pb-2 cursor-grab"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <div className="w-[36px] h-[5px] bg-ios-gray4 dark:bg-surface-card-dark2 rounded-full" />
        </div>

        <div className="px-5 pb-8 pt-1">
          {/* Avatar + banco/tarjeta */}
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
                {comercio || 'Sin nombre'}
              </p>
              <p className="text-footnote text-ios-gray mt-0.5">
                {tx.banco} · {tx.tarjeta || 's/tarjeta'}
              </p>
              {denegada && (
                <span className="chip bg-ios-red/10 text-ios-red mt-1">Denegada</span>
              )}
            </div>
          </div>

          {/* Monto + moneda */}
          <div className="bg-ios-gray6 dark:bg-surface-card-dark2 rounded-card p-4 mb-5">
            <div className="flex items-center gap-3">
              <input
                type="number"
                inputMode="decimal"
                value={monto}
                onChange={e => setMonto(e.target.value)}
                placeholder="0.00"
                className="flex-1 bg-transparent text-title1 font-bold text-black dark:text-white
                           border-0 focus:outline-none placeholder-ios-gray3"
              />
              <div className="flex gap-1">
                {['CRC', 'USD'].map(mo => (
                  <button
                    key={mo}
                    onClick={() => setMoneda(mo)}
                    className={`chip text-xs font-semibold ${
                      moneda === mo
                        ? 'bg-ios-blue text-white'
                        : 'bg-white dark:bg-surface-card-dark text-ios-gray'
                    }`}
                  >
                    {mo}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Tipo */}
          <div className="flex gap-2 mb-5">
            {TIPOS.map(t => (
              <button
                key={t.value}
                onClick={() => setTipo(t.value)}
                className={`flex-1 py-2 rounded-ios text-subhead font-semibold transition-colors ${
                  tipo === t.value
                    ? 'bg-ios-blue text-white'
                    : 'bg-ios-gray6 dark:bg-surface-card-dark2 text-ios-gray'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Comercio */}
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

          {/* Fecha */}
          <div className="mb-5">
            <label className="flex items-center gap-1.5 text-footnote font-semibold text-ios-gray mb-2 uppercase tracking-wide">
              <Calendar size={12} /> Fecha
            </label>
            <input
              type="date"
              value={fecha}
              onChange={e => setFecha(e.target.value)}
              className="ios-input"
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
                    style={isActive ? { backgroundColor: c, color: '#fff' } : { backgroundColor: c + '1A', color: c }}
                  >
                    {cat}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Excluir de totales */}
          <div className="bg-ios-gray6 dark:bg-surface-card-dark2 rounded-card p-4 mb-6 flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-white dark:bg-surface-card-dark flex items-center justify-center flex-shrink-0">
              <EyeOff size={16} className="text-ios-gray" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-subhead font-semibold text-black dark:text-white">Excluir de totales</p>
              <p className="text-caption1 text-ios-gray leading-tight mt-0.5">
                Útil para transferencias entre tus cuentas o reembolsos
              </p>
            </div>
            <ToggleSwitch checked={excluido} onChange={setExcluido} />
          </div>

          <button
            onClick={handleSave}
            disabled={!canSave}
            className="w-full btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSaving ? 'Guardando...' : 'Guardar cambios'}
          </button>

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
