"""
Gestion de la tabla user_bank_senders.
Pre-pobla los 6 senders conocidos para users nuevos via seed lazy.
"""
import os
from supabase import create_client

_SUPABASE_URL = os.getenv("SUPABASE_URL", "")
_SUPABASE_KEY = os.getenv("SUPABASE_KEY", "")
_supabase = create_client(_SUPABASE_URL, _SUPABASE_KEY) if _SUPABASE_URL else None


SENDERS_DEFAULT = [
    ("notificacion@notificacionesbaccr.com", "BAC"),
    ("sinpe@notificacionesbaccr.com",        "BAC SINPE"),
    ("bcrtarjestcta@bancobcr.com",           "BCR Tarjeta"),
    ("BCRNotificacion@bancobcr.com",         "BCR Cuenta"),
    ("mensajero@bancobcr.com",               "BCR SINPE"),
    ("no-reply@simaninternet.net",           "CrediSiman"),
]


def obtener_senders_activos(user_id: str) -> list[dict]:
    if not user_id:
        raise ValueError("obtener_senders_activos: user_id is required")
    res = _supabase.table("user_bank_senders") \
        .select("sender_email, label") \
        .eq("user_id", user_id) \
        .eq("active", True) \
        .execute()
    rows = res.data or []
    return [{"email": r["sender_email"], "label": r["label"]} for r in rows]


def tiene_senders(user_id: str) -> bool:
    """True si el user tiene alguna fila, activa o no (o sea: ya fue sembrado)."""
    if not user_id:
        raise ValueError("tiene_senders: user_id is required")
    res = _supabase.table("user_bank_senders") \
        .select("sender_email") \
        .eq("user_id", user_id) \
        .limit(1) \
        .execute()
    return bool(res.data)


def seed_senders_defaults(user_id: str) -> int:
    """UPSERT idempotente de los 6 conocidos. Retorna count del payload (6)."""
    if not user_id:
        raise ValueError("seed_senders_defaults: user_id is required")
    rows = [
        {"user_id": user_id, "sender_email": email, "label": label, "active": True}
        for email, label in SENDERS_DEFAULT
    ]
    _supabase.table("user_bank_senders").upsert(rows, on_conflict="user_id,sender_email").execute()
    return len(rows)


def agregar_sender(user_id: str, sender_email: str, label: str) -> None:
    if not user_id or not sender_email or not label:
        raise ValueError("agregar_sender: user_id, sender_email, label all required")
    _supabase.table("user_bank_senders").upsert({
        "user_id": user_id,
        "sender_email": sender_email,
        "label": label,
        "active": True,
    }, on_conflict="user_id,sender_email").execute()


def desactivar_sender(user_id: str, sender_email: str) -> None:
    if not user_id or not sender_email:
        raise ValueError("desactivar_sender: user_id and sender_email required")
    _supabase.table("user_bank_senders") \
        .update({"active": False}) \
        .eq("user_id", user_id) \
        .eq("sender_email", sender_email) \
        .execute()
