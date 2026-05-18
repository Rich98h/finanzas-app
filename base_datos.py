import os
import hashlib
from supabase import create_client
from dotenv import load_dotenv
from categorizador import categorizar

# load_dotenv() lee el archivo .env y carga las variables
# como si fueran variables del sistema operativo
load_dotenv()

# os.getenv() busca una variable de entorno por nombre
# Es más seguro que escribir las credenciales directamente en el código
SUPABASE_URL = os.getenv('SUPABASE_URL')
SUPABASE_KEY = os.getenv('SUPABASE_KEY')

# Creamos el cliente de Supabase — es el objeto que usamos
# para hablar con la base de datos
supabase = create_client(SUPABASE_URL, SUPABASE_KEY)

def hash_email_id(email_id: str) -> str:
    """SHA-256 of the Gmail message ID — used for dedup without storing plaintext IDs."""
    return hashlib.sha256(email_id.encode()).hexdigest()

_hash_email_id = hash_email_id  # alias para retrocompatibilidad


def obtener_email_hashes_existentes() -> set:
    """
    Trae todos los email_id_hash ya guardados en DB.
    Sirve para skipear `messages.get` de emails que ya conocemos
    (la optimización principal del sync: 1700 round-trips → ~0).
    Si falla la query, retorna set vacío y el sync sigue (más lento).
    """
    todos = set()
    try:
        offset = 0
        page = 1000
        while True:
            result = supabase.table('transacciones') \
                .select('email_id_hash') \
                .range(offset, offset + page - 1) \
                .execute()
            data = result.data or []
            for row in data:
                h = row.get('email_id_hash')
                if h:
                    todos.add(h)
            if len(data) < page:
                break
            offset += page
    except Exception as e:
        print(f"Aviso: no se pudieron precargar hashes existentes: {e}")
    return todos


def guardar_transaccion(transaccion, email_id, user_id=None):
    """
    Guarda una transacción en la base de datos.
    Usa email_id_hash (SHA-256) para detectar duplicados sin guardar el ID en texto claro.
    user_id asocia la fila al usuario que disparó el sync; None para syncs programados.

    Retorna: 'guardado' | 'duplicado' | 'error'
    """
    try:
        tipo = transaccion.get('tipo', 'COMPRA')
        categoria = categorizar(transaccion.get('comercio', ''), tipo)

        registro = {
            'banco':          transaccion['banco'],
            'comercio':       transaccion['comercio'],
            'monto':          float(transaccion['monto']) if transaccion['monto'] != 'N/A' else 0,
            'moneda':         transaccion['moneda'],
            'fecha':          transaccion['fecha'],
            'tipo':           tipo,
            'tarjeta':        transaccion.get('tarjeta', 'N/A'),
            'estado':         transaccion.get('estado', 'Aprobada'),
            'email_id':       None,
            'email_id_hash':  hash_email_id(email_id),
            'categoria':      categoria,
        }
        if user_id:
            registro['user_id'] = user_id

        supabase.table('transacciones').insert(registro).execute()
        return 'guardado'

    except Exception as e:
        msg = str(e).lower()
        if 'duplicate' in msg or 'unique' in msg:
            return 'duplicado'
        print(f"Error al guardar: {e}")
        return 'error'

def obtener_fecha_ultimo_email():
    """
    Busca la transacción más reciente guardada y retorna su fecha en formato
    YYYY/MM/DD (que es lo que entiende el filtro de búsqueda de Gmail).
    Le resta 1 día como margen de seguridad para no perder emails del borde.
    Si no hay ninguna transacción, retorna la fecha de inicio por defecto.
    """
    from datetime import datetime, timedelta

    resultado = supabase.table('transacciones')\
        .select('creado_en')\
        .order('creado_en', desc=True)\
        .limit(1)\
        .execute()

    if resultado.data:
        fecha_str = resultado.data[0]['creado_en']
        # creado_en viene como "2025-04-15T20:30:00+00:00" o similar
        fecha = datetime.fromisoformat(fecha_str.replace('Z', '+00:00'))
        fecha_inicio = fecha - timedelta(days=7)
        return fecha_inicio.strftime('%Y/%m/%d')

    return '2025/01/01'  # fallback si la base de datos está vacía


def obtener_transacciones():
    """
    Obtiene todas las transacciones de la base de datos,
    ordenadas de más reciente a más antigua.
    """
    resultado = supabase.table('transacciones')\
        .select('*')\
        .order('creado_en', desc=True)\
        .execute()
    
    return resultado.data

if __name__ == '__main__':
    # Probamos que la conexión funciona trayendo las transacciones
    transacciones = obtener_transacciones()
    print(f"Conexión exitosa. Transacciones en la base de datos: {len(transacciones)}")