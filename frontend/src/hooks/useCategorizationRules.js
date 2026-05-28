import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchReglas, agregarRegla, eliminarRegla } from '../lib/categorizationRules'
import { updateTransaccionesBatch, categorizarConReglas } from '../lib/supabase'
import { useToast } from './useToast'

export function useCategorizationRules() {
  const qc = useQueryClient()
  const { showToast } = useToast()

  const { data: reglas = [], isLoading } = useQuery({
    queryKey: ['categorization-rules'],
    queryFn: fetchReglas,
    staleTime: 1000 * 60 * 10,
  })

  const addMutation = useMutation({
    mutationFn: ({ pattern, categoria }) => agregarRegla(pattern, categoria),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['categorization-rules'] })
      showToast('Regla agregada', 'success')
    },
    onError: (err) => {
      const dup = err?.code === '23505' || (err?.message || '').toLowerCase().includes('duplicate')
      showToast(dup ? 'Ya existe una regla con ese texto' : 'Error al agregar regla', 'error')
    },
  })

  const delMutation = useMutation({
    mutationFn: (id) => eliminarRegla(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['categorization-rules'] })
      showToast('Regla eliminada', 'success')
    },
    onError: () => showToast('Error al eliminar', 'error'),
  })

  // Recategoriza las transacciones cargadas según las reglas;
  // actualiza en lote (por grupo de categoría) las que cambian.
  const reapplyMutation = useMutation({
    mutationFn: async (transacciones) => {
      // Solo aplica a gastos reales: no toca DENEGADA, ingresos (DEPOSITO/Ingresos),
      // ni transacciones excluidas. Evita que una regla como "SINPE → Transferencias"
      // convierta un ingreso por SINPE en un gasto.
      const grupos = {}
      for (const t of transacciones) {
        if (t.estado === 'DENEGADA') continue
        if (t.tipo === 'DEPOSITO') continue
        if (t.categoria === 'Ingresos') continue
        if (t.excluido) continue
        const nueva = categorizarConReglas(t.comercio, reglas)
        if (nueva && nueva !== t.categoria) (grupos[nueva] ||= []).push(t.id)
      }
      let total = 0
      for (const [categoria, ids] of Object.entries(grupos)) {
        await updateTransaccionesBatch(ids, categoria)
        total += ids.length
      }
      return total
    },
    onSuccess: (total) => {
      qc.invalidateQueries({ queryKey: ['transacciones'] })
      showToast(total ? `${total} transacciones recategorizadas` : 'Nada que cambiar', 'success')
    },
    onError: () => showToast('Error al re-aplicar', 'error'),
  })

  return {
    reglas,
    isLoading,
    agregarRegla: (pattern, categoria) => addMutation.mutate({ pattern, categoria }),
    eliminarRegla: (id) => delMutation.mutate(id),
    reaplicarReglas: (transacciones) => reapplyMutation.mutate(transacciones),
    isSaving: addMutation.isPending || delMutation.isPending,
    isReapplying: reapplyMutation.isPending,
  }
}
