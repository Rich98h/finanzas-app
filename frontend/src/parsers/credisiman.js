import { extraerTexto } from './email.js'

export function parsearCrediSiman(emailCrudo) {
  let texto = extraerTexto(emailCrudo)
  texto = texto.replace(/\*/g, '').replace(/\s+/g, ' ')

  const monto = texto.match(/por\s+(CRC|USD)\s+[\$¢]\s*([\d,]+\.[\d]{2})/)
  // Si no hay monto, no es transacción (puede ser OTP, login, etc.).
  if (!monto) return null

  const comercio = texto.match(/en\s+(.+?)\s+el d[ií]a/)
  const fecha = texto.match(/el d[ií]a\s+(\d{2}\/\d{2}\/\d{4})/)
  const hora = texto.match(/a las\s+(\d{2}:\d{2}\s+[AP]M)/)
  const tarjeta = texto.match(/CREDISIMAN VISA CLASICA\s+(\d{4})/)

  return {
    banco: 'CrediSiman',
    comercio: comercio?.[1]?.trim() || 'N/A',
    moneda: monto[1],
    monto: monto[2].replace(/,/g, ''),
    fecha: fecha?.[1] || 'N/A',
    hora: hora?.[1] || 'N/A',
    tipo: 'COMPRA',
    tarjeta: tarjeta ? `****${tarjeta[1]}` : 'N/A',
  }
}
