import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { getTipoCambio, CATEGORIA_COLORES, parseFecha, filtrarPorMes } from '../lib/supabase'
import { useAllTransacciones } from './useAllTransacciones'

function getMesStr(offset = 0) {
  const d = new Date()
  d.setMonth(d.getMonth() + offset)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

// Filtros comunes que excluyen una transacción de los cálculos del dashboard.
// Centralizado en una sola función para que cualquier cálculo nuevo respete
// la misma lógica.
function deberiaContar(t, { permitirIngresos = false, soloCompras = false } = {}) {
  if (t.estado === 'DENEGADA') return false
  if (t.excluido) return false
  if (soloCompras && t.tipo !== 'COMPRA') return false
  if (!permitirIngresos && (t.tipo === 'DEPOSITO' || t.categoria === 'Ingresos')) return false
  return true
}

function calcTotales(txs, tipoCambio) {
  let crc = 0, usd = 0
  for (const t of txs) {
    if (!deberiaContar(t)) continue
    const monto = parseFloat(t.monto) || 0
    if (t.moneda === 'USD') usd += monto
    else crc += monto
  }
  const totalUnificado = crc + usd * tipoCambio
  return { crc, usd, totalUnificado }
}

function calcTopComercios(txs) {
  const map = {}
  for (const t of txs) {
    if (!deberiaContar(t, { soloCompras: true })) continue
    const key = t.comercio || 'Desconocido'
    const monto = parseFloat(t.monto) || 0
    map[key] = (map[key] || 0) + (t.moneda === 'CRC' ? monto : monto * 520)
  }
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([nombre, total]) => ({ nombre, total }))
}

function calcCategoriasDonut(txs) {
  const map = {}
  for (const t of txs) {
    if (!deberiaContar(t)) continue
    const cat = t.categoria || 'Otros'
    const monto = parseFloat(t.monto) || 0
    map[cat] = (map[cat] || 0) + (t.moneda === 'CRC' ? monto : monto * 520)
  }
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .map(([name, value]) => ({ name, value, color: CATEGORIA_COLORES[name] || '#9CA3AF' }))
}

function calcGastosSemanas(txs, mesStr) {
  const semanas = [
    { name: 'Sem 1', total: 0, dias: [1, 7] },
    { name: 'Sem 2', total: 0, dias: [8, 14] },
    { name: 'Sem 3', total: 0, dias: [15, 21] },
    { name: 'Sem 4', total: 0, dias: [22, 31] },
  ]
  for (const t of txs) {
    if (!deberiaContar(t)) continue
    const fechaObj = parseFecha(t.fecha)
    if (!fechaObj) continue
    const dia = fechaObj.getDate()
    const monto = parseFloat(t.monto) || 0
    const montoNorm = t.moneda === 'CRC' ? monto : monto * 520
    for (const s of semanas) {
      if (dia >= s.dias[0] && dia <= s.dias[1]) { s.total += montoNorm; break }
    }
  }
  return semanas.map(s => ({ name: s.name, total: Math.round(s.total) }))
}

export function useDashboard() {
  const mesActual = getMesStr(0)
  const mesAnterior = getMesStr(-1)

  const { data: tipoCambio = 520 } = useQuery({
    queryKey: ['tipoCambio'],
    queryFn: getTipoCambio,
    staleTime: 1000 * 60 * 60,
  })

  const { transacciones: all, isLoading } = useAllTransacciones()

  const txActual   = useMemo(() => filtrarPorMes(all, mesActual),   [all, mesActual])
  const txAnterior = useMemo(() => filtrarPorMes(all, mesAnterior), [all, mesAnterior])

  const totalesActual    = useMemo(() => calcTotales(txActual, tipoCambio),   [txActual, tipoCambio])
  const totalesAnterior  = useMemo(() => calcTotales(txAnterior, tipoCambio), [txAnterior, tipoCambio])
  const topComercios     = useMemo(() => calcTopComercios(txActual),          [txActual])
  const categoriasDonut  = useMemo(() => calcCategoriasDonut(txActual),        [txActual])
  const gastosSemanas    = useMemo(() => calcGastosSemanas(txActual, mesActual), [txActual, mesActual])

  const diferencia = totalesActual.totalUnificado - totalesAnterior.totalUnificado
  const porcentajeDif = totalesAnterior.totalUnificado
    ? (diferencia / totalesAnterior.totalUnificado) * 100
    : 0

  return {
    isLoading,
    mesActual,
    tipoCambio,
    totalesActual,
    totalesAnterior,
    diferencia,
    porcentajeDif,
    topComercios,
    categoriasDonut,
    gastosSemanas,
    totalTxActual: txActual.length,
  }
}
