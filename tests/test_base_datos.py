import os
import sys
from unittest.mock import MagicMock
import pytest

os.environ.setdefault("SUPABASE_URL", "https://x.supabase.co")
os.environ.setdefault("SUPABASE_KEY", "dummy")

_mock_client = MagicMock()
_mock_supabase = MagicMock()
_mock_supabase.create_client.return_value = _mock_client
sys.modules.setdefault("supabase", _mock_supabase)
sys.modules.setdefault("dotenv", MagicMock())

# Stub categorizador
_cat_mock = MagicMock()
_cat_mock.categorizar.return_value = "Otros"
sys.modules.setdefault("categorizador", _cat_mock)

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import base_datos as bd


def _tx():
    return {
        "banco": "BCR", "comercio": "Test", "monto": "100", "moneda": "CRC",
        "fecha": "01/01/2026", "tipo": "COMPRA", "tarjeta": "****1234",
        "estado": "Aprobada",
    }


def test_guardar_requires_user_id():
    with pytest.raises(ValueError, match="user_id"):
        bd.guardar_transaccion(_tx(), "email-id", None)


def test_guardar_with_user_id_inserts():
    _mock_client.reset_mock()
    _mock_client.table.return_value.insert.return_value.execute.return_value = MagicMock()
    result = bd.guardar_transaccion(_tx(), "email-id-123", "user-1")
    assert result == "guardado"
    insert_call = _mock_client.table.return_value.insert.call_args[0][0]
    assert insert_call["user_id"] == "user-1"
    assert insert_call["email_id_hash"] is not None
    assert insert_call["email_id"] is None  # plaintext id NOT stored


def test_obtener_hashes_filtra_por_user():
    _mock_client.reset_mock()
    _mock_client.table.return_value.select.return_value.eq.return_value.range.return_value.execute.return_value = MagicMock(data=[])
    bd.obtener_email_hashes_existentes("user-1")
    eq_call = _mock_client.table.return_value.select.return_value.eq.call_args
    assert eq_call[0] == ("user_id", "user-1")


def test_obtener_hashes_requires_user():
    with pytest.raises(ValueError):
        bd.obtener_email_hashes_existentes(None)


def test_obtener_fecha_filtra_por_user():
    _mock_client.reset_mock()
    chain = _mock_client.table.return_value.select.return_value.eq.return_value.order.return_value.limit.return_value
    chain.execute.return_value = MagicMock(data=[])
    bd.obtener_fecha_ultimo_email("user-1")
    eq_call = _mock_client.table.return_value.select.return_value.eq.call_args
    assert eq_call[0] == ("user_id", "user-1")


def test_obtener_fecha_requires_user():
    with pytest.raises(ValueError):
        bd.obtener_fecha_ultimo_email(None)
