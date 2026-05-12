import { parsearBac, parsearBacSinpe } from './bac.js'
import { parsearBcr, parsearBcrDebito, parsearBcrSinpe } from './bcr.js'
import { parsearCrediSiman } from './credisiman.js'

// Registry banco → { remitenteGmail, parser }.
// La clave coincide con la columna `banco` de la tabla `transacciones`.
export const BANCOS = {
  BAC:         { remitente: 'notificacion@notificacionesbaccr.com', parser: parsearBac },
  BAC_SINPE:   { remitente: 'sinpe@notificacionesbaccr.com',        parser: parsearBacSinpe },
  BCR:         { remitente: 'bcrtarjestcta@bancobcr.com',           parser: parsearBcr },
  BCR_DEBITO:  { remitente: 'BCRNotificacion@bancobcr.com',         parser: parsearBcrDebito },
  BCR_SINPE:   { remitente: 'mensajero@bancobcr.com',               parser: parsearBcrSinpe },
  CrediSiman:  { remitente: 'no-reply@simaninternet.net',           parser: parsearCrediSiman },
}

export function parsearEmail(banco, emailCrudo) {
  const entry = BANCOS[banco]
  if (!entry) return null
  try {
    return entry.parser(emailCrudo)
  } catch (e) {
    console.error(`[parser ${banco}]`, e)
    return null
  }
}
