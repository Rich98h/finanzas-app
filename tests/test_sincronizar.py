import os
import sys
from unittest.mock import MagicMock, patch
import pytest

os.environ.setdefault("SUPABASE_URL", "https://x.supabase.co")
os.environ.setdefault("SUPABASE_KEY", "dummy")

# Stubs heavy
sys.modules.setdefault("dotenv", MagicMock())
_mock_sb_client = MagicMock()
sys.modules.setdefault("supabase", MagicMock(create_client=MagicMock(return_value=_mock_sb_client)))
sys.modules.setdefault("categorizador", MagicMock(categorizar=MagicMock(return_value="Otros")))
sys.modules.setdefault("bs4", MagicMock(BeautifulSoup=MagicMock(return_value=MagicMock(get_text=MagicMock(return_value="")))))
sys.modules.setdefault("googleapiclient", MagicMock())
sys.modules.setdefault("googleapiclient.discovery", MagicMock())
sys.modules.setdefault("google", MagicMock())
sys.modules.setdefault("google.oauth2", MagicMock())
sys.modules.setdefault("google.oauth2.credentials", MagicMock())

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def test_sincronizar_requires_user_id():
    import sincronizar
    with pytest.raises((TypeError, ValueError)):
        sincronizar.sincronizar(None, MagicMock())


def test_sincronizar_requires_gmail_service():
    import sincronizar
    with pytest.raises((TypeError, ValueError)):
        sincronizar.sincronizar("user-1", None)


def test_sincronizar_returns_all_counters():
    """sincronizar must include guardados/duplicados/ignorados/errores."""
    import sincronizar
    fake_service = MagicMock()

    with patch("sincronizar.obtener_emails_bancarios", return_value=[]), \
         patch("sincronizar.obtener_email_hashes_existentes", return_value=set()), \
         patch("sincronizar.obtener_fecha_ultimo_email", return_value="2025/01/01"):
        result = sincronizar.sincronizar("user-1", fake_service)
    assert "guardados" in result
    assert "duplicados" in result
    assert "ignorados" in result
    assert "errores" in result
    assert result == {"guardados": 0, "duplicados": 0, "ignorados": 0, "errores": 0}


def test_sincronizar_since_converts_format():
    """since='2026-05-01' (ISO) → '2026/05/01' (Gmail format)."""
    import sincronizar
    fake_service = MagicMock()
    captured_fecha = []

    def fake_obtener(fecha_inicio, hashes, service):
        captured_fecha.append(fecha_inicio)
        return []

    with patch("sincronizar.obtener_emails_bancarios", side_effect=fake_obtener), \
         patch("sincronizar.obtener_email_hashes_existentes", return_value=set()), \
         patch("sincronizar.obtener_fecha_ultimo_email"):
        sincronizar.sincronizar("user-1", fake_service, since="2026-05-01")
    assert captured_fecha[0] == "2026/05/01"


def test_obtener_emails_requires_service():
    import leer_emails
    with pytest.raises(ValueError):
        leer_emails.obtener_emails_bancarios(fecha_inicio="2026/01/01", hashes_existentes=set(), gmail_service=None)
