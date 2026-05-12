// Helpers de codificación entre Uint8Array, base64 y texto.

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

export function strToBytes(str) {
  return textEncoder.encode(str)
}

export function bytesToStr(bytes) {
  return textDecoder.decode(bytes)
}

export function bytesToBase64(bytes) {
  let bin = ''
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i])
  return btoa(bin)
}

export function base64ToBytes(b64) {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export function randomBytes(len) {
  const buf = new Uint8Array(len)
  crypto.getRandomValues(buf)
  return buf
}

export function concatBytes(...arrays) {
  const total = arrays.reduce((acc, a) => acc + a.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const a of arrays) {
    out.set(a, offset)
    offset += a.length
  }
  return out
}
