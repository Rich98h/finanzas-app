import { useState } from 'react'
import { X, Trash2, Plus, Wand2 } from 'lucide-react'
import { CATEGORIAS, CATEGORIA_COLORES } from '../lib/supabase'
import { useCategorizationRules } from '../hooks/useCategorizationRules'
import { useAllTransacciones } from '../hooks/useAllTransacciones'

export default function ReglasCategorias({ onClose }) {
  const { reglas, agregarRegla, eliminarRegla, reaplicarReglas, isSaving, isReapplying } = useCategorizationRules()
  const { transacciones } = useAllTransacciones()
  const [pattern, setPattern] = useState('')
  const [categoria, setCategoria] = useState('Otros')

  const canAdd = pattern.trim().length > 0 && !isSaving

  function handleAdd() {
    if (!canAdd) return
    agregarRegla(pattern, categoria)
    setPattern('')
  }

  return (
    <div className="fixed inset-0 z-50 bg-surface-light dark:bg-surface-dark animate-slide-in overflow-y-auto">
      {/* Header */}
      <div
        className="sticky top-0 bg-white/90 dark:bg-black/90 border-b border-ios-gray5 dark:border-surface-card-dark
                   px-4 py-3 flex items-center gap-3"
        style={{ backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' }}
      >
        <button
          onClick={onClose}
          className="w-8 h-8 flex items-center justify-center rounded-full
                     bg-ios-gray6 dark:bg-surface-card-dark2 text-black dark:text-white"
          aria-label="Cerrar"
        >
          <X size={16} />
        </button>
        <h2 className="text-headline font-semibold text-black dark:text-white flex-1">Reglas de categorización</h2>
      </div>

      <div className="px-4 pt-4 max-w-md mx-auto pb-28">
        {/* Form de alta */}
        <div className="card p-4 mb-4">
          <label className="text-footnote font-semibold text-ios-gray mb-2 uppercase tracking-wide block">
            Si el comercio contiene…
          </label>
          <input
            type="text"
            value={pattern}
            onChange={e => setPattern(e.target.value)}
            placeholder="Ej: UBER, MAXIPALI..."
            className="ios-input mb-3"
          />
          <label className="text-footnote font-semibold text-ios-gray mb-2 uppercase tracking-wide block">
            …asignar categoría
          </label>
          <div className="flex flex-wrap gap-2 mb-4">
            {CATEGORIAS.map(cat => {
              const c = CATEGORIA_COLORES[cat]
              const active = categoria === cat
              return (
                <button
                  key={cat}
                  onClick={() => setCategoria(cat)}
                  className="chip font-semibold active:scale-95 transition-all"
                  style={active ? { backgroundColor: c, color: '#fff' } : { backgroundColor: c + '1A', color: c }}
                >
                  {cat}
                </button>
              )
            })}
          </div>
          <button
            onClick={handleAdd}
            disabled={!canAdd}
            className="w-full btn-primary flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Plus size={18} /> Agregar regla
          </button>
        </div>

        {/* Re-aplicar */}
        <button
          onClick={() => reaplicarReglas(transacciones)}
          disabled={isReapplying || reglas.length === 0}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-ios mb-4
                     bg-ios-gray6 dark:bg-surface-card-dark2 text-ios-blue font-semibold text-subhead
                     disabled:opacity-40 active:opacity-70 transition-opacity"
        >
          <Wand2 size={18} />
          {isReapplying ? 'Re-aplicando...' : 'Re-aplicar reglas a las existentes'}
        </button>

        {/* Lista de reglas */}
        {reglas.length === 0 ? (
          <p className="text-center text-ios-gray text-subhead py-8">Todavía no tenés reglas.</p>
        ) : (
          <div className="card overflow-hidden">
            {reglas.map((r, i) => {
              const c = CATEGORIA_COLORES[r.categoria] || '#8E8E93'
              return (
                <div key={r.id}>
                  <div className="flex items-center gap-3 px-4 py-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-subhead font-medium text-black dark:text-white truncate">"{r.pattern}"</p>
                      <span className="chip mt-1 font-semibold" style={{ backgroundColor: c + '1A', color: c }}>
                        {r.categoria}
                      </span>
                    </div>
                    <button
                      onClick={() => eliminarRegla(r.id)}
                      className="w-8 h-8 flex items-center justify-center rounded-full text-ios-red active:opacity-60"
                      aria-label="Borrar regla"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                  {i < reglas.length - 1 && <div className="h-px bg-ios-gray5 dark:bg-surface-card-dark2 ml-4" />}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
