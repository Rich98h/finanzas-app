import { useQuery } from '@tanstack/react-query'
import { fetchTransaccionesMes, CATEGORIAS, CATEGORIA_COLORES } from '../lib/supabase'

function getMesActual() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function useCategorias() {
  const mes = getMesActual()

  const { data: txs = [], isLoading } = useQuery({
    queryKey: ['transacciones', mes],
    queryFn: () => fetchTransaccionesMes(mes),
    staleTime: 1000 * 60 * 5,
  })

  const resumen = CATEGORIAS.map(cat => {
    const txsCat = txs.filter(t =>
      t.categoria === cat && t.estado !== 'DENEGADA' &&
      t.tipo !== 'DEPOSITO' && t.categoria !== 'Ingresos'
    )
    const total = txsCat.reduce((acc, t) => {
      const m = parseFloat(t.monto) || 0
      return acc + (t.moneda === 'CRC' ? m : m * 520)
    }, 0)
    return { categoria: cat, total, count: txsCat.length, color: CATEGORIA_COLORES[cat] }
  }).filter(c => c.total > 0).sort((a, b) => b.total - a.total)

  function getTransaccionesByCategoria(cat) {
    return txs
      .filter(t => t.categoria === cat)
      .sort((a, b) => new Date(b.fecha) - new Date(a.fecha))
  }

  return { resumen, isLoading, mes, getTransaccionesByCategoria }
}
