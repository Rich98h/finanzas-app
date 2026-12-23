import { useMemo } from 'react'
import { CATEGORIA_COLORES, parseFecha, filtrarPorMes } from '../lib/supabase'
import { categoriaDe, cuentaComoGasto, montoEnCRC } from '../lib/totales'
import { useAllTransacciones } from './useAllTransacciones'
import { useTipoCambio } from './useTipoCambio'

function getMesStr(offset = 0) {
  const d = new Date()
  d.setMonth(d.getMonth() + offset)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}`
}

function calcTotales(txs, tipoCambio) {
  let crc = 0, usd = 0
  for (const t of txs) {
    if (!cuentaComoGasto(t)) continue
    const monto = parseFloat(t.monto) || 0
    if (t.moneda === 'USD') usd += monto
    else crc += monto
  }
  const totalUnificado = crc + usd * tipoCambio
  return { crc, usd, totalUnificado }
}

function calcTopComercios(txs, tipoCambio) {
  const map = {}
  for (const t of txs) {
    if (!cuentaComoGasto(t) || t.tipo !== 'COMPRA') continue
    const key = t.comercio || 'Desconocido'
    map[key] = (map[key] || 0) + montoEnCRC(t, tipoCambio)
  }
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([nombre, total]) => ({ nombre, total }))
}

function calcCategoriasDonut(txs, tipoCambio) {
  const map = {}
  for (const t of txs) {
    if (!cuentaComoGasto(t)) continue
    const cat = categoriaDe(t)
    map[cat] = (map[cat] || 0) + montoEnCRC(t, tipoCambio)
  }
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .map(([name, value]) => ({ name, value, color: CATEGORIA_COLORES[name] || '#9CA3AF' }))
}

function calcGastosSemanas(txs, tipoCambio) {
  const semanas = [
    { name: 'Sem 1', total: 0, dias: [1, 7] },
    { name: 'Sem 2', total: 0, dias: [8, 14] },
    { name: 'Sem 3', total: 0, dias: [15, 21] },
    { name: 'Sem 4', total: 0, dias: [22, 31] },
  ]
  for (const t of txs) {
    if (!cuentaComoGasto(t)) continue
    const fechaObj = parseFecha(t.fecha)
    if (!fechaObj) continue
    const dia = fechaObj.getDate()
    const monto = montoEnCRC(t, tipoCambio)
    for (const s of semanas) {
      if (dia >= s.dias[0] && dia <= s.dias[1]) { s.total += monto; break }
    }
  }
  return semanas.map(s => ({ name: s.name, total: Math.round(s.total) }))
}

export function useDashboard() {
  const mesActual = getMesStr(0)
  const mesAnterior = getMesStr(-1)

  const tipoCambio = useTipoCambio()

  const { transacciones: all, isLoading } = useAllTransacciones()

  const txActual   = useMemo(() => filtrarPorMes(all, mesActual),   [all, mesActual])
  const txAnterior = useMemo(() => filtrarPorMes(all, mesAnterior), [all, mesAnterior])

  const totalesActual    = useMemo(() => calcTotales(txActual, tipoCambio),   [txActual, tipoCambio])
  const totalesAnterior  = useMemo(() => calcTotales(txAnterior, tipoCambio), [txAnterior, tipoCambio])
  const topComercios     = useMemo(() => calcTopComercios(txActual, tipoCambio),    [txActual, tipoCambio])
  const categoriasDonut  = useMemo(() => calcCategoriasDonut(txActual, tipoCambio), [txActual, tipoCambio])
  const gastosSemanas    = useMemo(() => calcGastosSemanas(txActual, tipoCambio),   [txActual, tipoCambio])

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
