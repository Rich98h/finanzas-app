from base_datos import hash_email_id
import base64

BANCOS = {
    'BAC': 'notificacion@notificacionesbaccr.com',
    'BAC_SINPE': 'sinpe@notificacionesbaccr.com',
    'BCR': 'bcrtarjestcta@bancobcr.com',
    'BCR_DEBITO': 'BCRNotificacion@bancobcr.com',
    'BCR_SINPE': 'mensajero@bancobcr.com',
    'CrediSiman': 'no-reply@simaninternet.net'
}

# Fecha desde la cual queremos traer emails
FECHA_INICIO = '2025/01/01'

def obtener_emails_bancarios(fecha_inicio=None, hashes_existentes=None, gmail_service=None):
    """
    Busca en Gmail todos los emails de los bancos desde fecha_inicio hasta hoy.
    `gmail_service` AHORA es REQUERIDO desde el refactor multi-tenant.
    Si no se pasa fecha_inicio, usa la constante FECHA_INICIO (2025/01/01).
    Maneja paginación para traer más de 100 emails.

    `hashes_existentes`: set de email_id_hash ya en DB. Si se pasa, skippea
    el `messages.get` para IDs cuyo hash ya conocemos — esto es la optimización
    clave que convierte ~1700 round-trips a Gmail en solo los emails realmente
    nuevos. Si es None, descarga todo (comportamiento original).
    """
    if gmail_service is None:
        raise ValueError("obtener_emails_bancarios: gmail_service is required")
    if fecha_inicio is None:
        fecha_inicio = FECHA_INICIO
    if hashes_existentes is None:
        hashes_existentes = set()

    servicio = gmail_service  # ya no llamamos conectar_gmail()
    todos_los_emails = []
    total_skippeados = 0

    for nombre, remitente in BANCOS.items():
        print(f"Buscando emails de {nombre} desde {fecha_inicio}...")

        # El parámetro "after" filtra emails desde esa fecha
        query = f'from:{remitente} after:{fecha_inicio}'

        page_token = None  # Token para la siguiente página
        total = 0
        nuevos = 0
        skippeados = 0

        # Bucle de paginación — sigue pidiendo páginas hasta que no haya más
        while True:
            # Construimos la petición con o sin token de página
            if page_token:
                resultado = servicio.users().messages().list(
                    userId='me',
                    q=query,
                    maxResults=100,
                    pageToken=page_token
                ).execute()
            else:
                resultado = servicio.users().messages().list(
                    userId='me',
                    q=query,
                    maxResults=100
                ).execute()

            mensajes = resultado.get('messages', [])
            total += len(mensajes)

            for mensaje in mensajes:
                # Skip emails que ya tenemos en DB (sin descargar el cuerpo)
                if hash_email_id(mensaje['id']) in hashes_existentes:
                    skippeados += 1
                    continue

                email_completo = servicio.users().messages().get(
                    userId='me',
                    id=mensaje['id'],
                    format='full'
                ).execute()

                headers = email_completo['payload']['headers']
                asunto = ''
                for header in headers:
                    if header['name'] == 'Subject':
                        asunto = header['value']

                todos_los_emails.append({
                    'banco': nombre,
                    'id': mensaje['id'],
                    'asunto': asunto,
                    'datos_crudos': email_completo
                })
                nuevos += 1

            # Si hay nextPageToken, hay más emails — pedimos la siguiente página
            # Si no hay, terminamos el bucle
            page_token = resultado.get('nextPageToken')
            if not page_token:
                break

        total_skippeados += skippeados
        print(f"  Total encontrados: {total} (nuevos: {nuevos}, ya en DB: {skippeados})")

    if total_skippeados:
        print(f"\nOptimización: {total_skippeados} emails skippeados sin descargar.")

    return todos_los_emails