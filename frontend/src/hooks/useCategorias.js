import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchTransaccionesMes, updateTransaccionesBatch, CATEGORIAS, CATEGORIA_COLORES } from '../lib/supabase'
import { useToast } from './useToast'
import { useAuth } from '../auth/AuthContext.jsx'

function getMesActual() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function useCategorias() {
  const mes = getMesActual()
  const qc = useQueryClient()
  const { showToast } = useToast()
  const { user, dataKey } = useAuth()
  const userId = user?.id

  const { data: txs = [], isLoading } = useQuery({
    queryKey: ['transacciones', userId, mes],
    queryFn: () => fetchTransaccionesMes(mes, { dataKey, userId }),
    staleTime: 1000 * 60 * 5,
    enabled: !!(userId && dataKey),
  })

  // Normaliza la categoría: null y "Sin categoría" se tratan como "Otros".
  // Esto evita que transacciones nuevas (que vienen sin categoría asignada)
  // queden invisibles hasta que el usuario las recategorice.
  const catNormalizada = (t) => {
    const c = t.categoria
    if (!c || c === 'Sin categoría') return 'Otros'
    return c
  }

  const resumen = CATEGORIAS.map(cat => {
    const txsCat = txs.filter(t => {
      const tc = catNormalizada(t)
      return tc === cat && t.estado !== 'DENEGADA' &&
             t.tipo !== 'DEPOSITO' && tc !== 'Ingresos' &&
             !t.excluido
    })
    const total = txsCat.reduce((acc, t) => {
      const m = parseFloat(t.monto) || 0
      return acc + (t.moneda === 'CRC' ? m : m * 520)
    }, 0)
    return { categoria: cat, total, count: txsCat.length, color: CATEGORIA_COLORES[cat] }
  }).filter(c => c.total > 0).sort((a, b) => b.total - a.total)

  function getTransaccionesByCategoria(cat) {
    return txs
      .filter(t => catNormalizada(t) === cat)
      .sort((a, b) => new Date(b.fecha) - new Date(a.fecha))
  }

  // Mutación para recategorizar varias transacciones a la vez
  const bulkMutation = useMutation({
    mutationFn: ({ ids, categoria }) => updateTransaccionesBatch(ids, categoria),
    onSuccess: (_, variables) => {
      qc.invalidateQueries({ queryKey: ['transacciones'] })
      const cantidad = variables.ids.length
      showToast(
        cantidad === 1
          ? '1 transacción movida'
          : `${cantidad} transacciones movidas`,
        'success'
      )
    },
    onError: () => showToast('Error al actualizar', 'error'),
  })

  const recategorizarLote = (ids, categoria) =>
    bulkMutation.mutateAsync({ ids, categoria })

  return {
    resumen,
    isLoading,
    mes,
    getTransaccionesByCategoria,
    recategorizarLote,
    isBulkSaving: bulkMutation.isPending,
  }
}
