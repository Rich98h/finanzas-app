"""
Shared test configuration.

Problem: when pytest collects test_sincronizar.py before test_base_datos.py,
the supabase mock registered at module-level in test_sincronizar.py gets into
sys.modules first. test_base_datos.py's setdefault() then does nothing, so
_mock_client there is orphaned from the bd.supabase object.

Fix: for each test in test_base_datos, patch bd.supabase to point at
test_base_datos._mock_client via an autouse fixture.
"""
import sys
import pytest


@pytest.fixture(autouse=True)
def _sync_base_datos_supabase_mock(request):
    """
    Before each test in test_base_datos.py, point base_datos.supabase at
    test_base_datos._mock_client, so that calls to bd.supabase in tests
    match the mock that the test module controls.
    """
    if request.fspath.basename != "test_base_datos.py":
        yield
        return

    # Import both the test module (to get _mock_client) and base_datos
    test_bd_module = sys.modules.get("tests.test_base_datos") or sys.modules.get("test_base_datos")
    if test_bd_module is None:
        yield
        return

    import base_datos as bd
    mock_client = getattr(test_bd_module, "_mock_client", None)
    if mock_client is None:
        yield
        return

    original = bd.supabase
    bd.supabase = mock_client
    try:
        yield
    finally:
        bd.supabase = original
