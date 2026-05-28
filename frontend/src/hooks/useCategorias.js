import { useMemo } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { updateTransaccionesBatch, CATEGORIAS, CATEGORIA_COLORES, filtrarPorMes, parseFecha } from '../lib/supabase'
import { useAllTransacciones } from './useAllTransacciones'
import { useToast } from './useToast'

function getMesActual() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

// Normaliza la categoría: null y "Sin categoría" se tratan como "Otros".
const catNormalizada = (t) => {
  const c = t.categoria
  if (!c || c === 'Sin categoría') return 'Otros'
  return c
}

export function useCategorias() {
  const mes = getMesActual()
  const qc = useQueryClient()
  const { showToast } = useToast()

  const { transacciones: all, isLoading } = useAllTransacciones()
  const txs = useMemo(() => filtrarPorMes(all, mes), [all, mes])

  const resumen = useMemo(() => (
    CATEGORIAS.map(cat => {
      const txsCat = txs.filter(t => {
        const tc = catNormalizada(t)
        return tc === cat && t.estado !== 'DENEGADA' &&
               t.tipo !== 'DEPOSITO' && tc !== 'Ingresos' && !t.excluido
      })
      const total = txsCat.reduce((acc, t) => {
        const m = parseFloat(t.monto) || 0
        return acc + (t.moneda === 'CRC' ? m : m * 520)
      }, 0)
      return { categoria: cat, total, count: txsCat.length, color: CATEGORIA_COLORES[cat] }
    }).filter(c => c.total > 0).sort((a, b) => b.total - a.total)
  ), [txs])

  function getTransaccionesByCategoria(cat) {
    return txs
      .filter(t => catNormalizada(t) === cat)
      .sort((a, b) => {
        const da = parseFecha(a.fecha), db = parseFecha(b.fecha)
        if (!da && !db) return 0
        if (!da) return 1
        if (!db) return -1
        return db - da
      })
  }

  const bulkMutation = useMutation({
    mutationFn: ({ ids, categoria }) => updateTransaccionesBatch(ids, categoria),
    onSuccess: (_, variables) => {
      qc.invalidateQueries({ queryKey: ['transacciones'] })
      const cantidad = variables.ids.length
      showToast(cantidad === 1 ? '1 transacción movida' : `${cantidad} transacciones movidas`, 'success')
    },
    onError: () => showToast('Error al actualizar', 'error'),
  })

  const recategorizarLote = (ids, categoria) => bulkMutation.mutateAsync({ ids, categoria })

  return {
    resumen,
    isLoading,
    mes,
    getTransaccionesByCategoria,
    recategorizarLote,
    isBulkSaving: bulkMutation.isPending,
  }
}
