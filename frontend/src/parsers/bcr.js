import { decodificarContenido, extraerTexto, limpiarEncoding } from './email.js'

const MONEDAS_BCR = {
  'COLON COSTA RICA': 'CRC',
  'US DOLLAR': 'USD',
}

// Parser de tarjetas BCR — usa la primera fila de 7 celdas de la tabla HTML.
export function parsearBcr(emailCrudo) {
  const html = decodificarContenido(emailCrudo)
  if (typeof DOMParser === 'undefined') {
    return { banco: 'BCR', comercio: 'N/A', moneda: 'N/A', monto: 'N/A', fecha: 'N/A', tipo: 'COMPRA', tarjeta: 'N/A', estado: 'N/A' }
  }
  const doc = new DOMParser().parseFromString(html, 'text/html')
  let datosFila = null
  for (const tr of doc.querySelectorAll('tr')) {
    const tds = tr.querySelectorAll('td')
    if (tds.length === 7) {
      datosFila = Array.from(tds).map(td => (td.textContent || '').trim())
      break
    }
  }
  const fullText = (doc.body?.textContent || '')
  const tarjeta = fullText.match(/\*{4}-\*{4}-\*{4}-(\d{4})/)

  if (!datosFila) {
    return { banco: 'BCR', comercio: 'N/A', moneda: 'N/A', monto: 'N/A', fecha: 'N/A', tipo: 'COMPRA', tarjeta: 'N/A', estado: 'N/A' }
  }

  const monedaRaw = datosFila[4] || 'N/A'
  return {
    banco: 'BCR',
    comercio: datosFila[5] || 'N/A',
    moneda: MONEDAS_BCR[monedaRaw] || monedaRaw,
    monto: (datosFila[3] || 'N/A').replace(/,/g, ''),
    fecha: datosFila[0] || 'N/A',
    tipo: 'COMPRA',
    tarjeta: tarjeta ? `****${tarjeta[1]}` : 'N/A',
    estado: datosFila[6] || 'N/A',
  }
}

export function parsearBcrDebito(emailCrudo) {
  let texto = extraerTexto(emailCrudo)
  texto = limpiarEncoding(texto)

  if (!texto.includes('Monto:')) return null

  const esAcreditado = texto.toLowerCase().includes('se le ha acreditado')
  let tipo, entidad
  if (esAcreditado) {
    tipo = 'DEPOSITO'
    entidad = texto.match(/Entidad destino:\s*(.+?)\s*Monto/)
  } else {
    tipo = 'SINPE'
    entidad = texto.match(/Entidad Origen:\s*(.+?)\s*Monto/)
  }

  const monto = texto.match(/Monto:\s*([\d,]+\.?\d*)\s*Colones/)
  const fecha = texto.match(/realizada el\s*(\d{2}\/\d{2}\/\d{4})/)
  const descripcion = texto.match(/Descripción:\s*(.+?)\s*Esta transacción/)

  let comercio
  if (descripcion) comercio = descripcion[1].trim()
  else if (entidad) comercio = entidad[1].trim()
  else comercio = 'Transferencia BCR'

  return {
    banco: 'BCR',
    comercio,
    moneda: 'CRC',
    monto: monto ? monto[1].replace(/,/g, '') : 'N/A',
    fecha: fecha?.[1] || 'N/A',
    tipo,
    tarjeta: 'N/A',
    estado: 'Aprobada',
  }
}

export function parsearBcrSinpe(emailCrudo) {
  const texto = extraerTexto(emailCrudo)
  if (!texto.includes('Monto:')) return null

  const monto = texto.match(/Monto:\s*([\d,]+\.?\d*)/)
  const fecha = texto.match(/realizada el\s*(\d{2}\/\d{2}\/\d{4})/)
  const motivo = texto.match(/Motivo:\s*(.+?)\s*Esta transacci/)
  const origen = texto.match(/Nombre cliente origen:\s*(.+?)\s*Entidad/)

  let comercio
  if (motivo) comercio = motivo[1].trim()
  else if (origen) comercio = `SINPE de ${origen[1].trim()}`
  else comercio = 'SINPE Móvil BCR'

  return {
    banco: 'BCR',
    comercio,
    moneda: 'CRC',
    monto: monto ? monto[1].replace(/,/g, '') : 'N/A',
    fecha: fecha?.[1] || 'N/A',
    tipo: 'SINPE',
    tarjeta: 'N/A',
    estado: 'Aprobada',
  }
}
