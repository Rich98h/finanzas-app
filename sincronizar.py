from leer_emails import obtener_emails_bancarios
from parsers import parsear_bac, parsear_bac_sinpe, parsear_bcr, parsear_bcr_debito, parsear_bcr_sinpe, parsear_credisiman
from base_datos import guardar_transaccion, obtener_fecha_ultimo_email

def sincronizar():
    """
    Función principal que:
    1. Lee los emails de los tres bancos
    2. Parsea cada uno
    3. Guarda las transacciones en la base de datos
    """
    print("Iniciando sincronización...\n")

    fecha_inicio = obtener_fecha_ultimo_email()
    print(f"Buscando emails nuevos desde: {fecha_inicio}\n")

    emails = obtener_emails_bancarios(fecha_inicio)
    
    guardados = 0
    duplicados = 0
    errores = 0
    
    for email in emails:
        banco = email['banco']
        datos_crudos = email['datos_crudos']
        email_id = email['id']  # ID único del email en Gmail
        
        # Parseamos según el banco
        try:
            if banco == 'BAC':
                transaccion = parsear_bac(datos_crudos)
            elif banco == 'BAC_SINPE':
                transaccion = parsear_bac_sinpe(datos_crudos)
            elif banco == 'BCR':
                transaccion = parsear_bcr(datos_crudos)
            elif banco == 'BCR_DEBITO':
                transaccion = parsear_bcr_debito(datos_crudos)
            elif banco == 'CrediSiman':
                transaccion = parsear_credisiman(datos_crudos)
            elif banco == 'BCR_SINPE':
                transaccion = parsear_bcr_sinpe(datos_crudos)
            else:
                continue
        except Exception as e:
            errores += 1
            print(f"  ✗ [{banco}] email_id={email_id} — excepción: {e}")
            continue
        
        # Si el parser no pudo extraer datos, saltamos
        if not transaccion:
            errores += 1
            print(f"  ✗ [{banco}] email_id={email_id} — parser retornó None")
            continue

        # Descartamos transacciones sin datos útiles
        if transaccion['comercio'] == 'N/A' and transaccion['monto'] == 'N/A':
            errores += 1
            print(f"  ✗ [{banco}] email_id={email_id} — comercio y monto son N/A → {transaccion}")
            continue
        
        # Intentamos guardar en la base de datos
        resultado = guardar_transaccion(transaccion, email_id)
        
        if resultado:
            guardados += 1
            print(f"  ✓ [{banco}] {transaccion['comercio']} — {transaccion['moneda']} {transaccion['monto']}")
        else:
            duplicados += 1
    
    print(f"\nSincronización completada:")
    print(f"  Guardados  : {guardados}")
    print(f"  Duplicados : {duplicados}")
    print(f"  Errores    : {errores}")

    return {"guardados": guardados, "duplicados": duplicados, "errores": errores}

if __name__ == '__main__':
    sincronizar()