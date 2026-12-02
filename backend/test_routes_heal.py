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


def _make_fake_agent(tmp_path, command, script):
    (tmp_path / "backend" / "mcp_tools").mkdir(parents=True, exist_ok=True)
    (tmp_path / "backend" / "mcp_tools" / "server.py").write_text("")
    (tmp_path / "agents").mkdir(exist_ok=True)
    spec = {"mcpServers": {"core": {"command": command, "args": [script]}}}
    path = tmp_path / "agents" / "a.json"
    path.write_text(json.dumps(spec))
    return path


def _heal_agents(monkeypatch, tmp_path):
    monkeypatch.setattr(routes, "__file__", str(tmp_path / "backend" / "routes.py"))
    routes._heal_agent_mcp_paths()


def test_agent_heal_rewrites_relative_and_bare_python(tmp_path, monkeypatch):
    import sys
    path = _make_fake_agent(tmp_path, "python3", "backend/mcp_tools/server.py")
    _heal_agents(monkeypatch, tmp_path)
    core = json.load(open(path))["mcpServers"]["core"]
    assert core["args"] == [str(tmp_path / "backend" / "mcp_tools" / "server.py")]
    assert core["command"] == sys.executable


def test_agent_heal_replaces_other_machine_paths(tmp_path, monkeypatch):
    import sys
    path = _make_fake_agent(tmp_path, "/Applications/Gone/python3.12", "/Users/x/server.py")
    _heal_agents(monkeypatch, tmp_path)
    core = json.load(open(path))["mcpServers"]["core"]
    assert core["args"] == [str(tmp_path / "backend" / "mcp_tools" / "server.py")]
    assert core["command"] == sys.executable


def test_agent_heal_is_idempotent(tmp_path, monkeypatch):
    path = _make_fake_agent(tmp_path, "python3", "backend/mcp_tools/server.py")
    _heal_agents(monkeypatch, tmp_path)
    first = open(path).read()
    _heal_agents(monkeypatch, tmp_path)
    assert open(path).read() == first


def test_steering_resource_relative_is_pinned_to_install(tmp_path):
    uri = routes._heal_steering_resource("file://.kiro/steering/**/*.md", str(tmp_path))
    assert uri == (tmp_path / "steering").as_uri() + "/**/*.md"


def test_steering_resource_other_install_is_repinned(tmp_path):
    uri = routes._heal_steering_resource(
        "file:///old/machine/apps/servicenow/steering/servicenow-review.md", str(tmp_path))
    assert uri == (tmp_path / "steering").as_uri() + "/servicenow-review.md"


def test_non_steering_resources_untouched(tmp_path):
    skill = "skill://skills/servicenow-development/SKILL.md"
    assert routes._heal_steering_resource(skill, str(tmp_path)) == skill
    assert routes._heal_steering_resource("file://README.md", str(tmp_path)) == "file://README.md"


def test_agent_heal_rewrites_steering_and_is_idempotent(tmp_path, monkeypatch):
    path = _make_fake_agent(tmp_path, "python3", "backend/mcp_tools/server.py")
    spec = json.load(open(path))
    spec["resources"] = ["file://.kiro/steering/**/*.md", "skill://skills/x/SKILL.md"]
    path.write_text(json.dumps(spec))
    _heal_agents(monkeypatch, tmp_path)
    res = json.load(open(path))["resources"]
    assert res[0] == (tmp_path / "steering").as_uri() + "/**/*.md"
    assert res[1] == "skill://skills/x/SKILL.md"
    first = open(path).read()
    _heal_agents(monkeypatch, tmp_path)
    assert open(path).read() == first


def test_version_tuple_orders_releases():
    assert routes._version_tuple("v0.2.10") > routes._version_tuple("0.2.9")
    assert routes._version_tuple("0.2.2") == routes._version_tuple("v0.2.2")
    assert routes._version_tuple("") < routes._version_tuple("0.0.1")


def test_update_check_reports_newer_release(monkeypatch):
    import asyncio
    monkeypatch.setattr(routes, "_installed_version", lambda: "0.2.2")
    monkeypatch.setattr(routes, "_fetch_latest_release", lambda: ("v0.2.3", "https://example.test/r"))
    monkeypatch.setitem(routes._update_cache, "at", 0.0)
    monkeypatch.setattr(routes, "_json", lambda data, status=200: data)
    body = asyncio.run(routes.update_check(None, None))
    assert body["update_available"] is True and body["latest"] == "0.2.3"


def test_update_check_failure_means_no_update(monkeypatch):
    import asyncio

    def boom():
        raise OSError("offline")
    monkeypatch.setattr(routes, "_installed_version", lambda: "0.2.2")
    monkeypatch.setattr(routes, "_fetch_latest_release", boom)
    monkeypatch.setitem(routes._update_cache, "at", 0.0)
    monkeypatch.setattr(routes, "_json", lambda data, status=200: data)
    body = asyncio.run(routes.update_check(None, None))
    assert body["update_available"] is False
