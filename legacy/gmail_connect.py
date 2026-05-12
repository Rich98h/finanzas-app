# Importamos las librerías que instalamos antes
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from google.auth.transport.requests import Request
from googleapiclient.discovery import build
import os

# Este es el permiso que le pedimos a Google
# "readonly" significa que solo vamos a LEER emails, nunca modificarlos
SCOPES = ['https://www.googleapis.com/auth/gmail.readonly']

def conectar_gmail():
    """
    Esta función se encarga de conectarse a Gmail.
    - En local: la primera vez abre el navegador para autenticación OAuth2.
    - En producción (HEADLESS=true): solo renueva tokens existentes. Si no hay
      token válido, lanza un error claro con instrucciones.
    """

    headless = os.getenv("HEADLESS", "false").lower() == "true"
    creds = None

    # Si ya existe un archivo token.json, lo cargamos
    if os.path.exists('token.json'):
        creds = Credentials.from_authorized_user_file('token.json', SCOPES)

    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            # Renovamos el token automáticamente (funciona en producción)
            creds.refresh(Request())
            with open('token.json', 'w') as token:
                token.write(creds.to_json())
        elif headless:
            raise RuntimeError(
                "No hay credenciales válidas de Gmail en modo headless. "
                "Generá token.json localmente ejecutando gmail_connect.py, "
                "luego guardá su contenido en la variable de entorno GMAIL_TOKEN_JSON."
            )
        else:
            # Local: abre el navegador para iniciar sesión
            flow = InstalledAppFlow.from_client_secrets_file('credentials.json', SCOPES)
            creds = flow.run_local_server(port=0)
            with open('token.json', 'w') as token:
                token.write(creds.to_json())

    servicio = build('gmail', 'v1', credentials=creds)
    return servicio

# Este bloque solo se ejecuta si corrés este archivo directamente
if __name__ == '__main__':
    servicio = conectar_gmail()
    print("Conexión exitosa con Gmail!")