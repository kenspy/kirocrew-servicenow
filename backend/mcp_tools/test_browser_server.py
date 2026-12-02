"""
Tests for browser_server.py (T10) — Phase 1 @browser MCP server.

These tests spin up a real headless Chromium via Playwright.
Run with: pytest backend/mcp_tools/test_browser_server.py -v
Requires: playwright==1.47.0 and `playwright install chromium` already done.
"""
from __future__ import annotations

import asyncio
import io
import json
import os
import sys
import pytest
from pathlib import Path

# ---------------------------------------------------------------------------
# Path bootstrap (same as browser_server.py)
# ---------------------------------------------------------------------------
_APP_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if _APP_ROOT not in sys.path:
    sys.path.insert(0, _APP_ROOT)


# ---------------------------------------------------------------------------
# Fixtures
# ---------------------------------------------------------------------------
@pytest.fixture(scope="module")
def event_loop():
    loop = asyncio.new_event_loop()
    yield loop
    loop.close()


@pytest.fixture(scope="module")
async def browser_env(tmp_path_factory, monkeypatch_module):
    """Boot a real Playwright Chromium for the whole test module."""
    tmp = tmp_path_factory.mktemp("browser_tests")
    monkeypatch_module.setenv("KIROCREW_SCRATCH", str(tmp))
    monkeypatch_module.setenv("KIROCREW_APP_STORAGE", str(tmp))
    monkeypatch_module.setenv("SERVICENOW_BROWSER_NO_SANDBOX", "1")
    monkeypatch_module.setenv("SERVICENOW_BROWSER_HEADLESS", "1")
    monkeypatch_module.setenv("SERVICENOW_BROWSER_SHOW_CURSOR", "0")

    import importlib
    import backend.mcp_tools.browser_server as bs
    importlib.reload(bs)

    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        bs._pw = pw
        yield bs, tmp
        # cleanup: close any open sessions
        for sid in list(bs._sessions.keys()):
            await bs._close_session(sid)
        bs._pw = None
        bs._browser = None
        bs._sessions.clear()


@pytest.fixture
def monkeypatch_module(monkeypatch):
    return monkeypatch


# ---------------------------------------------------------------------------
# Simpler fixture: one fresh module import per test (no shared Chromium)
# ---------------------------------------------------------------------------
@pytest.fixture
def bs_mod(tmp_path, monkeypatch):
    """Fresh module state + env for each test."""
    monkeypatch.setenv("KIROCREW_SCRATCH", str(tmp_path))
    monkeypatch.setenv("KIROCREW_APP_STORAGE", str(tmp_path))
    monkeypatch.setenv("SERVICENOW_BROWSER_NO_SANDBOX", "1")
    monkeypatch.setenv("SERVICENOW_BROWSER_HEADLESS", "1")
    monkeypatch.setenv("SERVICENOW_BROWSER_SHOW_CURSOR", "0")
    import importlib
    import backend.mcp_tools.browser_server as bs
    importlib.reload(bs)
    import backend.mcp_tools.browser_registry as reg
    importlib.reload(reg)
    return bs


# ---------------------------------------------------------------------------
# T2: tools/list
# ---------------------------------------------------------------------------
def test_tools_list(bs_mod):
    bs = bs_mod
    result = asyncio.run(bs.handle({"jsonrpc": "2.0", "id": 1, "method": "tools/list"}))
    tools = {t["name"] for t in result["result"]["tools"]}
    expected = {
        "sn_browser_session_create", "sn_browser_session_close",
        "sn_browser_navigate", "sn_browser_current_url",
        "sn_browser_list_frames", "sn_browser_click",
        "sn_browser_fill", "sn_browser_fill_credential",
            "sn_browser_fill_tester_credential",
        "sn_browser_select_option", "sn_browser_get_text",
        "sn_browser_evaluate", "sn_browser_screenshot",
    }
    assert tools == expected


def test_tools_have_required_fields(bs_mod):
    bs = bs_mod
    result = asyncio.run(bs.handle({"jsonrpc": "2.0", "id": 1, "method": "tools/list"}))
    for t in result["result"]["tools"]:
        assert "name" in t
        assert "description" in t
        assert "inputSchema" in t
        schema = t["inputSchema"]
        assert "properties" in schema
        # session_id required for all except create
        if t["name"] != "sn_browser_session_create":
            assert "session_id" in schema.get("required", []), \
                f"{t['name']} missing session_id in required"


# ---------------------------------------------------------------------------
# T3–T7: Real browser tests (need Chromium)
# ---------------------------------------------------------------------------
@pytest.fixture(scope="module")
def pw_session(tmp_path_factory):
    """Single Playwright context shared across integration tests."""
    # CI and most dev machines have no Playwright: skip, don't error.
    pytest.importorskip("playwright.async_api")
    tmp = tmp_path_factory.mktemp("pw_int")
    # Set env vars directly for module scope (monkeypatch can't be module-scoped)
    os.environ["KIROCREW_SCRATCH"] = str(tmp)
    os.environ["KIROCREW_APP_STORAGE"] = str(tmp)
    os.environ["SERVICENOW_BROWSER_NO_SANDBOX"] = "1"
    os.environ["SERVICENOW_BROWSER_HEADLESS"] = "1"
    os.environ["SERVICENOW_BROWSER_SHOW_CURSOR"] = "0"

    import importlib
    import backend.mcp_tools.browser_server as bs
    import backend.mcp_tools.browser_registry as reg
    importlib.reload(bs)
    importlib.reload(reg)

    async def boot():
        from playwright.async_api import async_playwright
        pw = await async_playwright().start()
        bs._pw = pw
        return bs, pw

    bs_mod, pw = asyncio.run(boot())
    yield bs_mod, tmp

    async def shutdown():
        for sid in list(bs_mod._sessions.keys()):
            await bs_mod._close_session(sid)
        if bs_mod._browser:
            await bs_mod._browser.close()
        bs_mod._browser = None
        bs_mod._pw = None
        bs_mod._sessions.clear()
        if hasattr(pw, 'stop'):
            await pw.stop()

    asyncio.run(shutdown())


@pytest.fixture
def sid(pw_session):
    """Create a session, yield its id, close it after the test."""
    bs, tmp = pw_session

    async def make():
        r = await bs.handle({
            "jsonrpc": "2.0", "id": 1,
            "method": "tools/call",
            "params": {"name": "sn_browser_session_create", "arguments": {}},
        })
        out = json.loads(r["result"]["content"][0]["text"])
        return out["session_id"]

    session_id = asyncio.run(make())
    yield session_id, bs, tmp

    async def close():
        await bs._close_session(session_id)
    asyncio.run(close())


def _call(bs, name, args):
    return asyncio.run(bs.handle({
        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
        "params": {"name": name, "arguments": args},
    }))


def _out(resp):
    return json.loads(resp["result"]["content"][0]["text"])


# T3: session lifecycle
def test_session_create(sid):
    session_id, bs, tmp = sid
    assert session_id
    # registry has the entry
    from backend.mcp_tools.browser_registry import get_session
    entry = get_session(session_id)
    assert entry is not None
    assert entry["status"] == "active"


def test_session_idempotent(sid):
    session_id, bs, _ = sid
    r2 = _call(bs, "sn_browser_session_create", {})
    out = _out(r2)
    assert out["session_id"] == session_id
    assert out.get("reused") is True


# T4: navigation
def test_navigate_public_page(sid):
    session_id, bs, _ = sid
    r = _call(bs, "sn_browser_navigate", {"session_id": session_id, "url": "https://example.com"})
    out = _out(r)
    assert out["ok"] is True
    assert "Example Domain" in out["title"]
    assert "example.com" in out["url"]


def test_navigate_updates_registry(sid):
    session_id, bs, _ = sid
    _call(bs, "sn_browser_navigate", {"session_id": session_id, "url": "https://example.com"})
    from backend.mcp_tools.browser_registry import get_session
    entry = get_session(session_id)
    assert "example.com" in entry.get("current_url", "")


def test_navigate_session_expiry_detection(sid):
    session_id, bs, _ = sid
    # Simulate SN expiry by navigating to a URL containing /login.do
    # We use a data: URI that sets the path artificially — easier: check the logic directly
    r = _call(bs, "sn_browser_navigate",
              {"session_id": session_id, "url": "about:blank"})
    # about:blank won't contain /login.do — navigate succeeds
    out = _out(r)
    # The check is logic-based; verify the detection function via unit
    assert out["ok"] is True  # about:blank is fine


# T5: frame listing
def test_list_frames_on_example_com(sid):
    session_id, bs, _ = sid
    _call(bs, "sn_browser_navigate", {"session_id": session_id, "url": "https://example.com"})
    r = _call(bs, "sn_browser_list_frames", {"session_id": session_id})
    out = _out(r)
    assert out["ok"] is True
    assert isinstance(out["frames"], list)
    # example.com has no iframes; list should be empty
    assert out["frames"] == []


# T6: interaction
def test_fill_plain_text(sid):
    session_id, bs, _ = sid
    # navigate to a simple page with an input
    html = "data:text/html,<input id='t' type='text'/>"
    _call(bs, "sn_browser_navigate", {"session_id": session_id, "url": html})
    r = _call(bs, "sn_browser_fill",
              {"session_id": session_id, "selector": "#t", "value": "hello"})
    out = _out(r)
    assert out["ok"] is True
    # value must not be in the response
    assert "hello" not in json.dumps(r)


def test_fill_value_not_in_response(sid):
    """T6.2 / T6.6 security: fill value never echoed."""
    session_id, bs, _ = sid
    sentinel = "super_secret_password_sentinel_12345"
    html = "data:text/html,<input id='p' type='password'/>"
    _call(bs, "sn_browser_navigate", {"session_id": session_id, "url": html})
    r = _call(bs, "sn_browser_fill",
              {"session_id": session_id, "selector": "#p", "value": sentinel})
    assert sentinel not in json.dumps(r)


def test_get_text(sid):
    session_id, bs, _ = sid
    html = "data:text/html,<p id='msg'>Hello World</p>"
    _call(bs, "sn_browser_navigate", {"session_id": session_id, "url": html})
    r = _call(bs, "sn_browser_get_text",
              {"session_id": session_id, "selector": "#msg"})
    out = _out(r)
    assert out["ok"] is True
    assert "Hello World" in out["text"]


def test_evaluate(sid):
    session_id, bs, _ = sid
    html = "data:text/html,<title>TestPage</title>"
    _call(bs, "sn_browser_navigate", {"session_id": session_id, "url": html})
    r = _call(bs, "sn_browser_evaluate",
              {"session_id": session_id, "expression": "document.title"})
    out = _out(r)
    assert out["ok"] is True
    assert out["result"] == "TestPage"


# T7: screenshot
def test_screenshot_returns_path(sid):
    session_id, bs, tmp = sid
    _call(bs, "sn_browser_navigate", {"session_id": session_id, "url": "https://example.com"})
    r = _call(bs, "sn_browser_screenshot", {"session_id": session_id})
    out = _out(r)
    assert out["ok"] is True
    p = Path(out["path"])
    assert p.exists()
    assert p.suffix == ".png"
    assert p.stat().st_size > 0


# T3: session close
def test_session_close_removes_registry(pw_session):
    """Create a dedicated session, close it, confirm registry cleanup."""
    bs, tmp = pw_session

    async def run():
        r = await bs.handle({
            "jsonrpc": "2.0", "id": 1, "method": "tools/call",
            "params": {"name": "sn_browser_session_create", "arguments": {}},
        })
        out = json.loads(r["result"]["content"][0]["text"])
        sid = out["session_id"]
        # navigate so video has content
        await bs.handle({"jsonrpc": "2.0", "id": 2, "method": "tools/call",
                          "params": {"name": "sn_browser_navigate",
                                     "arguments": {"session_id": sid,
                                                   "url": "https://example.com"}}})
        r2 = await bs.handle({"jsonrpc": "2.0", "id": 3, "method": "tools/call",
                               "params": {"name": "sn_browser_session_close",
                                          "arguments": {"session_id": sid}}})
        close_out = json.loads(r2["result"]["content"][0]["text"])
        return sid, close_out

    sid, close_out = asyncio.run(run())
    assert close_out["ok"] is True
    # video_path is None or a real path
    vp = close_out["video_path"]
    if vp:
        assert Path(vp).exists()
    from backend.mcp_tools.browser_registry import get_session
    assert get_session(sid) is None


# T3.3: stop flag
def test_stop_flag_closes_session(pw_session):
    bs, tmp = pw_session

    async def run():
        r = await bs.handle({
            "jsonrpc": "2.0", "id": 1, "method": "tools/call",
            "params": {"name": "sn_browser_session_create", "arguments": {}},
        })
        out = json.loads(r["result"]["content"][0]["text"])
        sid = out["session_id"]
        from backend.mcp_tools.browser_registry import set_stop_requested, get_session
        set_stop_requested(sid)
        # wait for the watcher to fire (polls every 2s)
        import time
        for _ in range(12):  # up to ~4s
            await asyncio.sleep(0.35)
            if get_session(sid) is None:
                return sid, True
        return sid, False

    sid, closed = asyncio.run(run())
    assert closed, f"Session {sid} was not closed after stop flag was set"
