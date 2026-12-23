import { supabase } from './supabase'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

// Error con código estable, para que la UI decida qué mensaje mostrar.
// codigo: 'sin_sesion' | 'sin_conexion' | detail.error del backend | 'http_<status>'
export class ApiError extends Error {
  constructor(codigo, status = 0) {
    super(codigo)
    this.name = 'ApiError'
    this.codigo = codigo
    this.status = status
  }
}

// Único punto de entrada al backend: siempre manda el token y siempre lanza
// si la respuesta no fue exitosa.
export async function api(path, { method = 'GET', body } = {}) {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new ApiError('sin_sesion', 401)

  let res
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
    })
  } catch {
    throw new ApiError('sin_conexion')
  }

  const data = await res.json().catch(() => null)
  if (!res.ok) {
    // Un 401 puede ser la sesión de la app o el token de Gmail: solo el
    // segundo trae detail.error.
    const codigo = data?.detail?.error || (res.status === 401 ? 'sin_sesion' : `http_${res.status}`)
    throw new ApiError(codigo, res.status)
  }
  return data
}

export function mensajeDeError(err) {
  switch (err?.codigo) {
    case 'gmail_not_connected': return 'Gmail no está conectado. Conectalo para sincronizar.'
    case 'gmail_token_expired': return 'La conexión con Gmail venció. Reconectala para sincronizar.'
    case 'gmail_rate_limited':  return 'Gmail pidió una pausa por la cantidad de correos. Esperá un par de minutos y probá de nuevo.'
    case 'sin_sesion':          return 'Tu sesión venció. Volvé a iniciar sesión.'
    case 'sin_conexion':        return 'No se pudo contactar al servidor. Revisá tu conexión.'
    case 'sync_sin_confirmar':  return 'Se cortó la conexión y no pudimos confirmar el resultado. Probá de nuevo en unos minutos.'
    default:                    return 'Algo falló en el servidor. Probá de nuevo.'
  }
}

export const requiereGmail = (err) =>
  err?.codigo === 'gmail_not_connected' || err?.codigo === 'gmail_token_expired'
