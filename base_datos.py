import os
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

def guardar_transaccion(transaccion, email_id):
    """
    Guarda una transacción en la base de datos.
    El email_id evita guardar la misma transacción dos veces.
    """
    try:
        # Auto-categorizamos por palabra clave en el comercio.
        # Si no matchea ninguna regla, se guarda como 'Otros' (no como 'Sin categoría'),
        # así aparece en la app desde el primer momento.
        tipo = transaccion.get('tipo', 'COMPRA')
        categoria = categorizar(transaccion.get('comercio', ''), tipo)

        # Armamos el diccionario con los datos a guardar
        # Esto se llama "registro" o "fila" en términos de base de datos
        registro = {
            'banco': transaccion['banco'],
            'comercio': transaccion['comercio'],
            'monto': float(transaccion['monto']) if transaccion['monto'] != 'N/A' else 0,
            'moneda': transaccion['moneda'],
            'fecha': transaccion['fecha'],
            'tipo': tipo,
            'tarjeta': transaccion.get('tarjeta', 'N/A'),
            'estado': transaccion.get('estado', 'Aprobada'),
            'email_id': email_id,
            'categoria': categoria,
        }
        
        # .table('transacciones') indica en qué tabla guardar
        # .insert(registro) inserta el registro
        # .execute() ejecuta la operación
        resultado = supabase.table('transacciones').insert(registro).execute()
        return True
    
    except Exception as e:
        # Si el email_id ya existe (transacción duplicada), Supabase
        # lanza un error. Lo capturamos y retornamos False silenciosamente.
        if 'duplicate' in str(e).lower() or 'unique' in str(e).lower():
            return False  # Ya existía, no es un error real
        print(f"Error al guardar: {e}")
        return False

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