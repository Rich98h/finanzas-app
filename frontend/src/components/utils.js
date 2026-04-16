import { parseFecha } from '../lib/supabase'

export function formatMonto(monto, moneda = 'CRC') {
  const n = parseFloat(monto) || 0
  if (moneda === 'USD') {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n)
  }
  return new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC', maximumFractionDigits: 0 }).format(n)
}

export function formatCRC(n) {
  return new Intl.NumberFormat('es-CR', { style: 'currency', currency: 'CRC', maximumFractionDigits: 0 }).format(n)
}

export function formatFecha(fechaStr) {
  if (!fechaStr) return ''
  const d = parseFecha(fechaStr)
  if (!d) return fechaStr
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const yyyy = d.getFullYear()
  return `${dd}/${mm}/${yyyy}`
}

export function getNombreMes(mesStr) {
  if (!mesStr) return ''
  const [year, month] = mesStr.split('-')
  const d = new Date(parseInt(year), parseInt(month) - 1, 1)
  return d.toLocaleDateString('es-CR', { month: 'long', year: 'numeric' })
}

export function getIniciales(nombre) {
  if (!nombre) return '?'
  const words = nombre.trim().split(' ')
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[1][0]).toUpperCase()
}
