import re
from bs4 import BeautifulSoup
from leer_emails import obtener_emails_bancarios
from parsers import parsear_bac, parsear_bac_sinpe, parsear_bcr, parsear_bcr_debito, parsear_bcr_sinpe, parsear_credisiman, decodificar_contenido
from base_datos import guardar_transaccion, obtener_fecha_ultimo_email, obtener_email_hashes_existentes

def sincronizar(user_id=None):
    """
    Función principal que:
    1. Lee los emails de los tres bancos
    2. Parsea cada uno
    3. Guarda las transacciones en la base de datos
    """
    print("Iniciando sincronización...\n")

    fecha_inicio = obtener_fecha_ultimo_email()
    print(f"Buscando emails nuevos desde: {fecha_inicio}")

    hashes_existentes = obtener_email_hashes_existentes()
    print(f"Emails ya guardados en DB: {len(hashes_existentes)}\n")

    emails = obtener_emails_bancarios(fecha_inicio, hashes_existentes)

    guardados = 0
    duplicados = 0
    errores = 0
    ignorados = 0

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

        # None = el parser decidió que no es un email de transacción (ej. notificación del banco)
        # Esto es comportamiento esperado, no un error real
        if not transaccion:
            ignorados += 1
            print(f"  ~ [{banco}] email_id={email_id} — ignorado (no es transacción)")
            continue

        # Descartamos transacciones donde el parser no pudo extraer nada útil
        if transaccion['comercio'] == 'N/A' and transaccion['monto'] == 'N/A':
            errores += 1
            # Imprimimos los primeros 300 chars del texto para diagnosticar el formato
            try:
                contenido = decodificar_contenido(datos_crudos)
                texto_debug = re.sub(r'\s+', ' ', BeautifulSoup(contenido, 'html.parser').get_text())[:300]
                print(f"  ✗ [{banco}] email_id={email_id} — todos N/A")
                print(f"    Texto: {texto_debug}")
            except Exception:
                print(f"  ✗ [{banco}] email_id={email_id} — todos N/A (sin texto)")
            continue

        # Intentamos guardar en la base de datos
        resultado = guardar_transaccion(transaccion, email_id, user_id)

        if resultado == 'guardado':
            guardados += 1
            print(f"  ✓ [{banco}] {transaccion['comercio']} — {transaccion['moneda']} {transaccion['monto']} (fecha: {transaccion.get('fecha','?')})")
        elif resultado == 'duplicado':
            duplicados += 1
            print(f"  = [{banco}] {transaccion['comercio']} — {transaccion['moneda']} {transaccion['monto']} (fecha: {transaccion.get('fecha','?')}) [dup]")
        else:
            errores += 1
            print(f"  ✗ [{banco}] {transaccion['comercio']} — {transaccion['moneda']} {transaccion['monto']} (fecha: {transaccion.get('fecha','?')}) [error de insert]")

    print(f"\nSincronización completada:")
    print(f"  Guardados  : {guardados}")
    print(f"  Duplicados : {duplicados}")
    print(f"  Ignorados  : {ignorados}  (emails sin transacción — normal)")
    print(f"  Errores    : {errores}")

    return {"guardados": guardados, "duplicados": duplicados, "errores": errores}

if __name__ == '__main__':
    sincronizar()
