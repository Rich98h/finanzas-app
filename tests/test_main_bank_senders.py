import os, sys
from unittest.mock import patch, MagicMock

# conftest.py installs supabase + dotenv stubs and env vars before this runs.
# All local modules import cleanly — no stubs needed here.

from main import app
from fastapi.testclient import TestClient
client = TestClient(app, follow_redirects=False)


def test_post_bank_senders_happy_path():
    with patch("main._decode_jwt", return_value="user-1"), \
         patch("main.bs.agregar_sender") as mock_add:
        r = client.post("/bank-senders", json={"sender_email": "x@bank.cr", "label": "Bank"},
                        headers={"Authorization": "Bearer x"})
    assert r.status_code == 200
    mock_add.assert_called_once_with("user-1", "x@bank.cr", "Bank")


def test_post_bank_senders_400_if_no_email():
    with patch("main._decode_jwt", return_value="user-1"):
        r = client.post("/bank-senders", json={"label": "X"},
                        headers={"Authorization": "Bearer x"})
    assert r.status_code == 400


def test_post_bank_senders_400_if_malformed_email():
    with patch("main._decode_jwt", return_value="user-1"):
        r = client.post("/bank-senders", json={"sender_email": "not-an-email", "label": "X"},
                        headers={"Authorization": "Bearer x"})
    assert r.status_code == 400


def test_post_bank_senders_400_if_no_dot_in_domain():
    with patch("main._decode_jwt", return_value="user-1"):
        r = client.post("/bank-senders", json={"sender_email": "x@localhost", "label": "X"},
                        headers={"Authorization": "Bearer x"})
    assert r.status_code == 400


def test_delete_bank_senders_happy_path():
    with patch("main._decode_jwt", return_value="user-1"), \
         patch("main.bs.desactivar_sender") as mock_del:
        r = client.delete("/bank-senders/x@bank.cr", headers={"Authorization": "Bearer x"})
    assert r.status_code == 200
    mock_del.assert_called_once_with("user-1", "x@bank.cr")


def test_scan_412_if_gmail_not_connected():
    with patch("main._decode_jwt", return_value="user-1"), \
         patch("main.gts.load_token", return_value=None):
        r = client.get("/scan-bank-senders", headers={"Authorization": "Bearer x"})
    assert r.status_code == 412


def test_scan_returns_sugerencias():
    fake_service = MagicMock()
    fake_service.users.return_value.messages.return_value.list.return_value.execute.return_value = {
        "messages": [{"id": "m1"}, {"id": "m2"}],
    }
    def fake_get(userId, id, format, metadataHeaders):
        from_header = "<notif@bancopopular.fi.cr>" if id == "m1" else "<unknown@randomsite.com>"
        m = MagicMock()
        m.execute.return_value = {"payload": {"headers": [{"name": "From", "value": from_header}]}}
        return m
    fake_service.users.return_value.messages.return_value.get.side_effect = fake_get

    with patch("main._decode_jwt", return_value="user-1"), \
         patch("main.gts.load_token", return_value={"refresh_token": "rt", "gmail_email": "x", "scope": "x"}), \
         patch("main.construir_servicio_gmail", return_value=fake_service), \
         patch("main.bs.obtener_senders_activos", return_value=[]):
        r = client.get("/scan-bank-senders", headers={"Authorization": "Bearer x"})

    assert r.status_code == 200
    data = r.json()
    sugerencias = data["sugerencias"]
    popular_sug = next((s for s in sugerencias if "popular" in s["email"]), None)
    assert popular_sug is not None
    assert popular_sug["high_confidence"] is True


def test_delete_respeta_mayusculas_del_sender_guardado():
    """BCRNotificacion@bancobcr.com está guardado con mayúsculas; en minúsculas no matchea."""
    with patch("main._decode_jwt", return_value="user-1"), \
         patch("main.bs.desactivar_sender") as mock_del:
        client.delete("/bank-senders/BCRNotificacion%40bancobcr.com", headers={"Authorization": "Bearer x"})
    mock_del.assert_called_once_with("user-1", "BCRNotificacion@bancobcr.com")


def _post_sender(ya_tiene):
    with patch("main._decode_jwt", return_value="user-1"), \
         patch("main.bs.tiene_senders", return_value=ya_tiene), \
         patch("main.bs.seed_senders_defaults") as mock_seed, \
         patch("main.bs.agregar_sender"):
        client.post("/bank-senders", json={"sender_email": "x@bank.cr", "label": "Bank"},
                    headers={"Authorization": "Bearer x"})
    return mock_seed


def test_post_siembra_defaults_si_es_el_primer_sender():
    _post_sender(ya_tiene=False).assert_called_once_with("user-1")


def test_post_no_reactiva_defaults_si_ya_tenia_senders():
    _post_sender(ya_tiene=True).assert_not_called()


def _scan(service, activos=()):
    with patch("main._decode_jwt", return_value="user-1"), \
         patch("main.gts.load_token", return_value={"refresh_token": "rt", "gmail_email": "x", "scope": "x"}), \
         patch("main.gts.revoke") as mock_revoke, \
         patch("main.construir_servicio_gmail", return_value=service), \
         patch("main.bs.obtener_senders_activos", return_value=list(activos)):
        r = client.get("/scan-bank-senders", headers={"Authorization": "Bearer x"})
    return r, mock_revoke


def test_scan_401_si_el_token_de_gmail_vencio():
    service = MagicMock()
    service.users.return_value.messages.return_value.list.return_value.execute.side_effect = \
        Exception("invalid_grant: Token has been expired or revoked.")
    r, mock_revoke = _scan(service)
    assert r.status_code == 401
    assert r.json()["detail"]["error"] == "gmail_token_expired"
    mock_revoke.assert_called_once_with("user-1")


def test_scan_no_sugiere_un_sender_activo_guardado_con_mayusculas():
    service = MagicMock()
    messages = service.users.return_value.messages.return_value
    messages.list.return_value.execute.return_value = {"messages": [{"id": "m1"}]}
    messages.get.return_value.execute.return_value = {
        "payload": {"headers": [{"name": "From", "value": "BCR <BCRNotificacion@bancobcr.com>"}]}
    }
    r, _ = _scan(service, [{"email": "BCRNotificacion@bancobcr.com", "label": "BCR Cuenta"}])
    assert r.json()["sugerencias"] == []
