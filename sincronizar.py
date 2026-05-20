import re
from bs4 import BeautifulSoup
from leer_emails import obtener_emails_bancarios
from parsers import parsear_bac, parsear_bac_sinpe, parsear_bcr, parsear_bcr_debito, parsear_bcr_sinpe, parsear_credisiman, decodificar_contenido
from base_datos import guardar_transaccion, obtener_fecha_ultimo_email, obtener_email_hashes_existentes


def sincronizar(user_id: str, gmail_service, since: str | None = None):
    """
    Sincroniza emails bancarios DEL USUARIO especificado.
    `gmail_service`: cliente Gmail ya autenticado con el refresh_token del user.
    `since`: ISO date 'YYYY-MM-DD' opcional; si None usa lookback de 7 días desde último email.
    """
    if not user_id:
        raise ValueError("sincronizar: user_id is required")
    if gmail_service is None:
        raise ValueError("sincronizar: gmail_service is required")

    print(f"Iniciando sincronización para user={user_id}...\n")

    if since:
        # Convertir YYYY-MM-DD a YYYY/MM/DD (formato Gmail)
        fecha_inicio = since.replace("-", "/")
    else:
        fecha_inicio = obtener_fecha_ultimo_email(user_id)
    print(f"Buscando emails nuevos desde: {fecha_inicio}")

    hashes_existentes = obtener_email_hashes_existentes(user_id)
    print(f"Emails ya guardados en DB: {len(hashes_existentes)}\n")

    emails = obtener_emails_bancarios(fecha_inicio, hashes_existentes, gmail_service)

    guardados = duplicados = errores = ignorados = 0

    for email in emails:
        banco = email['banco']
        datos_crudos = email['datos_crudos']
        email_id = email['id']

        try:
            if banco == 'BAC':           transaccion = parsear_bac(datos_crudos)
            elif banco == 'BAC_SINPE':   transaccion = parsear_bac_sinpe(datos_crudos)
            elif banco == 'BCR':         transaccion = parsear_bcr(datos_crudos)
            elif banco == 'BCR_DEBITO':  transaccion = parsear_bcr_debito(datos_crudos)
            elif banco == 'CrediSiman':  transaccion = parsear_credisiman(datos_crudos)
            elif banco == 'BCR_SINPE':   transaccion = parsear_bcr_sinpe(datos_crudos)
            else:                        continue
        except Exception as e:
            errores += 1
            print(f"  ✗ [{banco}] email_id={email_id} — excepción: {e}")
            continue

        if not transaccion:
            ignorados += 1
            continue

        if transaccion['comercio'] == 'N/A' and transaccion['monto'] == 'N/A':
            errores += 1
            continue

        resultado = guardar_transaccion(transaccion, email_id, user_id)
        if resultado == 'guardado':    guardados += 1
        elif resultado == 'duplicado': duplicados += 1
        else:                          errores += 1

    print(f"\nSync completed: guardados={guardados} duplicados={duplicados} ignorados={ignorados} errores={errores}")
    return {"guardados": guardados, "duplicados": duplicados, "ignorados": ignorados, "errores": errores}


if __name__ == '__main__':
    raise SystemExit("sincronizar.py ya no corre standalone — usar via API o script de migración con user_id explícito")
