import datetime as dt
from unittest.mock import patch, MagicMock

import pytest
from fastapi.testclient import TestClient
from main import app

client = TestClient(app)
AUTH = {"Authorization": "Bearer x"}


def _hace(segundos):
    return (dt.datetime.now(dt.timezone.utc) - dt.timedelta(seconds=segundos)).isoformat()


def _run(started, finished=None):
    return {"started_at": started, "finished_at": finished, "result_json": None, "error_text": None}


def _sync(ultimo_run=None, **kw):
    with patch("main._decode_jwt", return_value="user-1"), \
         patch("main.gts") as mock_gts, \
         patch("main._supabase"), \
         patch("main._ultimo_run", return_value=ultimo_run), \
         patch("main.construir_servicio_gmail"), \
         patch("main.sincronizar", **kw) as mock_sync:
        r = client.post("/sync", headers=AUTH)
    return r, mock_sync, mock_gts


def test_sync_ok_devuelve_el_resultado():
    r, _, _ = _sync(return_value={"guardados": 3})
    assert r.status_code == 200
    assert r.json() == {"guardados": 3}


def test_sync_429_si_gmail_agota_la_cuota_y_no_desconecta():
    r, _, mock_gts = _sync(side_effect=Exception("<HttpError 403 ... 'reason': 'rateLimitExceeded'>"))
    assert r.status_code == 429
    assert r.json()["detail"]["error"] == "gmail_rate_limited"
    mock_gts.revoke.assert_not_called()


def test_sync_409_si_ya_hay_uno_corriendo():
    r, mock_sync, _ = _sync(ultimo_run=_run(_hace(60)), return_value={})
    assert r.status_code == 409
    mock_sync.assert_not_called()


@pytest.mark.parametrize("run", [_run(_hace(3600)), _run(_hace(60), finished=_hace(30))])
def test_sync_arranca_si_el_anterior_murio_o_termino(run):
    r, _, _ = _sync(ultimo_run=run, return_value={"guardados": 0})
    assert r.status_code == 200


@pytest.mark.parametrize("segundos,en_progreso,stalled", [(600, True, False), (3600, False, True)])
def test_status_distingue_un_sync_largo_de_uno_muerto(segundos, en_progreso, stalled):
    with patch("main._decode_jwt", return_value="user-1"), \
         patch("main._ultimo_run", return_value=_run(_hace(segundos))):
        data = client.get("/sync/status", headers=AUTH).json()
    assert (data["en_progreso"], data["stalled"]) == (en_progreso, stalled)


def _sync_con_body(body):
    with patch("main._decode_jwt", return_value="user-1"), patch("main.gts"), patch("main._supabase"), \
         patch("main._ultimo_run", return_value=None), patch("main.construir_servicio_gmail"), \
         patch("main.sincronizar", return_value={}) as mock_sync:
        return client.post("/sync", headers=AUTH, json=body), mock_sync


def test_sync_pasa_el_rango_pedido():
    _, mock_sync = _sync_con_body({"since": "2026-06-01", "until": "2026-07-01"})
    assert mock_sync.call_args.kwargs == {"since": "2026-06-01", "until": "2026-07-01"}


def test_sync_400_si_la_fecha_no_es_valida():
    r, mock_sync = _sync_con_body({"since": "2026-06-01 from:otro@x.com"})
    assert r.status_code == 400
    mock_sync.assert_not_called()
