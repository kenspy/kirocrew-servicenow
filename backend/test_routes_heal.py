"""Tests for the mcpServers launch-path self-heal (issue #2 portability).

The manifest ships ``command: "python3"`` + a relative args path; the host
passes args verbatim (no ~/relative resolution), so ``_heal_mcp_server_path``
pins args[0] to this install's real absolute path at load time. These tests
run the heal against a throwaway fake install tree and assert it is correct
and idempotent — no network, no browser.
"""
import json
import os

import pytest

from backend import routes


def _make_fake_install(tmp_path, args0):
    (tmp_path / "backend" / "mcp_tools").mkdir(parents=True)
    (tmp_path / "backend" / "mcp_tools" / "server.py").write_text("")
    manifest = {
        "mcpServers": {"core": {"command": "python3", "args": [args0]}}
    }
    (tmp_path / "app.json").write_text(json.dumps(manifest, indent=2))
    return tmp_path / "app.json"


def _heal_against(monkeypatch, tmp_path):
    # routes.__file__ is <app_root>/backend/routes.py; point it at the fake tree.
    fake_routes_file = str(tmp_path / "backend" / "routes.py")
    monkeypatch.setattr(routes, "__file__", fake_routes_file)
    routes._heal_mcp_server_path()


def test_heal_rewrites_relative_to_absolute(tmp_path, monkeypatch):
    manifest_path = _make_fake_install(tmp_path, "backend/mcp_tools/server.py")
    _heal_against(monkeypatch, tmp_path)
    core = json.load(open(manifest_path))["mcpServers"]["core"]
    expected = str(tmp_path / "backend" / "mcp_tools" / "server.py")
    assert core["args"] == [expected]
    assert core["command"] == "python3"


def test_heal_rewrites_stale_absolute_path(tmp_path, monkeypatch):
    manifest_path = _make_fake_install(tmp_path, "/old/machine/path/server.py")
    _heal_against(monkeypatch, tmp_path)
    core = json.load(open(manifest_path))["mcpServers"]["core"]
    expected = str(tmp_path / "backend" / "mcp_tools" / "server.py")
    assert core["args"] == [expected]


def test_heal_is_idempotent(tmp_path, monkeypatch):
    expected = str(tmp_path / "backend" / "mcp_tools" / "server.py")
    manifest_path = _make_fake_install(tmp_path, expected)
    before = open(manifest_path).read()
    _heal_against(monkeypatch, tmp_path)
    after = open(manifest_path).read()
    assert json.loads(after)["mcpServers"]["core"]["args"] == [expected]
    # Already correct -> no spurious rewrite content change.
    assert json.loads(before) == json.loads(after)


def test_heal_never_raises_when_manifest_missing(tmp_path, monkeypatch):
    # No app.json / server.py present -> must swallow and not raise.
    (tmp_path / "backend").mkdir(parents=True)
    monkeypatch.setattr(routes, "__file__", str(tmp_path / "backend" / "routes.py"))
    routes._heal_mcp_server_path()  # should not raise
