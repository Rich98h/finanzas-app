// Cliente Gmail con OAuth2 implícito en el browser.
//
// Usa Google Identity Services (GIS) con el flujo de "token client" para PWAs:
// - Sin refresh_token (no es posible obtenerlo desde el browser sin backend).
// - El access_token expira en ~1 hora. Pedimos uno nuevo silenciosamente.
// - El usuario aprueba el scope una vez; las subsiguientes obtenciones son silenciosas
//   mientras la sesión de Google esté activa.
//
// Variable de entorno requerida en Vercel:
//   VITE_GOOGLE_CLIENT_ID = <client_id>.apps.googleusercontent.com
//
// El client_id debe estar configurado en Google Cloud Console con:
//   - Tipo: "Web application"
//   - Authorized JavaScript origins: el dominio de Vercel + http://localhost:5173

const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly'
const GIS_SRC = 'https://accounts.google.com/gsi/client'

let gisLoadedPromise = null
let tokenClient = null
let currentAccessToken = null
let currentTokenExpiresAt = 0

function loadGisScript() {
  if (gisLoadedPromise) return gisLoadedPromise
  gisLoadedPromise = new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve()
      return
    }
    const s = document.createElement('script')
    s.src = GIS_SRC
    s.async = true
    s.defer = true
    s.onload = () => resolve()
    s.onerror = () => reject(new Error('No se pudo cargar Google Identity Services'))
    document.head.appendChild(s)
  })
  return gisLoadedPromise
}

function getClientId() {
  const id = import.meta.env.VITE_GOOGLE_CLIENT_ID
  if (!id) throw new Error('VITE_GOOGLE_CLIENT_ID no está configurado')
  return id
}

async function ensureTokenClient() {
  await loadGisScript()
  if (tokenClient) return tokenClient
  tokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: getClientId(),
    scope: SCOPE,
    callback: () => {}, // Lo reemplazamos en cada request.
  })
  return tokenClient
}

// Solicita un access_token. `prompt`:
//   - '' (silencioso, falla si el usuario no ha aprobado el scope antes)
//   - 'consent' (fuerza modal de aprobación, requiere gesto del usuario)
export function requestAccessToken({ prompt = '' } = {}) {
  return new Promise(async (resolve, reject) => {
    try {
      const client = await ensureTokenClient()
      client.callback = (resp) => {
        if (resp.error) {
          reject(new Error(`Gmail OAuth: ${resp.error}`))
          return
        }
        currentAccessToken = resp.access_token
        currentTokenExpiresAt = Date.now() + (resp.expires_in - 60) * 1000
        resolve(resp.access_token)
      }
      client.requestAccessToken({ prompt })
    } catch (e) {
      reject(e)
    }
  })
}

export async function getValidAccessToken() {
  if (currentAccessToken && Date.now() < currentTokenExpiresAt) {
    return currentAccessToken
  }
  return requestAccessToken({ prompt: '' })
}

export function clearAccessToken() {
  currentAccessToken = null
  currentTokenExpiresAt = 0
}

async function gmailFetch(path, params) {
  const token = await getValidAccessToken()
  const url = new URL('https://gmail.googleapis.com/gmail/v1/' + path)
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, v)
    }
  }
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  if (res.status === 401) {
    clearAccessToken()
    throw new Error('Token Gmail inválido — pedí re-autenticación')
  }
  if (!res.ok) {
    throw new Error(`Gmail API ${res.status}: ${await res.text()}`)
  }
  return res.json()
}

// Lista message ids para una query (`from:foo after:YYYY/MM/DD`).
// Maneja paginación.
export async function listMessageIds(query) {
  const ids = []
  let pageToken
  do {
    const data = await gmailFetch('users/me/messages', {
      q: query,
      maxResults: 100,
      pageToken,
    })
    for (const m of data.messages || []) ids.push(m.id)
    pageToken = data.nextPageToken
  } while (pageToken)
  return ids
}

export function getMessage(id) {
  return gmailFetch(`users/me/messages/${id}`, { format: 'full' })
}
