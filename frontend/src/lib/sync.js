import { api, ApiError } from './api'
import { encryptPendingRows } from './supabase'

const ESPERA_MS = 3000
const MAX_INTENTOS = 300 // ~15 min, igual que SYNC_MAX_SEGUNDOS del backend

// POST /sync responde recién cuando el sync terminó, así que su respuesta ES
// el resultado. /sync/status solo hace falta si se corta la conexión en el
// medio (pasa en el celular: iOS no espera respuestas largas) o si ya había un
// sync corriendo, porque el servidor sigue trabajando.
// `periodo` opcional: { since, until } en YYYY-MM-DD; until no se incluye.
export async function ejecutarSync(periodo) {
  const inicio = Date.now()
  try {
    return await api('/sync', { method: 'POST', body: periodo })
  } catch (err) {
    if (err.codigo !== 'sin_conexion' && err.codigo !== 'sync_en_curso') throw err
    return esperarResultado(inicio)
  }
}

async function esperarResultado(inicio) {
  for (let i = 0; i < MAX_INTENTOS; i++) {
    // Un corte breve de red mientras esperamos no significa que el sync falló.
    const s = await api('/sync/status').catch(err => {
      if (err.codigo === 'sin_conexion' && i < MAX_INTENTOS - 1) return { en_progreso: true }
      throw err
    })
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

export function resumenSync({ guardados = 0, errores = 0, pendientes = 0, fallos_ia = 0 } = {}) {
  const nuevas = guardados === 0 ? 'Sin transacciones nuevas'
    : guardados === 1 ? '1 transacción nueva'
    : `${guardados} transacciones nuevas`
  const partes = [nuevas]
  if (errores) partes.push(`${errores} ${errores === 1 ? 'correo no se pudo' : 'correos no se pudieron'} guardar`)
  if (pendientes) partes.push(`${pendientes} sin revisar: importalos por mes desde Ajustes`)
  if (fallos_ia) partes.push(`${fallos_ia} sin leer porque falló la IA. Más tarde importá ese mes desde Ajustes`)
  return partes.join('. ')
}
