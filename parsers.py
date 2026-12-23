import re  # Librería para buscar patrones en texto (expresiones regulares)
import base64  # Para decodificar el contenido HTML de los emails
from bs4 import BeautifulSoup  # Para leer HTML como si fuera texto normal

def limpiar_encoding(texto):
    """
    Corrige caracteres mal codificados que vienen del email.
    Por ejemplo: Ã? → í, Ã© → é, etc.
    """
    reemplazos = {
        'Ã©': 'é',
        'Ã¡': 'á',
        'Ã­': 'í',
        'Ã³': 'ó',
        'Ãº': 'ú',
        'Ã±': 'ñ',
        'Ã?Â©': 'é',
        'Ã?Â¡': 'á',
        'Ã?Ân': 'ín',
        'Ã?Â': 'í',
    }
    for malo, bueno in reemplazos.items():
        texto = texto.replace(malo, bueno)
    return texto

def decodificar_contenido(email_crudo):
    """
    Los emails llegan codificados en base64.
    Esta función los convierte a texto legible.
    """
    partes = email_crudo.get('payload', {})

    # Algunos emails tienen el contenido directo, otros en partes
    if 'parts' in partes:
        for parte in partes['parts']:
            if parte['mimeType'] in ['text/html', 'text/plain']:
                datos = parte['body'].get('data', '')
                if datos:
                    # Decodificamos de base64 a texto normal
                    texto = base64.urlsafe_b64decode(datos).decode('utf-8', errors='replace')
                    return texto
    else:
        datos = partes.get('body', {}).get('data', '')
        if datos:
            texto = base64.urlsafe_b64decode(datos).decode('utf-8', errors='replace')
            return texto

    return ''

def parsear_bac(email_crudo):
    """
    Extrae los datos de un email de BAC.
    """
    contenido = decodificar_contenido(email_crudo)
    soup = BeautifulSoup(contenido, 'html.parser')
    texto = soup.get_text()
    
    # Limpiamos espacios múltiples y saltos de línea
    texto = re.sub(r'\s+', ' ', texto)
    
    # Campos con espacio después de los dos puntos
    comercio = re.search(r'Comercio:\s*(.+?)\s*Ciudad', texto)
    fecha = re.search(r'Fecha:\s*(.+?)\s*(VISA|MASTER)', texto)
    monto = re.search(r'Monto:\s*(CRC|USD)\s*([\d,]*\.[\d]{2})', texto)
    tipo = re.search(r'Tipo de Transacci[oó]n:\s*(\w+)', texto)
    
    # La tarjeta aparece como "VISA************1234" o "MASTER************1234"
    # El patrón busca VISA o MASTER seguido de asteriscos y 4 dígitos
    tarjeta = re.search(r'(VISA|MASTER)\*+(\d{4})', texto)

    return {
        'banco': 'BAC',
        'comercio': comercio.group(1).strip() if comercio else 'N/A',
        'moneda': monto.group(1) if monto else 'N/A',
        'monto': monto.group(2).replace(',', '') if monto else 'N/A',
        'fecha': fecha.group(1).strip() if fecha else 'N/A',
        'tipo': tipo.group(1).strip() if tipo else 'N/A',
        'tarjeta': f'{tarjeta.group(1)} ****{tarjeta.group(2)}' if tarjeta else 'N/A',
    }

def parsear_bcr(email_crudo):
    contenido = decodificar_contenido(email_crudo)
    soup = BeautifulSoup(contenido, 'html.parser')
    
    filas = soup.find_all('tr')
    
    datos_fila = []
    for fila in filas:
        celdas = fila.find_all('td')
        if len(celdas) == 7:
            datos_fila = [celda.get_text(strip=True) for celda in celdas]
            break
    
    tarjeta = re.search(r'\*{4}-\*{4}-\*{4}-(\d{4})', soup.get_text())
    
    if datos_fila:
        # Normalizamos los nombres de moneda a formato estándar
        monedas_bcr = {
            'COLON COSTA RICA': 'CRC',
            'US DOLLAR': 'USD'
        }
        moneda_raw = datos_fila[4] if len(datos_fila) > 4 else 'N/A'
        moneda_normalizada = monedas_bcr.get(moneda_raw, moneda_raw)
        
        return {
            'banco': 'BCR',
            'comercio': datos_fila[5] if len(datos_fila) > 5 else 'N/A',
            'moneda': moneda_normalizada,
            'monto': datos_fila[3].replace(',', '') if len(datos_fila) > 3 else 'N/A',
            'fecha': datos_fila[0] if len(datos_fila) > 0 else 'N/A',
            'tipo': 'COMPRA',
            'tarjeta': f'****{tarjeta.group(1)}' if tarjeta else 'N/A',
            'estado': datos_fila[6] if len(datos_fila) > 6 else 'N/A',
        }
    return None

def parsear_credisiman(email_crudo):
    """
    Extrae los datos de un email de CrediSiman.
    Maneja dos formatos: USD $ y CRC ¢
    Retorna None si no es un email de transacción (login, OTP, etc.)
    """
    contenido = decodificar_contenido(email_crudo)
    soup = BeautifulSoup(contenido, 'html.parser')
    texto = soup.get_text().replace('*', '')

    # Limpiamos saltos de línea múltiples para que el texto quede en una sola línea
    texto = re.sub(r'\s+', ' ', texto)

    # Ahora el patrón busca tanto $ (USD) como ¢ (CRC)
    monto = re.search(r'por\s+(CRC|USD)\s+[\$¢]\s*([\d,]+\.[\d]{2})', texto)

    # Si no hay monto, no es un email de transacción
    # (puede ser notificación de login, código OTP, etc.)
    if not monto:
        return None

    # El comercio está entre "en " y " el día"
    comercio = re.search(r'en\s+(.+?)\s+el d[ií]a', texto)

    fecha = re.search(r'el d[ií]a\s+(\d{2}/\d{2}/\d{4})', texto)
    hora = re.search(r'a las\s+(\d{2}:\d{2}\s+[AP]M)', texto)
    tarjeta = re.search(r'CREDISIMAN VISA CLASICA\s+(\d{4})', texto)

    return {
        'banco': 'CrediSiman',
        'comercio': comercio.group(1).strip() if comercio else 'N/A',
        'moneda': monto.group(1),
        'monto': monto.group(2).replace(',', ''),
        'fecha': fecha.group(1) if fecha else 'N/A',
        'hora': hora.group(1) if hora else 'N/A',
        'tipo': 'COMPRA',
        'tarjeta': f'****{tarjeta.group(1)}' if tarjeta else 'N/A',
    }

def parsear_bcr_debito(email_crudo):
    contenido = decodificar_contenido(email_crudo)
    soup = BeautifulSoup(contenido, 'html.parser')
    
    texto = soup.get_text()
    texto = texto.encode('utf-8', errors='ignore').decode('utf-8', errors='ignore')
    texto = re.sub(r'\s+', ' ', texto)
    texto = limpiar_encoding(texto)
    
    # Si el email no contiene "Monto:", no es una transacción, lo ignoramos
    if 'Monto:' not in texto:
        return None
    
    # Determinamos si es ingreso o gasto
    es_acreditado = 'se le ha acreditado' in texto.lower()
    
    if es_acreditado:
        tipo = 'DEPOSITO'
        entidad = re.search(r'Entidad destino:\s*(.+?)\s*Monto', texto)
    else:
        tipo = 'SINPE'
        entidad = re.search(r'Entidad Origen:\s*(.+?)\s*Monto', texto)
    
    monto = re.search(r'Monto:\s*([\d,]+\.?\d*)\s*Colones', texto)
    fecha = re.search(r'realizada el\s*(\d{2}/\d{2}/\d{4})', texto)

    # Sin monto o fecha (p. ej. si viene en dólares) se guardaría como ₡0:
    # mejor que lo intente el LLM.
    if not monto or not fecha:
        return None

    descripcion = re.search(r'Descripción:\s*(.+?)\s*Esta transacción', texto)
    
    if descripcion:
        comercio = descripcion.group(1).strip()
    elif entidad:
        comercio = entidad.group(1).strip()
    else:
        comercio = 'Transferencia BCR'
    
    return {
        'banco': 'BCR',
        'comercio': comercio,
        'moneda': 'CRC',
        'monto': monto.group(1).replace(',', '') if monto else 'N/A',
        'fecha': fecha.group(1) if fecha else 'N/A',
        'tipo': tipo,
        'tarjeta': 'N/A',
        'estado': 'Aprobada',
    }

def parsear_bac_sinpe(email_crudo):
    """
    Parsea emails de transferencias SINPE enviadas desde el BAC
    (débitos de tu cuenta hacia otra cuenta)
    """
    contenido = decodificar_contenido(email_crudo)
    soup = BeautifulSoup(contenido, 'html.parser')
    texto = re.sub(r'\s+', ' ', soup.get_text())
    
    # Extraemos los campos
    referencia = re.search(r'número de referencia\s*(\S+),', texto)
    monto = re.search(r'monto de\s*([\d,]+\.?\d*)\s*Colones', texto)
    fecha = re.search(r'Día y hora:\s*(\d{2}/\d{2}/\d{4})', texto)
    hora = re.search(r'(\d{2}/\d{2}/\d{4})\s*(\d{2}:\d{2}:\d{2}\s*[ap]\.m\.)', texto)
    iban = re.search(r'cuenta IBAN\s*(\S+)\s*por', texto)

    return {
        'banco': 'BAC',
        'comercio': f'SINPE {referencia.group(1)[:10]}...' if referencia else 'Transferencia SINPE',
        'moneda': 'CRC',
        'monto': monto.group(1).replace(',', '') if monto else 'N/A',
        'fecha': fecha.group(1) if fecha else 'N/A',
        'tipo': 'SINPE',
        'tarjeta': iban.group(1) if iban else 'N/A',
        'estado': 'Aprobada',
    }

def parsear_bcr_sinpe(email_crudo):
    """
    Parsea emails de SINPE Móvil recibidos en el BCR.
    Remitente: mensajero@bancobcr.com
    """
    contenido = decodificar_contenido(email_crudo)
    soup = BeautifulSoup(contenido, 'html.parser')
    texto = re.sub(r'\s+', ' ', soup.get_text())

    # Verificamos que sea una transacción y no otro email del mensajero
    if 'Monto:' not in texto:
        return None

    monto = re.search(r'Monto:\s*([\d,]+\.?\d*)', texto)
    fecha = re.search(r'realizada el\s*(\d{2}/\d{2}/\d{4})', texto)
    motivo = re.search(r'Motivo:\s*(.+?)\s*Esta transacci', texto)
    origen = re.search(r'Nombre cliente origen:\s*(.+?)\s*Entidad', texto)

    # Usamos el motivo como descripción, o el nombre del origen si no hay motivo
    if motivo:
        comercio = motivo.group(1).strip()
    elif origen:
        comercio = f'SINPE de {origen.group(1).strip()}'
    else:
        comercio = 'SINPE Móvil BCR'

    return {
        'banco': 'BCR',
        'comercio': comercio,
        'moneda': 'CRC',
        'monto': monto.group(1).replace(',', '') if monto else 'N/A',
        'fecha': fecha.group(1) if fecha else 'N/A',
        'tipo': 'SINPE',
        'tarjeta': 'N/A',
        'estado': 'Aprobada',
    }