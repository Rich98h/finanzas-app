"""
Aislamiento de mocks compartido para toda la suite.

Regla: los stubs de paquetes de terceros se instalan UNA vez aquí
(conftest se importa antes que cualquier test).
Los mocks de cliente por-test se inyectan con fixtures + monkeypatch.
"""
import os
import sys
from unittest.mock import MagicMock
import pytest

# ─── Env vars deterministas ANTES de importar la app ─────────────────────────
os.environ.setdefault("SUPABASE_URL",                 "https://test.supabase.co")
os.environ.setdefault("SUPABASE_KEY",                 "test-service-role-key")
os.environ.setdefault("SUPABASE_JWT_SECRET",          "test-secret-key-at-least-32-chars-long!!")
os.environ.setdefault("GMAIL_TOKEN_ENCRYPTION_KEY",   "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
os.environ.setdefault("GMAIL_OAUTH_STATE_SECRET",     "x" * 40)
os.environ.setdefault("GMAIL_CREDENTIALS_JSON",       '{"web":{"client_id":"cid","client_secret":"cs"}}')
os.environ.setdefault("BACKEND_BASE_URL",             "https://backend.test")
os.environ.setdefault("FRONTEND_URL",                 "https://frontend.test")
os.environ.setdefault("OPENROUTER_API_KEY",           "test-openrouter")

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))


def _real_or_stub(name: str) -> object:
    try:
        return __import__(name)
    except ImportError:
        return MagicMock(name=name)


def _install_thirdparty_stubs():
    """Install third-party stubs once, authoritatively (not setdefault)."""
    supabase_stub = MagicMock(name="supabase_module")
    supabase_stub.create_client.side_effect = lambda *a, **kw: MagicMock(name="supabase_client")

    for name, stub in {
        "supabase": supabase_stub,
        "dotenv":   MagicMock(name="dotenv"),
        "bs4":      _real_or_stub("bs4"),
    }.items():
        sys.modules[name] = stub


_install_thirdparty_stubs()


@pytest.fixture
def supabase_mock(monkeypatch):
    """
    Injects a fresh Supabase client mock into every backend module that holds
    a module-level reference. monkeypatch restores originals automatically.
    """
    import importlib
    client = MagicMock(name="supabase_client")
    for mod_name, attr in [
        ("base_datos",         "supabase"),
        ("bank_senders",       "_supabase"),
        ("gmail_token_store",  "_supabase"),
        ("tipos_cambio_store", "_supabase"),
        ("main",               "_supabase"),
    ]:
        try:
            mod = importlib.import_module(mod_name)
        except Exception:
            continue
        if hasattr(mod, attr):
            monkeypatch.setattr(mod, attr, client, raising=False)
    return client
