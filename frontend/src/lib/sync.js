import { api, ApiError } from './api'
import { encryptPendingRows } from './supabase'

const ESPERA_MS = 3000
const MAX_INTENTOS = 100 // ~5 min, igual que el "stalled" del backend

// POST /sync responde recién cuando el sync terminó, así que su respuesta ES
// el resultado. /sync/status solo hace falta si se corta la conexión en el
// medio (pasa en el celular), porque el servidor sigue trabajando.
export async function ejecutarSync(since) {
  const inicio = Date.now()
  try {
    return await api('/sync', { method: 'POST', body: since ? { since } : undefined })
  } catch (err) {
    if (err.codigo !== 'sin_conexion') throw err
    return esperarResultado(inicio)
  }
}

async function esperarResultado(inicio) {
  for (let i = 0; i < MAX_INTENTOS; i++) {
    const s = await api('/sync/status')
    if (!s.en_progreso) {
      // Si lo último registrado es de antes de tocar el botón, no es este sync.
      const esEste = s.ultima_vez && new Date(s.ultima_vez).getTime() >= inicio
      if (!esEste || s.stalled) throw new ApiError('sync_sin_confirmar')
      if (s.ultimo_error) throw new ApiError(s.ultimo_error)
      return s.ultimo_resultado
    }
    await new Promise(r => setTimeout(r, ESPERA_MS))
  }
  throw new ApiError('sync_sin_confirmar')
}

// encryptPendingRows cifra hasta 500 filas por llamada; un primer sync puede
// traer más. El tope evita un loop infinito si alguna fila no se deja cifrar.
export async function cifrarNuevas(masterKey) {
  for (let i = 0; i < 20; i++) {
    if (await encryptPendingRows(masterKey) < 500) return
  }
}

export function resumenSync({ guardados = 0, errores = 0 } = {}) {
  const nuevas = guardados === 0 ? 'Sin transacciones nuevas'
    : guardados === 1 ? '1 transacción nueva'
    : `${guardados} transacciones nuevas`
  if (!errores) return nuevas
  return `${nuevas}. ${errores} ${errores === 1 ? 'correo no se pudo' : 'correos no se pudieron'} guardar`
}
