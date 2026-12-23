import os
import sys
from unittest.mock import MagicMock
import pytest

sys.modules["categorizador"] = MagicMock(categorizar=MagicMock(return_value="Otros"))

import bank_senders as bs
# Keep _mock_client reference pointing at bs._supabase for backward compat with tests below
_mock_client = bs._supabase


def test_seed_defaults_inserts_six():
    _mock_client.reset_mock()
    captured = []
    def fake_upsert(rows, on_conflict=None):
        captured.append((rows, on_conflict))
        return MagicMock(execute=MagicMock())
    _mock_client.table.return_value.upsert.side_effect = fake_upsert

    count = bs.seed_senders_defaults("user-1")

    assert count == 6
    rows, on_conflict = captured[0]
    assert len(rows) == 6
    assert all(r["user_id"] == "user-1" for r in rows)
    assert all(r["active"] is True for r in rows)
    assert on_conflict == "user_id,sender_email"


def test_obtener_activos_filtra_por_active_y_user():
    _mock_client.reset_mock()
    _mock_client.table.return_value.select.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(
        data=[{"sender_email": "a@b.com", "label": "Banco A"}]
    )
    result = bs.obtener_senders_activos("user-1")
    assert result == [{"email": "a@b.com", "label": "Banco A"}]


def test_obtener_activos_vacio_retorna_lista_vacia():
    _mock_client.table.return_value.select.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(data=[])
    assert bs.obtener_senders_activos("user-2") == []


def test_agregar_sender():
    _mock_client.reset_mock()
    captured = []
    def fake_upsert(row, on_conflict=None):
        captured.append((row, on_conflict))
        return MagicMock(execute=MagicMock())
    _mock_client.table.return_value.upsert.side_effect = fake_upsert
    bs.agregar_sender("user-1", "new@bank.cr", "New Bank")
    row, on_conflict = captured[0]
    assert row == {"user_id": "user-1", "sender_email": "new@bank.cr", "label": "New Bank", "active": True}
    assert on_conflict == "user_id,sender_email"


def test_desactivar_sender():
    _mock_client.reset_mock()
    captured = {}
    def fake_update(payload):
        captured["payload"] = payload
        return MagicMock(eq=MagicMock(return_value=MagicMock(eq=MagicMock(return_value=MagicMock(execute=MagicMock())))))
    _mock_client.table.return_value.update.side_effect = fake_update
    bs.desactivar_sender("user-1", "old@bank.cr")
    assert captured["payload"] == {"active": False}


def test_all_funcs_raise_if_user_id_none():
    with pytest.raises(ValueError):
        bs.obtener_senders_activos(None)
    with pytest.raises(ValueError):
        bs.seed_senders_defaults(None)
    with pytest.raises(ValueError):
        bs.agregar_sender(None, "x@y.com", "Label")
    with pytest.raises(ValueError):
        bs.desactivar_sender(None, "x@y.com")


def test_tiene_senders_cuenta_tambien_los_inactivos():
    _mock_client.reset_mock()
    query = _mock_client.table.return_value.select.return_value.eq
    query.return_value.limit.return_value.execute.return_value = MagicMock(data=[{"sender_email": "a@b.com"}])
    assert bs.tiene_senders("user-1") is True
    # Un solo .eq (user_id): no filtra por active
    query.assert_called_once_with("user_id", "user-1")

    query.return_value.limit.return_value.execute.return_value = MagicMock(data=[])
    assert bs.tiene_senders("user-1") is False
