"""
Auto-categorización de transacciones.
Equivalente Python de las reglas que están en frontend/src/lib/supabase.js,
para que las transacciones nuevas se categoricen al insertarlas y no
queden como "Sin categoría".

Si actualizás las reglas de un lado, actualizalas también del otro.
"""

# Reglas en orden de prioridad (la primera que matchea gana).
# IMPORTANTE: las reglas más específicas van primero.
# Por ejemplo, "UBER EATS" tiene que matchear ANTES que "UBER".
REGLAS = [
    # Alimentación: comida, restaurantes, delivery
    (['UBER EATS', 'MCDONALD', 'BURGER KING', 'SUBWAY', 'RESTAURANTE',
      'CAFETERIA', 'SUSHI', 'ROSTI', 'OLIVE GARDEN', 'KIMCHIS', 'FRITOS',
      'HELADERIA', 'PANADERIA', 'EMPANADAS', 'OASIS', 'GALLO ROJO', 'CAFE',
      'OCTOBER SIX'],
     'Alimentación'),

    # Supermercado
    (['MAXIPALI', 'WALMART', 'PRICE SMART', 'AUTOMERCADO', 'SUPERMERCADO',
      'SUPER BRAYKA', 'PANTERD', 'MULTIMERCADO', 'COTOFRUT', 'FRUTERIA',
      'PALI', 'SUPER NEGRO'],
     'Supermercado'),

    # Entretenimiento
    (['SPOTIFY', 'NETFLIX', 'CINEMARK', 'NOVA CINEMAS', 'TWITCH', 'STEAM',
      'DISCORD', 'PUBLITICKETS', 'SALA GARBO', 'ROSSO CLUB'],
     'Entretenimiento'),

    # Salud
    (['MEDISMART', 'FARMACIA', 'CLINICA', 'HOSPITAL', 'FARMAVALUE'],
     'Salud'),

    # Educación
    (['UAM', 'WEBCHECKOUT UCR', 'LIBRERIA'],
     'Educación'),

    # Servicios (telecom, electricidad, suscripciones de servicios)
    (['KOLBI', 'TIGO', 'VINDI', 'CNFL', 'INTERNET'],
     'Servicios'),

    # Ropa
    (['PULL Y BEAR', 'HYM', 'ZARA', 'MOI', 'MINISO', 'BEST BRANDS',
      'DECATHLON', 'RECKLESS'],
     'Ropa'),

    # Tecnología
    (['GOOGLE', 'OPENAI', 'CANVA', 'ONVO', 'DELTA SMART', 'APPLE.COM/BILL'],
     'Tecnología'),

    # Transporte (gasolineras, peajes, Uber)
    # Va al final porque "DLC*" también sale en algunos restaurantes
    (['UBER', 'DLC', 'UBR', 'GLOBAL VIA RUTA', 'SERVICENTRO', 'ESTACION DE SERVICIO',
      'ESTAC.DE SERV', 'DELTA', 'GASOLINERA', 'PEAJE', 'RUTA 27'],
     'Transporte'),

    # Transferencias (SINPE, depósitos no clasificados como ingreso)
    (['SINPE', 'TRANSFERENCIA'],
     'Transferencias'),
]


def categorizar(comercio: str, tipo: str = '') -> str:
    """
    Devuelve la categoría sugerida para un comercio.
    - Si el tipo es DEPOSITO → 'Ingresos'
    - Si matchea alguna regla por palabra clave → esa categoría
    - Si no matchea nada → 'Otros'
    """
    if not comercio:
        return 'Otros'

    if tipo == 'DEPOSITO':
        return 'Ingresos'

    upper = comercio.upper()

    for palabras, categoria in REGLAS:
        if any(p in upper for p in palabras):
            return categoria

    return 'Otros'
