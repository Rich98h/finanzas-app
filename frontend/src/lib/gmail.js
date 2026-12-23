import { supabase } from './supabase'
import { api } from './api'

// RLS solo deja leer la fila propia. Conectar y desconectar pasa por el backend.
export async function fetchEstadoGmail() {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new Error('Sesión no encontrada')
  const { data, error } = await supabase
    .from('user_gmail_tokens')
    .select('gmail_email, revoked_at, last_sync_at')
    .eq('user_id', session.user.id)
    .maybeSingle()
  if (error) throw error
  return {
    conectado: !!data && !data.revoked_at,
    // Hubo una conexión y ya no sirve: venció o la desconectó el usuario
    inactivo: !!data?.revoked_at,
    email: data?.gmail_email || '',
    yaSincronizo: !!data?.last_sync_at,
  }
}

// Sale de la app hacia Google. Al volver la página se recarga y la clave
// maestra se pierde; Login se encarga de pedir la contraseña otra vez.
export async function conectarGmail() {
  const { url } = await api('/auth/gmail/start')
  window.location.assign(url)
}

export const desconectarGmail = () => api('/auth/gmail', { method: 'DELETE' })

const ERRORES_OAUTH = {
  missing_params:  'No se completó la conexión con Gmail. Si cancelaste, podés intentarlo de nuevo.',
  state_expired:   'Pasaron más de 5 minutos y el permiso venció. Intentalo de nuevo.',
  exchange_failed: 'Google no confirmó la conexión. Intentalo de nuevo.',
  scope_missing:   'Faltó el permiso para leer correos. Intentalo de nuevo y dejá marcada esa casilla.',
}

// Resultado del callback de OAuth, leído de la URL de /onboarding.
export function leerResultadoOAuth(search) {
  const params = new URLSearchParams(search)
  const codigo = params.get('gmail_error')
  if (codigo) return { error: ERRORES_OAUTH[codigo] || 'No se pudo conectar Gmail. Intentalo de nuevo.' }
  if (params.get('gmail_connected') === 'true') return { conectado: true }
  return {}
}
