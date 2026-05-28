import os
import sys
from unittest.mock import MagicMock
import pytest

_cat_mock = MagicMock()
_cat_mock.categorizar.return_value = "Otros"

_CATEGORIAS_VALIDAS = [
    "Supermercado", "Otros", "Restaurantes", "Servicios", "Transporte",
    "Educación", "Salud", "Entretenimiento", "Retiro SINPE", "Transferencia", "Ingresos",
]

import base_datos as bd
# Keep _mock_client reference pointing at bd.supabase for backward compat with tests below
_mock_client = bd.supabase


@pytest.fixture(autouse=True)
def _patch_bd_categorizer(monkeypatch):
    """
    Patch base_datos's module-level 'categorizar' and 'CATEGORIAS_VALIDAS' bindings
    so they use _cat_mock regardless of when base_datos was originally imported.
    Also ensure _mock_client tracks bd.supabase for this test.
    """
    monkeypatch.setattr(bd, "categorizar", _cat_mock.categorizar, raising=False)
    monkeypatch.setattr(bd, "CATEGORIAS_VALIDAS", _CATEGORIAS_VALIDAS, raising=False)
    monkeypatch.setattr(bd, "supabase", _mock_client, raising=False)
    monkeypatch.setattr(bd, "obtener_reglas_usuario", lambda uid: [], raising=False)
    yield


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


def test_guardar_con_categoria_llm_valida_no_llama_categorizador():
    _mock_client.reset_mock()
    _cat_mock.reset_mock()
    captured = {}

    def fake_insert(payload):
        captured.update(payload)
        return MagicMock(execute=MagicMock())

    _mock_client.table.return_value.insert.side_effect = fake_insert

    tx = {
        "banco": "LLM", "comercio": "WALMART", "monto": "5000", "moneda": "CRC",
        "fecha": "01/01/2026", "tipo": "COMPRA", "tarjeta": "****1234",
        "estado": "Aprobada", "categoria_llm": "Supermercado",
    }
    bd.guardar_transaccion(tx, "email-id", "user-1")

    assert captured["categoria"] == "Supermercado"
    _cat_mock.categorizar.assert_not_called()


def test_guardar_con_categoria_llm_invalida_fallback_a_categorizador():
    _mock_client.reset_mock()
    _cat_mock.reset_mock()
    _cat_mock.categorizar.return_value = "Otros"
    captured = {}
    _mock_client.table.return_value.insert.side_effect = lambda p: (captured.update(p), MagicMock(execute=MagicMock()))[1]

    tx = {
        "banco": "LLM", "comercio": "X", "monto": "100", "moneda": "CRC",
        "fecha": "01/01/2026", "tipo": "COMPRA", "tarjeta": "N/A",
        "estado": "Aprobada", "categoria_llm": "InventadaQueNoExiste",
    }
    bd.guardar_transaccion(tx, "email-id", "user-1")

    assert captured["categoria"] == "Otros"
    _cat_mock.categorizar.assert_called_once()


def test_guardar_sin_categoria_llm_usa_categorizador():
    _mock_client.reset_mock()
    _cat_mock.reset_mock()
    _cat_mock.categorizar.return_value = "Otros"
    captured = {}
    _mock_client.table.return_value.insert.side_effect = lambda p: (captured.update(p), MagicMock(execute=MagicMock()))[1]

    bd.guardar_transaccion(_tx(), "email-id", "user-1")

    assert captured["categoria"] == "Otros"
    _cat_mock.categorizar.assert_called_once()


def test_obtener_transacciones_requires_user_id():
    with pytest.raises(ValueError, match="user_id"):
        bd.obtener_transacciones(None)


def test_obtener_transacciones_filters_by_user():
    _mock_client.reset_mock()
    chain = _mock_client.table.return_value.select.return_value.eq.return_value
    chain.order.return_value.execute.return_value = MagicMock(data=[])
    bd.obtener_transacciones("user-1")
    eq_call = _mock_client.table.return_value.select.return_value.eq.call_args
    assert eq_call[0] == ("user_id", "user-1")


def test_guardar_monto_fuera_de_rango_retorna_error():
    tx_alto = {**_tx(), "monto": "2000000000"}
    result = bd.guardar_transaccion(tx_alto, "msg-x", "user-1")
    assert result == "error"


def test_guardar_monto_negativo_retorna_error():
    tx_neg = {**_tx(), "monto": "-1"}
    result = bd.guardar_transaccion(tx_neg, "msg-x", "user-1")
    assert result == "error"


def test_guardar_duplicado_detectado_por_codigo_23505():
    _mock_client.reset_mock()
    # Clear any side_effect left on insert by previous tests before setting execute side_effect
    _mock_client.table.return_value.insert.side_effect = None
    err = Exception("some unrelated message")
    err.code = '23505'
    _mock_client.table.return_value.insert.return_value.execute.side_effect = err
    result = bd.guardar_transaccion(_tx(), "msg-dup", "user-1")
    assert result == "duplicado"


def test_regla_usuario_gana_sobre_llm():
    _mock_client.reset_mock()
    _mock_client.table.return_value.insert.return_value.execute.return_value = MagicMock()
    tx = _tx()
    tx["comercio"] = "UBER TRIP 123"
    tx["categoria_llm"] = "Salud"
    reglas = [{"pattern": "uber", "categoria": "Transporte"}]
    bd.guardar_transaccion(tx, "msg-r1", "user-1", reglas_usuario=reglas)
    insert_call = _mock_client.table.return_value.insert.call_args[0][0]
    assert insert_call["categoria"] == "Transporte"


def test_regla_usuario_gana_sobre_builtin():
    _mock_client.reset_mock()
    _mock_client.table.return_value.insert.return_value.execute.return_value = MagicMock()
    tx = _tx()
    tx["comercio"] = "PANADERIA LA ESPIGA"
    reglas = [{"pattern": "panaderia", "categoria": "Supermercado"}]
    bd.guardar_transaccion(tx, "msg-r2", "user-1", reglas_usuario=reglas)
    insert_call = _mock_client.table.return_value.insert.call_args[0][0]
    assert insert_call["categoria"] == "Supermercado"


def test_sin_reglas_usa_comportamiento_actual():
    _mock_client.reset_mock()
    _mock_client.table.return_value.insert.return_value.execute.return_value = MagicMock()
    bd.guardar_transaccion(_tx(), "msg-r3", "user-1", reglas_usuario=[])
    insert_call = _mock_client.table.return_value.insert.call_args[0][0]
    # _cat_mock.categorizar.return_value = "Otros" (set in module)
    assert insert_call["categoria"] == "Otros"


def test_aplicar_reglas_ignora_categoria_invalida():
    # Usa la referencia ya enlazada en bd (base_datos se importa antes de que
    # otros tests stubien sys.modules['categorization_rules']).
    reglas = [{"pattern": "uber", "categoria": "NoExiste"}]
    assert bd.aplicar_reglas("uber trip", reglas, _CATEGORIAS_VALIDAS) is None
