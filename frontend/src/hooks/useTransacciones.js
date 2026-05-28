import { useState, useCallback, useMemo } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  parseFecha, updateTransaccion, categorizarAutomatico,
  crearTransaccion as crearTransaccionDB, deleteTransaccion,
  actualizarTransaccionCompleta,
} from '../lib/supabase'
import { getMasterKey } from '../crypto/keys'
import { useAllTransacciones } from './useAllTransacciones'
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

  const { transacciones: all, isLoading, refetch } = useAllTransacciones()

  const transacciones = useMemo(() => {
    let rows = all
    if (filtros.banco)     rows = rows.filter(r => r.banco === filtros.banco)
    if (filtros.moneda)    rows = rows.filter(r => r.moneda === filtros.moneda)
    if (filtros.tipo)      rows = rows.filter(r => r.tipo === filtros.tipo)
    if (filtros.categoria) rows = rows.filter(r => r.categoria === filtros.categoria)
    if (filtros.busqueda) {
      const term = filtros.busqueda.toLowerCase()
      rows = rows.filter(r => (r.comercio || '').toLowerCase().includes(term))
    }
    if (filtros.mes) {
      const [year, month] = filtros.mes.split('-').map(Number)
      rows = rows.filter(r => {
        const d = parseFecha(r.fecha)
        return d && d.getFullYear() === year && d.getMonth() + 1 === month
      })
    }
    return [...rows].sort((a, b) => {
      const da = parseFecha(a.fecha), db = parseFecha(b.fecha)
      if (!da && !db) return 0
      if (!da) return 1
      if (!db) return -1
      return db - da
    })
  }, [all, filtros])

  const bancos = useMemo(
    () => [...new Set(all.map(r => r.banco).filter(Boolean))].sort(),
    [all]
  )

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
      showToast('Transacción agregada', 'success')
    },
    onError: (err) => showToast(err.message || 'Error al agregar', 'error'),
  })

  const eliminarMutation = useMutation({
    mutationFn: (id) => deleteTransaccion(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['transacciones'] })
      showToast('Transacción eliminada', 'success')
    },
    onError: () => showToast('Error al eliminar', 'error'),
  })

  const editarMutation = useMutation({
    mutationFn: ({ id, campos }) => actualizarTransaccionCompleta(id, campos, getMasterKey()),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['transacciones'] })
      showToast('Transacción actualizada', 'success')
    },
    onError: (err) => showToast(err.message || 'Error al actualizar', 'error'),
  })

  const editarTransaccion = useCallback((id, campos) => {
    editarMutation.mutate({ id, campos })
  }, [editarMutation])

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
    editarTransaccion,
    isEditing: editarMutation.isPending,
  }
}
