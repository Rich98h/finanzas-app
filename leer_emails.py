from gmail_connect import conectar_gmail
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

def obtener_emails_bancarios(fecha_inicio=None):
    """
    Busca en Gmail todos los emails de los bancos desde fecha_inicio hasta hoy.
    Si no se pasa fecha_inicio, usa la constante FECHA_INICIO (2025/01/01).
    Maneja paginación para traer más de 100 emails.
    """
    if fecha_inicio is None:
        fecha_inicio = FECHA_INICIO

    servicio = conectar_gmail()
    todos_los_emails = []

    for nombre, remitente in BANCOS.items():
        print(f"Buscando emails de {nombre} desde {fecha_inicio}...")

        # El parámetro "after" filtra emails desde esa fecha
        query = f'from:{remitente} after:{fecha_inicio}'
        
        page_token = None  # Token para la siguiente página
        total = 0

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

            # Si hay nextPageToken, hay más emails — pedimos la siguiente página
            # Si no hay, terminamos el bucle
            page_token = resultado.get('nextPageToken')
            if not page_token:
                break

        print(f"  Total encontrados: {total}")

    return todos_los_emails