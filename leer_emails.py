"""
Lee emails bancarios del Gmail del usuario.
Recibe la lista de senders como parametro (per-user, no hardcoded).
"""
import re as _re
from base_datos import hash_email_id

FECHA_INICIO_DEFAULT = '2025/01/01'

# Gmail limita cuánto se puede pedir por minuto. Con num_retries la biblioteca de
# Google espera cada vez más (2, 4, 8... seg como máximo) y sigue donde quedó.
# 8 reintentos alcanzan de sobra para que se renueve la cuota del minuto.
REINTENTOS_GMAIL = 8


def obtener_emails_bancarios(fecha_inicio=None, hashes_existentes=None, gmail_service=None, senders=None, fecha_fin=None):
    """
    Busca en Gmail emails de los senders especificados desde fecha_inicio hasta hoy.

    `senders`: lista de dicts {'email': str, 'label': str}. REQUERIDO desde el refactor multi-banco.
    `gmail_service`: cliente Gmail autenticado. REQUERIDO.
    `hashes_existentes`: set de hashes ya en DB para skipear messages.get.
    `fecha_inicio`: 'YYYY/MM/DD' formato Gmail. Si None, usa FECHA_INICIO_DEFAULT.
    `fecha_fin`: 'YYYY/MM/DD', sin incluir ese día. Si None, hasta hoy.
    """
    if gmail_service is None:
        raise ValueError("obtener_emails_bancarios: gmail_service is required")
    if senders is None or len(senders) == 0:
        # User sin senders configurados -> no hay nada que leer
        return []

    if fecha_inicio is None:
        fecha_inicio = FECHA_INICIO_DEFAULT
    if hashes_existentes is None:
        hashes_existentes = set()

    servicio = gmail_service
    todos_los_emails = []
    total_skippeados = 0

    # Mapa para resolver sender -> label cuando procesamos cada mensaje
    sender_to_label = {s['email'].lower(): s['label'] for s in senders}

    # Construir query: (from:S1 OR from:S2 OR ...) after:fecha
    senders_query = " OR ".join(f"from:{s['email']}" for s in senders)
    query = f"({senders_query}) after:{fecha_inicio}"
    if fecha_fin:
        query += f" before:{fecha_fin}"

    print(f"Query Gmail: {query[:200]}{'...' if len(query) > 200 else ''}")

    page_token = None
    total = 0
    nuevos = 0
    skippeados = 0

    while True:
        kwargs = {"userId": "me", "q": query, "maxResults": 100}
        if page_token:
            kwargs["pageToken"] = page_token
        resultado = servicio.users().messages().list(**kwargs).execute(num_retries=REINTENTOS_GMAIL)

        mensajes = resultado.get('messages', [])
        total += len(mensajes)

        for mensaje in mensajes:
            # Skip emails que ya tenemos en DB (sin descargar el cuerpo)
            if hash_email_id(mensaje['id']) in hashes_existentes:
                skippeados += 1
                continue

            email_completo = servicio.users().messages().get(
                userId='me', id=mensaje['id'], format='full'
            ).execute(num_retries=REINTENTOS_GMAIL)

            headers = email_completo['payload']['headers']
            asunto = ''
            sender_actual = ''
            for header in headers:
                if header['name'] == 'Subject':
                    asunto = header['value']
                elif header['name'] == 'From':
                    # Extraer email del header "Name <email@domain>" o "email@domain"
                    m = _re.search(r"<([^>]+)>", header['value'])
                    sender_actual = (m.group(1) if m else header['value']).strip().lower()

            label = sender_to_label.get(sender_actual, 'Desconocido')

            todos_los_emails.append({
                'banco': label,
                'sender': sender_actual,
                'id': mensaje['id'],
                'asunto': asunto,
                'datos_crudos': email_completo,
            })
            nuevos += 1

        page_token = resultado.get('nextPageToken')
        if not page_token:
            break

    total_skippeados += skippeados
    print(f"Emails encontrados: total={total}, nuevos={nuevos}, ya conocidos={total_skippeados}")
    return todos_los_emails
