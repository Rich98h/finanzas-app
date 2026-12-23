from unittest.mock import MagicMock
import pytest
from leer_emails import obtener_emails_bancarios


@pytest.mark.parametrize("fecha_fin,esperado", [
    ("2026/07/01", "(from:a@b.cr) after:2026/06/01 before:2026/07/01"),
    (None,         "(from:a@b.cr) after:2026/06/01"),
])
def test_query_de_gmail_respeta_el_rango(fecha_fin, esperado):
    service = MagicMock()
    listar = service.users.return_value.messages.return_value.list
    listar.return_value.execute.return_value = {}
    obtener_emails_bancarios("2026/06/01", set(), service, [{"email": "a@b.cr", "label": "A"}], fecha_fin)
    assert listar.call_args.kwargs["q"] == esperado
