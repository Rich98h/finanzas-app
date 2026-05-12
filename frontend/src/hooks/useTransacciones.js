import { useState, useCallback } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchTransacciones, fetchBancos, updateTransaccion, categorizarAutomatico } from '../lib/supabase'
import { useToast } from './useToast'
import { useAuth } from '../auth/AuthContext.jsx'

function getMesActual() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function useTransacciones() {
  const qc = useQueryClient()
  const { showToast } = useToast()
  const { user, dataKey } = useAuth()
  const userId = user?.id
  const enabled = !!(userId && dataKey)

  const [filtros, setFiltros] = useState({
    mes: getMesActual(),
    banco: '',
    moneda: '',
    tipo: '',
    categoria: '',
    busqueda: '',
  })

  const queryKey = ['transacciones-lista', userId, filtros]

  const { data: transacciones = [], isLoading, refetch } = useQuery({
    queryKey,
    queryFn: () => fetchTransacciones({ ...filtros, dataKey, userId }),
    staleTime: 1000 * 60 * 2,
    enabled,
  })

  const { data: bancos = [] } = useQuery({
    queryKey: ['bancos', userId],
    queryFn: () => fetchBancos(userId),
    staleTime: 1000 * 60 * 60,
    enabled: !!userId,
  })

  const mutation = useMutation({
    mutationFn: ({ id, campos }) => updateTransaccion(id, campos, dataKey),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['transacciones'] })
      qc.invalidateQueries({ queryKey: ['transacciones-lista'] })
      showToast('Transacción actualizada', 'success')
    },
    onError: () => showToast('Error al actualizar', 'error'),
  })

  const actualizarTransaccion = useCallback((id, campos) => {
    if (campos.comercio && !campos.categoria) {
      campos.categoria = categorizarAutomatico(campos.comercio)
    }
    mutation.mutate({ id, campos })
  }, [mutation])

  const setFiltro = useCallback((key, value) => {
    setFiltros(prev => ({ ...prev, [key]: value }))
  }, [])

  const limpiarFiltros = useCallback(() => {
    setFiltros({ mes: getMesActual(), banco: '', moneda: '', tipo: '', categoria: '', busqueda: '' })
  }, [])

  return {
    transacciones,
    isLoading,
    filtros,
    setFiltro,
    limpiarFiltros,
    bancos,
    actualizarTransaccion,
    isSaving: mutation.isPending,
    refetch,
  }
}
