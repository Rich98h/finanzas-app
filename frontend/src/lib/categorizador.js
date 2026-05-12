// Auto-categorización de transacciones — versión consolidada y única.
// Reemplaza a categorizador.py (backend) y al bloque duplicado dentro de supabase.js.
//
// Reglas ordenadas: la primera que matchea gana. Las más específicas van primero
// (UBER EATS antes que UBER).

const REGLAS = [
  { palabras: ['UBER EATS', 'MCDONALD', 'BURGER KING', 'SUBWAY', 'RESTAURANTE',
    'CAFETERIA', 'SUSHI', 'ROSTI', 'OLIVE GARDEN', 'KIMCHIS', 'FRITOS',
    'HELADERIA', 'PANADERIA', 'EMPANADAS', 'OASIS', 'GALLO ROJO', 'CAFE',
    'OCTOBER SIX'], categoria: 'Alimentación' },
  { palabras: ['MAXIPALI', 'WALMART', 'PRICE SMART', 'AUTOMERCADO', 'SUPERMERCADO',
    'SUPER BRAYKA', 'PANTERD', 'MULTIMERCADO', 'COTOFRUT', 'FRUTERIA',
    'PALI', 'SUPER NEGRO'], categoria: 'Supermercado' },
  { palabras: ['SPOTIFY', 'NETFLIX', 'CINEMARK', 'NOVA CINEMAS', 'TWITCH', 'STEAM',
    'DISCORD', 'PUBLITICKETS', 'SALA GARBO', 'ROSSO CLUB'], categoria: 'Entretenimiento' },
  { palabras: ['MEDISMART', 'FARMACIA', 'CLINICA', 'HOSPITAL', 'FARMAVALUE'], categoria: 'Salud' },
  { palabras: ['UAM', 'WEBCHECKOUT UCR', 'LIBRERIA'], categoria: 'Educación' },
  { palabras: ['KOLBI', 'TIGO', 'VINDI', 'CNFL', 'INTERNET'], categoria: 'Servicios' },
  { palabras: ['PULL Y BEAR', 'HYM', 'ZARA', 'MOI', 'MINISO', 'BEST BRANDS',
    'DECATHLON', 'RECKLESS'], categoria: 'Ropa' },
  { palabras: ['GOOGLE', 'OPENAI', 'CANVA', 'ONVO', 'DELTA SMART', 'APPLE.COM/BILL'],
    categoria: 'Tecnología' },
  { palabras: ['UBER', 'DLC', 'UBR', 'GLOBAL VIA RUTA', 'SERVICENTRO',
    'ESTACION DE SERVICIO', 'ESTAC.DE SERV', 'DELTA', 'GASOLINERA', 'PEAJE',
    'RUTA 27'], categoria: 'Transporte' },
  { palabras: ['SINPE', 'TRANSFERENCIA'], categoria: 'Transferencias' },
]

export function categorizar(comercio, tipo = '') {
  if (!comercio) return 'Otros'
  if (tipo === 'DEPOSITO') return 'Ingresos'

  const upper = String(comercio).toUpperCase()
  for (const regla of REGLAS) {
    if (regla.palabras.some(p => upper.includes(p))) return regla.categoria
  }
  return 'Otros'
}
