import { useState, useCallback } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  fetchTransacciones, fetchBancos, updateTransaccion, categorizarAutomatico,
  crearTransaccion as crearTransaccionDB, deleteTransaccion,
} from '../lib/supabase'
import { getMasterKey, isUnlocked } from '../crypto/keys'
import { useToast } from './useToast'

function getMesActual() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function useTransacciones() {
  const qc = useQueryClient()
  const { showToast } = useToast()

  const [filtros, setFiltros] = useState({
    mes: getMesActual(),
    banco: '',
    moneda: '',
    tipo: '',
    categoria: '',
    busqueda: '',
  })

  const queryKey = ['transacciones-lista', filtros, isUnlocked()]

  const { data: transacciones = [], isLoading, refetch } = useQuery({
    queryKey,
    queryFn: () => fetchTransacciones(filtros, getMasterKey()),
    staleTime: 1000 * 60 * 2,
  })

  const { data: bancos = [] } = useQuery({
    queryKey: ['bancos'],
    queryFn: fetchBancos,
    staleTime: 1000 * 60 * 60,
  })

  const mutation = useMutation({
    mutationFn: ({ id, campos }) => updateTransaccion(id, campos),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ['transacciones'] })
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

  const crearMutation = useMutation({
    mutationFn: (campos) => crearTransaccionDB(campos, getMasterKey()),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['transacciones'] })
      qc.invalidateQueries({ queryKey: ['transacciones-lista'] })
      showToast('Transacción agregada', 'success')
    },
    onError: (err) => showToast(err.message || 'Error al agregar', 'error'),
  })

  const eliminarMutation = useMutation({
    mutationFn: (id) => deleteTransaccion(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['transacciones'] })
      qc.invalidateQueries({ queryKey: ['transacciones-lista'] })
      showToast('Transacción eliminada', 'success')
    },
    onError: () => showToast('Error al eliminar', 'error'),
  })

  const crearTransaccion = useCallback((campos) => {
    crearMutation.mutate(campos)
  }, [crearMutation])

  const eliminarTransaccion = useCallback((id) => {
    eliminarMutation.mutate(id)
  }, [eliminarMutation])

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
    crearTransaccion,
    eliminarTransaccion,
    isCreating: crearMutation.isPending,
    isDeleting: eliminarMutation.isPending,
  }
}
