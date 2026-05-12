// Helpers para decodificar el payload que devuelve Gmail API y limpiar texto HTML.

const reEncodingFixes = [
  ['Ã©', 'é'], ['Ã¡', 'á'], ['Ã­', 'í'], ['Ã³', 'ó'],
  ['Ãº', 'ú'], ['Ã±', 'ñ'], ['Ã?Â©', 'é'], ['Ã?Â¡', 'á'],
  ['Ã?Ân', 'ín'], ['Ã?Â', 'í'],
]

export function limpiarEncoding(texto) {
  let t = texto
  for (const [malo, bueno] of reEncodingFixes) t = t.split(malo).join(bueno)
  return t
}

// Decodifica base64url (Gmail usa - y _ en lugar de + y /).
function base64UrlDecode(input) {
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/')
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
  const bin = atob(padded)
  // Convertir a UTF-8 string.
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new TextDecoder('utf-8').decode(bytes)
}

// Camina el árbol de partes MIME buscando text/html o text/plain.
function findBody(part) {
  if (!part) return ''
  if (part.parts) {
    for (const child of part.parts) {
      const found = findBody(child)
      if (found) return found
    }
  }
  if (part.mimeType === 'text/html' || part.mimeType === 'text/plain') {
    const data = part.body?.data
    if (data) return base64UrlDecode(data)
  }
  return ''
}

export function decodificarContenido(emailCrudo) {
  return findBody(emailCrudo?.payload || {})
}

// Convierte HTML a texto plano usando DOMParser (disponible en browsers).
// En Node/tests podemos pasarle un texto que ya sea plano.
export function htmlAtexto(html) {
  if (typeof DOMParser === 'undefined') return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return doc.body?.textContent || ''
}

export function extraerTexto(emailCrudo) {
  const contenido = decodificarContenido(emailCrudo)
  let texto = htmlAtexto(contenido)
  texto = texto.replace(/\s+/g, ' ')
  return texto
}
