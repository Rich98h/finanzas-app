from gmail_connect import conectar_gmail
from parsers import decodificar_contenido
from bs4 import BeautifulSoup
import re

servicio = conectar_gmail()

resultado = servicio.users().messages().list(
    userId='me',
    q='from:BCRNotificacion@bancobcr.com',
    maxResults=5
).execute()

mensajes = resultado.get('messages', [])

for i, mensaje in enumerate(mensajes):
    email = servicio.users().messages().get(
        userId='me',
        id=mensaje['id'],
        format='full'
    ).execute()
    
    contenido = decodificar_contenido(email)
    soup = BeautifulSoup(contenido, 'html.parser')
    texto = re.sub(r'\s+', ' ', soup.get_text())
    
    # Solo mostramos los que fallan (sin monto o sin descripción)
    if 'Monto' in texto:
        print(f"--- EMAIL #{i+1} ---")
        print(texto[:800])
        print()