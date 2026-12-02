import json
import pytest

from backend.container import Container, set_container
from backend.shared.config import Config, Instance, Permissions
from backend.domains._fakes import FakeClient
from backend.mcp_tools import server, registry
from backend.mcp_tools.registry import TOOLS


class SeededContainer(Container):
    """Container with a FakeClient injected, bypassing real auth/HTTP.

    Audit log is kept in-memory only (no path) so test runs never pollute the
    real app-data audit.jsonl.
    """

    def __init__(self, fake: FakeClient, config: Config):
        super().__init__(config)
        # Override the audit service with a pure-memory version so tests don't
        # write to the real audit log on disk.
        from backend.domains.audit.service import AuditService
        self.audit = AuditService()  # no path = in-memory only
        self._fake = fake

    def _client(self):
        return self._fake

    def _provisioner_installed(self):
        return True


@pytest.fixture
def seeded():
    cfg = Config()
    cfg.add_instance(Instance(name="dev", url="https://dev", permissions=Permissions(create=True)), make_active=True)
    fake = FakeClient()
    c = SeededContainer(fake, cfg)
    set_container(c)
    yield c, fake
    set_container(None)  # reset


def _call(method, params=None, id_=1):
    return server.handle({"jsonrpc": "2.0", "id": id_, "method": method,
                          "params": params or {}})


def test_initialize():
    r = _call("initialize")
    assert r["result"]["serverInfo"]["name"] == "core"


def test_tools_list_shows_all_tools(seeded):
    r = _call("tools/list")
    names = {t["name"] for t in r["result"]["tools"]}
    assert names == set(TOOLS.keys())
    assert "sn_record" in names and "sn_whoami" in names and "sn_audit_log" in names


def test_whoami_roundtrip(seeded):
    r = _call("tools/call", {"name": "sn_whoami", "arguments": {}})
    assert r["result"]["isError"] is False
    payload = json.loads(r["result"]["content"][0]["text"])
    assert payload["instance"] == "dev"
    assert payload["permissions"]["create"] is True
    assert payload["provisioner_installed"] is True


def test_sn_record_get_roundtrip(seeded):
    _, fake = seeded
    fake.get_responses[("incident", "0" * 32)] = {"sys_id": "0" * 32, "number": "INC1"}
    r = _call("tools/call", {"name": "sn_record",
                             "arguments": {"op": "get", "table": "incident", "sys_id": "0" * 32}})
    payload = json.loads(r["result"]["content"][0]["text"])
    assert payload["number"] == "INC1"


def test_unknown_tool_errors(seeded):
    r = _call("tools/call", {"name": "sn_nope", "arguments": {}})
    assert "error" in r
    assert r["error"]["code"] == -32601


def test_tool_error_is_structured_not_crash(seeded):
    # delete is not granted on the seeded instance (only create is) →
    # PermissionDenied → isError result
    r = _call("tools/call", {"name": "sn_record",
                             "arguments": {"op": "delete", "table": "problem", "sys_id": "0" * 32}})
    assert r["result"]["isError"] is True
    assert "PermissionDenied" in r["result"]["content"][0]["text"]


def test_initialized_notification_returns_none():
    assert server.handle({"jsonrpc": "2.0", "method": "notifications/initialized"}) is None
