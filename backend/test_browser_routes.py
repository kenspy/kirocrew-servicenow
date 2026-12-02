"""Tests for browser session route logic (T11.4).

These tests verify the registry helpers that back list_browser_sessions and
stop_browser_session routes, without starting a real HTTP server.
"""
import os
import pytest
import importlib


@pytest.fixture(autouse=True)
def isolated_scratch(tmp_path, monkeypatch):
    monkeypatch.setenv("KIROCREW_SCRATCH", str(tmp_path))
    monkeypatch.setenv("KIROCREW_APP_STORAGE", str(tmp_path))
    yield tmp_path


def _reg(tmp_path):
    os.environ["KIROCREW_SCRATCH"] = str(tmp_path)
    os.environ["KIROCREW_APP_STORAGE"] = str(tmp_path)
    import backend.mcp_tools.browser_registry as m
    importlib.reload(m)
    return m


def test_list_sessions_empty(tmp_path):
    reg = _reg(tmp_path)
    assert reg.list_sessions() == []


def test_list_sessions_returns_all(tmp_path):
    reg = _reg(tmp_path)
    reg.upsert_session({"session_id": "aaa", "status": "active",
                        "agent": "servicenow-tester", "current_url": ""})
    reg.upsert_session({"session_id": "bbb", "status": "active",
                        "agent": "servicenow-tester", "current_url": ""})
    ids = {s["session_id"] for s in reg.list_sessions()}
    assert ids == {"aaa", "bbb"}


def test_stop_sets_flag(tmp_path):
    reg = _reg(tmp_path)
    reg.upsert_session({"session_id": "abc", "status": "active",
                        "stop_requested": False})
    reg.set_stop_requested("abc")
    assert reg.get_session("abc")["stop_requested"] is True


def test_stop_unknown_session_no_error(tmp_path):
    reg = _reg(tmp_path)
    # Should not raise even when session doesn't exist
    reg.set_stop_requested("nonexistent")


def test_get_session_not_found_returns_none(tmp_path):
    reg = _reg(tmp_path)
    assert reg.get_session("missing") is None


def test_routes_compile():
    """Confirm routes.py compiles cleanly with the new browser routes."""
    import py_compile
    import os
    # test file is backend/test_browser_routes.py → routes.py is backend/routes.py
    routes_path = os.path.join(
        os.path.dirname(os.path.abspath(__file__)),
        "routes.py"
    )
    py_compile.compile(routes_path, doraise=True)
