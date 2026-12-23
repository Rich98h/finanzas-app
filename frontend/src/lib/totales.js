import { CATEGORIAS } from './supabase'

// Reglas de qué suma y cómo se convierte. Inicio y Categorías usan estas
// mismas funciones: si cada pantalla tiene su copia, los totales se separan.

// Sin categoría, o con una que la app no conoce, cuenta como "Otros".
export function categoriaDe(t) {
  return CATEGORIAS.includes(t.categoria) ? t.categoria : 'Otros'
}

export function cuentaComoGasto(t) {
  return t.estado !== 'DENEGADA'
    && !t.excluido
    && t.tipo !== 'DEPOSITO'
    && categoriaDe(t) !== 'Ingresos'
}

export function montoEnCRC(t, tipoCambio) {
  const monto = parseFloat(t.monto) || 0
  return t.moneda === 'USD' ? monto * tipoCambio : monto
}
