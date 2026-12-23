import re
from bs4 import BeautifulSoup
from leer_emails import obtener_emails_bancarios
from parsers import parsear_bac, parsear_bac_sinpe, parsear_bcr, parsear_bcr_debito, parsear_bcr_sinpe, parsear_credisiman, decodificar_contenido
from base_datos import guardar_transaccion, obtener_fecha_ultimo_email, obtener_email_hashes_existentes
from bank_senders import obtener_senders_activos, seed_senders_defaults, tiene_senders
from llm_parser import extraer_con_llm, ErrorLLM
from categorization_rules import obtener_reglas_usuario


# Mapeo de senders conocidos con parser regex (fast path).
# Claves en minúsculas: el sender del email se compara en minúsculas.
SENDERS_CON_REGEX = {
    'notificacion@notificacionesbaccr.com':  ('BAC',         parsear_bac),
    'sinpe@notificacionesbaccr.com':         ('BAC_SINPE',   parsear_bac_sinpe),
    'bcrtarjestcta@bancobcr.com':            ('BCR',         parsear_bcr),
    'bcrnotificacion@bancobcr.com':          ('BCR_DEBITO',  parsear_bcr_debito),
    'mensajero@bancobcr.com':                ('BCR_SINPE',   parsear_bcr_sinpe),
    'no-reply@simaninternet.net':            ('CrediSiman',  parsear_credisiman),
}

MAX_LLM_CALLS_PER_SYNC = 200


def sincronizar(user_id: str, gmail_service, since: str | None = None, until: str | None = None):
    """
    Sincroniza emails bancarios DEL USUARIO especificado.
    """
    if not user_id:
        raise ValueError("sincronizar: user_id is required")
    if gmail_service is None:
        raise ValueError("sincronizar: gmail_service is required")

    print(f"Iniciando sincronizacion para user={user_id}...\n")

    # Lazy seed: solo si el user nunca tuvo senders. Si los quitó todos a
    # propósito, no se los volvemos a activar.
    senders_activos = obtener_senders_activos(user_id)
    if not senders_activos and not tiene_senders(user_id):
        print("User sin senders -- sembrando defaults...")
        seed_senders_defaults(user_id)
        senders_activos = obtener_senders_activos(user_id)

    reglas_usuario = obtener_reglas_usuario(user_id)

    if since:
        fecha_inicio = since.replace("-", "/")
    else:
        fecha_inicio = obtener_fecha_ultimo_email(user_id)
    print(f"Buscando emails nuevos desde: {fecha_inicio}")

    hashes_existentes = obtener_email_hashes_existentes(user_id)
    print(f"Emails ya guardados en DB: {len(hashes_existentes)}\n")

    emails = obtener_emails_bancarios(fecha_inicio, hashes_existentes, gmail_service, senders=senders_activos,
                                      fecha_fin=until.replace("-", "/") if until else None)

    guardados = duplicados = errores = ignorados = 0
    llm_calls = 0
    fallos_ia = 0   # la IA no respondió: tampoco se sabe qué eran
    pendientes = 0  # sin revisar por el tope de LLM; no son lo mismo que ignorados

    for email in emails:
        sender = (email.get('sender') or '').lower()
        banco_label = email.get('banco', 'Desconocido')
        datos_crudos = email['datos_crudos']
        email_id = email['id']

        transaccion = None
        used_llm = False

        # Fast path: regex parser para los 6 conocidos
        if sender in SENDERS_CON_REGEX:
            banco_key, parser_fn = SENDERS_CON_REGEX[sender]
            try:
                transaccion = parser_fn(datos_crudos)
            except Exception as e:
                print(f"  x [{banco_key}] regex fallo -- fallback a LLM: {e}")
                transaccion = None

        # Necesitamos LLM? (sender desconocido o regex no extrajo)
        regex_fallo = (
            transaccion is None or
            (transaccion.get('comercio') == 'N/A' and transaccion.get('monto') == 'N/A')
        )

        if regex_fallo:
            if llm_calls >= MAX_LLM_CALLS_PER_SYNC:
                print(f"  ! MAX_LLM_CALLS_PER_SYNC ({MAX_LLM_CALLS_PER_SYNC}) alcanzado -- sin revisar email {email_id}")
                pendientes += 1
                continue
            llm_calls += 1
            used_llm = True
            try:
                contenido_texto = decodificar_contenido(datos_crudos)
            except Exception:
                contenido_texto = ""
            try:
                transaccion = extraer_con_llm(contenido_texto)
            except ErrorLLM:
                fallos_ia += 1
                continue

        if not transaccion:
            ignorados += 1
            continue

        if transaccion.get('comercio') == 'N/A' and transaccion.get('monto') == 'N/A':
            errores += 1
            continue

        resultado = guardar_transaccion(transaccion, email_id, user_id, reglas_usuario=reglas_usuario)
        if resultado == 'guardado':
            guardados += 1
            tag = "(LLM)" if used_llm else ""
            print(f"  v [{banco_label}] {tag} {transaccion['comercio']} -- {transaccion['moneda']} {transaccion['monto']}")
        elif resultado == 'duplicado':
            duplicados += 1
        else:
            errores += 1

    print(f"\nSync completed: guardados={guardados} duplicados={duplicados} ignorados={ignorados} errores={errores} pendientes={pendientes} fallos_ia={fallos_ia} llm_calls={llm_calls}")
    return {
        "guardados":  guardados,
        "duplicados": duplicados,
        "ignorados":  ignorados,
        "errores":    errores,
        "pendientes": pendientes,
        "fallos_ia":  fallos_ia,
        "llm_calls":  llm_calls,
    }


if __name__ == '__main__':
    raise SystemExit("sincronizar.py ya no corre standalone -- usar via API")
