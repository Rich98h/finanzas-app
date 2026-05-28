import os
import hashlib
from supabase import create_client
from dotenv import load_dotenv
from categorizador import categorizar
from llm_parser import CATEGORIAS_VALIDAS
from categorization_rules import obtener_reglas_usuario, aplicar_reglas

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


def obtener_email_hashes_existentes(user_id: str) -> set:
    """
    Trae todos los email_id_hash ya guardados en DB para ESTE user.
    Sirve para skipear `messages.get` de emails que ya conocemos.
    """
    if not user_id:
        raise ValueError("obtener_email_hashes_existentes: user_id is required")
    todos = set()
    try:
        offset = 0
        page = 1000
        while True:
            result = supabase.table('transacciones') \
                .select('email_id_hash') \
                .eq('user_id', user_id) \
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


def guardar_transaccion(transaccion, email_id, user_id, reglas_usuario=None):
    """
    user_id es REQUERIDO desde la migración multi-tenant.
    Sin user_id la fila quedaría invisible por RLS.

    Retorna: 'guardado' | 'duplicado' | 'error'
    """
    if not user_id:
        raise ValueError("guardar_transaccion: user_id is required")

    try:
        tipo = transaccion.get('tipo', 'COMPRA')
        comercio = transaccion.get('comercio', '')

        if reglas_usuario is None:
            reglas_usuario = obtener_reglas_usuario(user_id)

        cat_regla = aplicar_reglas(comercio, reglas_usuario, CATEGORIAS_VALIDAS)
        categoria_llm = transaccion.get('categoria_llm')
        if cat_regla:
            categoria = cat_regla
        elif categoria_llm and categoria_llm in CATEGORIAS_VALIDAS:
            categoria = categoria_llm
        else:
            categoria = categorizar(comercio, tipo)

        _monto_raw = transaccion['monto']
        _monto = float(_monto_raw) if _monto_raw != 'N/A' else 0.0
        if not (0 <= _monto < 1_000_000_000):
            raise ValueError(f"Monto fuera de rango: {_monto_raw!r}")

        registro = {
            'banco':          transaccion['banco'],
            'comercio':       transaccion['comercio'],
            'monto':          _monto,
            'moneda':         transaccion['moneda'],
            'fecha':          transaccion['fecha'],
            'tipo':           tipo,
            'tarjeta':        transaccion.get('tarjeta', 'N/A'),
            'estado':         transaccion.get('estado', 'Aprobada'),
            'email_id':       None,
            'email_id_hash':  hash_email_id(email_id),
            'categoria':      categoria,
            'user_id':        user_id,
        }

        supabase.table('transacciones').insert(registro).execute()
        return 'guardado'

    except Exception as e:
        code = getattr(e, 'code', '') or ''
        msg = str(e).lower()
        if code == '23505' or 'duplicate' in msg or 'unique' in msg:
            return 'duplicado'
        print(f"Error al guardar: {e}")
        return 'error'

def obtener_fecha_ultimo_email(user_id: str):
    """
    Busca la transacción más reciente del user y retorna su fecha en YYYY/MM/DD
    (formato del filtro de Gmail). Resta 7 días como margen.
    """
    if not user_id:
        raise ValueError("obtener_fecha_ultimo_email: user_id is required")
    from datetime import datetime, timedelta

    resultado = supabase.table('transacciones') \
        .select('creado_en') \
        .eq('user_id', user_id) \
        .order('creado_en', desc=True) \
        .limit(1) \
        .execute()

    if resultado.data:
        fecha_str = resultado.data[0]['creado_en']
        fecha = datetime.fromisoformat(fecha_str.replace('Z', '+00:00'))
        fecha_inicio = fecha - timedelta(days=7)
        return fecha_inicio.strftime('%Y/%m/%d')

    return '2025/01/01'


def obtener_transacciones(user_id: str):
    if not user_id:
        raise ValueError("obtener_transacciones: user_id is required")
    resultado = supabase.table('transacciones') \
        .select('*') \
        .eq('user_id', user_id) \
        .order('creado_en', desc=True) \
        .execute()
    return resultado.data

if __name__ == '__main__':
    # Probamos que la conexión funciona trayendo las transacciones
    # user_id es requerido desde la migración multi-tenant
    import sys as _sys
    _uid = _sys.argv[1] if len(_sys.argv) > 1 else None
    transacciones = obtener_transacciones(_uid)
    print(f"Conexión exitosa. Transacciones en la base de datos: {len(transacciones)}")