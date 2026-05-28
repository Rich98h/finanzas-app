"""
Reglas de categorización propias del usuario (tabla user_categorization_rules).
Molde análogo a bank_senders.py.
"""
import os
from supabase import create_client

_SUPABASE_URL = os.getenv("SUPABASE_URL", "")
_SUPABASE_KEY = os.getenv("SUPABASE_KEY", "")
_supabase = create_client(_SUPABASE_URL, _SUPABASE_KEY) if _SUPABASE_URL else None


def obtener_reglas_usuario(user_id: str) -> list[dict]:
    if not user_id:
        raise ValueError("obtener_reglas_usuario: user_id is required")
    res = _supabase.table("user_categorization_rules") \
        .select("pattern, categoria") \
        .eq("user_id", user_id) \
        .eq("active", True) \
        .execute()
    return res.data or []


def aplicar_reglas(comercio: str, reglas: list[dict], categorias_validas) -> str | None:
    """Primera regla cuyo pattern (case-insensitive) sea substring del comercio y
    cuya categoria sea válida. None si ninguna matchea."""
    if not comercio or not reglas:
        return None
    c = comercio.lower()
    for r in reglas:
        pat = (r.get("pattern") or "").lower()
        cat = r.get("categoria")
        if pat and pat in c and cat in categorias_validas:
            return cat
    return None
