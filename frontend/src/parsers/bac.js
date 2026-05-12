import { extraerTexto, decodificarContenido } from './email.js'

export function parsearBac(emailCrudo) {
  const texto = extraerTexto(emailCrudo)

  const comercio = texto.match(/Comercio:\s*(.+?)\s*Ciudad/)
  const fecha = texto.match(/Fecha:\s*(.+?)\s*(VISA|MASTER)/)
  const monto = texto.match(/Monto:\s*(CRC|USD)\s*([\d,]*\.[\d]{2})/)
  const tipo = texto.match(/Tipo de Transacci[oó]n:\s*(\w+)/)
  const tarjeta = texto.match(/(VISA|MASTER)\*+(\d{4})/)

  return {
    banco: 'BAC',
    comercio: comercio?.[1]?.trim() || 'N/A',
    moneda: monto?.[1] || 'N/A',
    monto: monto ? monto[2].replace(/,/g, '') : 'N/A',
    fecha: fecha?.[1]?.trim() || 'N/A',
    tipo: tipo?.[1]?.trim() || 'N/A',
    tarjeta: tarjeta ? `${tarjeta[1]} ****${tarjeta[2]}` : 'N/A',
  }
}

export function parsearBacSinpe(emailCrudo) {
  const texto = extraerTexto(emailCrudo)

  const referencia = texto.match(/número de referencia\s*(\S+),/)
  const monto = texto.match(/monto de\s*([\d,]+\.?\d*)\s*Colones/)
  const fecha = texto.match(/Día y hora:\s*(\d{2}\/\d{2}\/\d{4})/)
  const iban = texto.match(/cuenta IBAN\s*(\S+)\s*por/)

  return {
    banco: 'BAC',
    comercio: referencia ? `SINPE ${referencia[1].slice(0, 10)}...` : 'Transferencia SINPE',
    moneda: 'CRC',
    monto: monto ? monto[1].replace(/,/g, '') : 'N/A',
    fecha: fecha?.[1] || 'N/A',
    tipo: 'SINPE',
    tarjeta: iban?.[1] || 'N/A',
    estado: 'Aprobada',
  }
}
