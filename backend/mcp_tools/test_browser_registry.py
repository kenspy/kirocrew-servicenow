"""Unit tests for browser_registry.py (T1.2)."""
import json
import os
import threading
import time
import pytest
from pathlib import Path


@pytest.fixture(autouse=True)
def isolated_registry(tmp_path, monkeypatch):
    """Point registry at a temp dir so tests are isolated."""
    monkeypatch.setenv("KIROCREW_SCRATCH", str(tmp_path))
    monkeypatch.setenv("KIROCREW_APP_STORAGE", str(tmp_path))
    yield tmp_path


def _reg():
    """Import fresh each test to pick up monkeypatched env."""
    import importlib
    import backend.mcp_tools.browser_registry as m
    importlib.reload(m)
    return m


def test_read_empty_registry():
    m = _reg()
    assert m.read_registry() == {}


def test_upsert_creates_entry():
    m = _reg()
    m.upsert_session({"session_id": "abc", "status": "active", "current_url": "https://x.com"})
    data = m.read_registry()
    assert "abc" in data["sessions"]
    assert data["sessions"]["abc"]["status"] == "active"


def test_upsert_updates_entry():
    m = _reg()
    m.upsert_session({"session_id": "abc", "status": "active"})
    m.upsert_session({"session_id": "abc", "status": "idle", "current_url": "https://y.com"})
    s = m.read_registry()["sessions"]["abc"]
    assert s["status"] == "idle"
    assert s["current_url"] == "https://y.com"


def test_upsert_preserves_other_entries():
    m = _reg()
    m.upsert_session({"session_id": "aaa", "status": "active"})
    m.upsert_session({"session_id": "bbb", "status": "active"})
    m.upsert_session({"session_id": "aaa", "status": "idle"})
    sessions = m.read_registry()["sessions"]
    assert "bbb" in sessions
    assert sessions["bbb"]["status"] == "active"


def test_remove_deletes_key_leaves_others():
    m = _reg()
    m.upsert_session({"session_id": "aaa", "status": "active"})
    m.upsert_session({"session_id": "bbb", "status": "active"})
    m.remove_session("aaa")
    sessions = m.read_registry()["sessions"]
    assert "aaa" not in sessions
    assert "bbb" in sessions


def test_remove_nonexistent_is_noop():
    m = _reg()
    m.remove_session("nonexistent")  # should not raise


def test_set_stop_requested():
    m = _reg()
    m.upsert_session({"session_id": "abc", "status": "active", "stop_requested": False})
    m.set_stop_requested("abc")
    s = m.read_registry()["sessions"]["abc"]
    assert s["stop_requested"] is True


def test_list_sessions():
    m = _reg()
    m.upsert_session({"session_id": "aaa"})
    m.upsert_session({"session_id": "bbb"})
    ids = {s["session_id"] for s in m.list_sessions()}
    assert ids == {"aaa", "bbb"}


def test_get_session_found_and_not_found():
    m = _reg()
    m.upsert_session({"session_id": "abc", "status": "active"})
    assert m.get_session("abc")["status"] == "active"
    assert m.get_session("xyz") is None


def test_atomic_write_no_partial_read(tmp_path, monkeypatch):
    """Concurrent reads never see partial JSON during an atomic write."""
    monkeypatch.setenv("KIROCREW_SCRATCH", str(tmp_path))
    monkeypatch.setenv("KIROCREW_APP_STORAGE", str(tmp_path))
    m = _reg()
    m.upsert_session({"session_id": "abc", "status": "active"})

    errors = []

    def reader():
        for _ in range(200):
            try:
                m.read_registry()
            except Exception as e:
                errors.append(str(e))
            time.sleep(0.001)

    def writer():
        for i in range(100):
            m.update_session("abc", current_url=f"https://example.com/{i}")
            time.sleep(0.002)

    t1 = threading.Thread(target=reader)
    t2 = threading.Thread(target=writer)
    t1.start(); t2.start()
    t1.join(); t2.join()
    assert errors == [], f"Read errors during concurrent writes: {errors}"
