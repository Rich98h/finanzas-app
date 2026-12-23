import os
import sys
from unittest.mock import MagicMock, patch
import pytest

# Stubs heavy — use direct assignment (not setdefault) so conftest-installed stubs
# are always overridden with test-specific versions where needed
sys.modules["categorizador"] = MagicMock(categorizar=MagicMock(return_value="Otros"))
sys.modules["bs4"] = MagicMock(BeautifulSoup=MagicMock(return_value=MagicMock(get_text=MagicMock(return_value=""))))
sys.modules["googleapiclient"] = MagicMock()
sys.modules["googleapiclient.discovery"] = MagicMock()
sys.modules["google"] = MagicMock()
sys.modules["google.oauth2"] = MagicMock()
sys.modules["google.oauth2.credentials"] = MagicMock()

# Stubs for new dependencies (bank_senders, llm_parser, categorization_rules)
_mock_bank_senders = MagicMock(
    obtener_senders_activos=MagicMock(return_value=[{"email": "x@y.com", "label": "X"}]),
    seed_senders_defaults=MagicMock(return_value=6),
    tiene_senders=MagicMock(return_value=False),
)
sys.modules["bank_senders"] = _mock_bank_senders
class _ErrorLLM(Exception):
    pass
_mock_llm_parser = MagicMock(extraer_con_llm=MagicMock(return_value=None), ErrorLLM=_ErrorLLM)
sys.modules["llm_parser"] = _mock_llm_parser
_mock_categorization_rules = MagicMock(
    obtener_reglas_usuario=MagicMock(return_value=[]),
)
sys.modules["categorization_rules"] = _mock_categorization_rules


def test_sincronizar_requires_user_id():
    import sincronizar
    with pytest.raises((TypeError, ValueError)):
        sincronizar.sincronizar(None, MagicMock())


def test_sincronizar_requires_gmail_service():
    import sincronizar
    with pytest.raises((TypeError, ValueError)):
        sincronizar.sincronizar("user-1", None)


def test_sincronizar_returns_all_counters():
    """sincronizar must include guardados/duplicados/ignorados/errores/llm_calls."""
    import sincronizar
    fake_service = MagicMock()

    with patch.object(sincronizar, "obtener_emails_bancarios", return_value=[]), \
         patch.object(sincronizar, "obtener_email_hashes_existentes", return_value=set()), \
         patch.object(sincronizar, "obtener_fecha_ultimo_email", return_value="2025/01/01"), \
         patch.object(sincronizar, "obtener_senders_activos", return_value=[{"email": "x@y.com", "label": "X"}]):
        result = sincronizar.sincronizar("user-1", fake_service)
    assert "guardados" in result
    assert "duplicados" in result
    assert "ignorados" in result
    assert "errores" in result
    assert result["guardados"] == 0
    assert result["duplicados"] == 0
    assert result["ignorados"] == 0
    assert result["errores"] == 0


def test_sincronizar_since_converts_format():
    """since='2026-05-01' (ISO) → '2026/05/01' (Gmail format)."""
    import sincronizar
    fake_service = MagicMock()
    captured_fecha = []

    def fake_obtener(fecha_inicio, hashes, service, senders=None, fecha_fin=None):
        captured_fecha.append(fecha_inicio)
        return []

    with patch.object(sincronizar, "obtener_emails_bancarios", side_effect=fake_obtener), \
         patch.object(sincronizar, "obtener_email_hashes_existentes", return_value=set()), \
         patch.object(sincronizar, "obtener_fecha_ultimo_email", return_value="2025/01/01"), \
         patch.object(sincronizar, "obtener_senders_activos", return_value=[{"email": "x@y.com", "label": "X"}]):
        sincronizar.sincronizar("user-1", fake_service, since="2026-05-01")
    assert captured_fecha[0] == "2026/05/01"


def test_obtener_emails_requires_service():
    import leer_emails
    with pytest.raises(ValueError):
        leer_emails.obtener_emails_bancarios(fecha_inicio="2026/01/01", hashes_existentes=set(), gmail_service=None)


def test_sincronizar_router_regex_path_no_llamada_llm():
    """Email de sender conocido va al parser regex, NO al LLM."""
    import sincronizar
    fake_service = MagicMock()

    emails = [{
        'banco': 'BCR Tarjeta',
        'sender': 'bcrtarjestcta@bancobcr.com',
        'id': 'msg-1',
        'asunto': 'test',
        'datos_crudos': {'payload': {}},
    }]

    llm_called = []

    fake_parser = MagicMock(return_value={
        "banco": "BCR", "comercio": "X", "monto": "100", "moneda": "CRC",
        "fecha": "01/01/2026", "tipo": "COMPRA", "tarjeta": "****", "estado": "Aprobada"
    })

    with patch.object(sincronizar, "obtener_emails_bancarios", return_value=emails), \
         patch.object(sincronizar, "obtener_email_hashes_existentes", return_value=set()), \
         patch.object(sincronizar, "obtener_fecha_ultimo_email", return_value="2025/01/01"), \
         patch.object(sincronizar, "obtener_senders_activos", return_value=[{"email": "bcrtarjestcta@bancobcr.com", "label": "BCR Tarjeta"}]), \
         patch.object(sincronizar, "guardar_transaccion", return_value="guardado"), \
         patch.dict(sincronizar.SENDERS_CON_REGEX, {"bcrtarjestcta@bancobcr.com": ("BCR", fake_parser)}, clear=False), \
         patch.object(sincronizar, "extraer_con_llm", side_effect=lambda _: llm_called.append(True) or None):
        result = sincronizar.sincronizar("user-1", fake_service)

    assert fake_parser.called
    assert llm_called == []
    assert result["guardados"] == 1
    assert result["llm_calls"] == 0


def test_sincronizar_router_llm_path_for_unknown_sender():
    """Email de sender desconocido va al LLM."""
    import sincronizar
    fake_service = MagicMock()

    emails = [{
        'banco': 'Desconocido',
        'sender': 'notif@bancopopular.fi.cr',
        'id': 'msg-2',
        'asunto': 'test',
        'datos_crudos': {'payload': {}},
    }]

    with patch.object(sincronizar, "obtener_emails_bancarios", return_value=emails), \
         patch.object(sincronizar, "obtener_email_hashes_existentes", return_value=set()), \
         patch.object(sincronizar, "obtener_fecha_ultimo_email", return_value="2025/01/01"), \
         patch.object(sincronizar, "obtener_senders_activos", return_value=[{"email": "notif@bancopopular.fi.cr", "label": "Popular"}]), \
         patch.object(sincronizar, "guardar_transaccion", return_value="guardado"), \
         patch.object(sincronizar, "extraer_con_llm", return_value={
             "banco": "LLM", "comercio": "PAGO", "monto": "50000", "moneda": "CRC",
             "fecha": "10/05/2026", "tipo": "COMPRA", "tarjeta": "N/A", "estado": "Aprobada",
             "categoria_llm": "Servicios"
         }), \
         patch.object(sincronizar, "decodificar_contenido", return_value="email text"):
        result = sincronizar.sincronizar("user-1", fake_service)

    assert result["guardados"] == 1
    assert result["llm_calls"] == 1


def test_sincronizar_lazy_seed_when_user_has_no_senders():
    """Si user no tiene senders, se llama a seed_senders_defaults y re-lee."""
    import sincronizar
    fake_service = MagicMock()

    seed_called = []
    call_count = [0]
    def fake_obtener_activos(_):
        call_count[0] += 1
        if call_count[0] == 1:
            return []
        return [{"email": "bcrtarjestcta@bancobcr.com", "label": "BCR Tarjeta"}]

    with patch.object(sincronizar, "obtener_emails_bancarios", return_value=[]), \
         patch.object(sincronizar, "obtener_email_hashes_existentes", return_value=set()), \
         patch.object(sincronizar, "obtener_fecha_ultimo_email", return_value="2025/01/01"), \
         patch.object(sincronizar, "obtener_senders_activos", side_effect=fake_obtener_activos), \
         patch.object(sincronizar, "tiene_senders", return_value=False), \
         patch.object(sincronizar, "seed_senders_defaults", side_effect=lambda uid: seed_called.append(uid) or 6):
        sincronizar.sincronizar("user-1", fake_service)

    assert seed_called == ["user-1"]
    assert call_count[0] == 2


def test_sincronizar_no_resiembra_si_el_user_quito_todos_sus_senders():
    import sincronizar
    with patch.object(sincronizar, "obtener_emails_bancarios", return_value=[]), \
         patch.object(sincronizar, "obtener_email_hashes_existentes", return_value=set()), \
         patch.object(sincronizar, "obtener_fecha_ultimo_email", return_value="2025/01/01"), \
         patch.object(sincronizar, "obtener_senders_activos", return_value=[]), \
         patch.object(sincronizar, "tiene_senders", return_value=True), \
         patch.object(sincronizar, "seed_senders_defaults") as mock_seed:
        sincronizar.sincronizar("user-1", MagicMock())
    mock_seed.assert_not_called()


def test_sincronizar_respects_max_llm_calls():
    """Si llm_calls alcanza MAX, no se llama mas al LLM."""
    import sincronizar
    fake_service = MagicMock()

    emails = [
        {'banco': 'X', 'sender': 'unknown@x.cr', 'id': f'm{i}', 'asunto': '', 'datos_crudos': {'payload': {}}}
        for i in range(5)
    ]

    llm_call_count = [0]
    def fake_llm(_):
        llm_call_count[0] += 1
        return None

    with patch.object(sincronizar, "MAX_LLM_CALLS_PER_SYNC", 3), \
         patch.object(sincronizar, "obtener_emails_bancarios", return_value=emails), \
         patch.object(sincronizar, "obtener_email_hashes_existentes", return_value=set()), \
         patch.object(sincronizar, "obtener_fecha_ultimo_email", return_value="2025/01/01"), \
         patch.object(sincronizar, "obtener_senders_activos", return_value=[{"email": "unknown@x.cr", "label": "X"}]), \
         patch.object(sincronizar, "extraer_con_llm", side_effect=fake_llm), \
         patch.object(sincronizar, "decodificar_contenido", return_value="email"):
        result = sincronizar.sincronizar("user-1", fake_service)

    assert llm_call_count[0] == 3
    assert result["llm_calls"] == 3
    assert result["ignorados"] == 3
    assert result["pendientes"] == 2


def test_sincronizar_returns_llm_calls_in_result():
    import sincronizar
    fake_service = MagicMock()
    with patch.object(sincronizar, "obtener_emails_bancarios", return_value=[]), \
         patch.object(sincronizar, "obtener_email_hashes_existentes", return_value=set()), \
         patch.object(sincronizar, "obtener_fecha_ultimo_email", return_value="2025/01/01"), \
         patch.object(sincronizar, "obtener_senders_activos", return_value=[{"email": "x@y.com", "label": "X"}]):
        result = sincronizar.sincronizar("user-1", fake_service)
    assert "llm_calls" in result
    assert result["llm_calls"] == 0


def test_todos_los_senders_con_regex_estan_en_minusculas():
    """El sender se normaliza a minúsculas; una clave con mayúsculas nunca matchea y va al LLM."""
    import sincronizar
    assert all(k == k.lower() for k in sincronizar.SENDERS_CON_REGEX)


def test_fallo_de_la_ia_se_cuenta_aparte_y_no_como_ignorado():
    import sincronizar
    emails = [{"id": f"m{i}", "sender": "unknown@x.cr", "banco": "X", "datos_crudos": {}} for i in range(2)]
    with patch.object(sincronizar, "obtener_emails_bancarios", return_value=emails), \
         patch.object(sincronizar, "obtener_email_hashes_existentes", return_value=set()), \
         patch.object(sincronizar, "obtener_fecha_ultimo_email", return_value="2025/01/01"), \
         patch.object(sincronizar, "obtener_senders_activos", return_value=[{"email": "unknown@x.cr", "label": "X"}]), \
         patch.object(sincronizar, "extraer_con_llm", side_effect=[sincronizar.ErrorLLM("HTTP 404"), None]), \
         patch.object(sincronizar, "decodificar_contenido", return_value="email"):
        result = sincronizar.sincronizar("user-1", MagicMock())
    assert (result["fallos_ia"], result["ignorados"]) == (1, 1)
