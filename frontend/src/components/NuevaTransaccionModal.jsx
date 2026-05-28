import { useState, useEffect, useRef } from 'react'
import { X, Tag } from 'lucide-react'
import { CATEGORIAS, CATEGORIA_COLORES, categorizarConReglas } from '../lib/supabase'
import { useCategorizationRules } from '../hooks/useCategorizationRules'

function todayYMD() {
  const d = new Date()
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}

function toStorageFecha(ymd) {
  const [y, m, d] = ymd.split('-')
  return `${d}/${m}/${y}`
}

export default function NuevaTransaccionModal({ onClose, onSave, isSaving }) {
  const [monto, setMonto] = useState('')
  const [moneda, setMoneda] = useState('CRC')
  const [comercio, setComercio] = useState('')
  const [categoria, setCategoria] = useState('Otros')
  const [categoriaManual, setCategoriaManual] = useState(false)
  const [fecha, setFecha] = useState(todayYMD())
  const [esGasto, setEsGasto] = useState(true)
  const sheetRef = useRef(null)
  const startY = useRef(null)

  const { reglas } = useCategorizationRules()

  useEffect(() => {
    if (!categoriaManual && comercio) {
      setCategoria(categorizarConReglas(comercio, reglas))
    }
  }, [comercio, categoriaManual, reglas])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (categoriaManual) return
    if (!esGasto) {
      setCategoria('Ingresos')
    } else {
      setCategoria(categorizarConReglas(comercio, reglas))
    }
  }, [esGasto])

  const handleTouchStart = (e) => { startY.current = e.touches[0].clientY }
  const handleTouchEnd = (e) => {
    if (startY.current === null) return
    const delta = e.changedTouches[0].clientY - startY.current
    if (delta > 80) onClose()
    startY.current = null
  }

  const montoNum = parseFloat(monto)
  const canSave = (
    !isSaving &&
    Number.isFinite(montoNum) && montoNum > 0 && montoNum < 1e9 &&
    comercio.trim().length > 0
  )

  function handleSave() {
    if (!canSave) return
    onSave({
      monto: montoNum,
      moneda,
      comercio: comercio.trim(),
      categoria,
      fecha: toStorageFecha(fecha),
      tipo: esGasto ? 'COMPRA' : 'DEPOSITO',
    })
  }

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
        {/* Handle bar */}
        <div
          className="flex justify-center pt-3 pb-2 cursor-grab"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <div className="w-[36px] h-[5px] bg-ios-gray4 dark:bg-surface-card-dark2 rounded-full" />
        </div>

        <div className="px-5 pb-8 pt-1">
          {/* Header */}
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-title3 font-bold text-black dark:text-white">Nueva transacción</h2>
            <button
              onClick={onClose}
              className="w-8 h-8 flex items-center justify-center rounded-full
                         bg-ios-gray6 dark:bg-surface-card-dark2
                         text-ios-gray active:opacity-60 transition-opacity"
              aria-label="Cerrar"
            >
              <X size={16} />
            </button>
          </div>

          {/* Tipo — toggle Gasto/Ingreso */}
          <div className="flex gap-2 mb-5">
            {[
              { label: 'Gasto',   value: true  },
              { label: 'Ingreso', value: false },
            ].map(({ label, value }) => (
              <button
                key={label}
                onClick={() => setEsGasto(value)}
                className={`flex-1 py-2 rounded-ios text-subhead font-semibold transition-colors ${
                  esGasto === value
                    ? value
                      ? 'bg-ios-blue text-white'
                      : 'bg-ios-green text-white'
                    : 'bg-ios-gray6 dark:bg-surface-card-dark2 text-ios-gray'
                }`}
              >
                {label}
              </button>
            ))}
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
                {['CRC', 'USD'].map(m => (
                  <button
                    key={m}
                    onClick={() => setMoneda(m)}
                    className={`chip text-xs font-semibold ${
                      moneda === m
                        ? 'bg-ios-blue text-white'
                        : 'bg-white dark:bg-surface-card-dark text-ios-gray'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Comercio */}
          <div className="mb-5">
            <label className="text-footnote font-semibold text-ios-gray mb-2 uppercase tracking-wide block">
              Comercio / Descripción
            </label>
            <input
              type="text"
              value={comercio}
              onChange={e => setComercio(e.target.value)}
              className="ios-input"
              placeholder="Ej: Pago de renta, Supermercado..."
            />
          </div>

          {/* Fecha */}
          <div className="mb-5">
            <label className="text-footnote font-semibold text-ios-gray mb-2 uppercase tracking-wide block">
              Fecha
            </label>
            <input
              type="date"
              value={fecha}
              onChange={e => setFecha(e.target.value)}
              className="ios-input"
            />
          </div>

          {/* Categoría */}
          <div className="mb-6">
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
                    onClick={() => { setCategoria(cat); setCategoriaManual(true) }}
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

          <button
            onClick={handleSave}
            disabled={!canSave}
            className="w-full btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSaving ? 'Guardando...' : 'Guardar transacción'}
          </button>
        </div>
      </div>
    </div>
  )
}
