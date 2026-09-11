"""Tests for the review domain: sn_update_set(get) + sn_app(get)."""
from __future__ import annotations

from backend.domains._fakes import FakeClient
from backend.domains.review.service import ReviewService
from backend.shared.config import Config, Instance
from backend.shared.servicenow.errors import PermissionDenied


def _config(read=True):
    c = Config()
    inst = Instance(id="i1", name="PDI", url="https://x.service-now.com/")
    inst.permissions.read = read
    inst.permissions.create = False
    inst.permissions.update = False
    inst.permissions.delete = False
    c.instances = [inst]
    c.active_instance_id = "i1"
    return c


def _svc(client, read=True):
    return ReviewService(_config(read=read), client)


# --- read gate --------------------------------------------------------------
def test_read_gate_blocks_when_read_off():
    svc = _svc(FakeClient(), read=False)
    for call in (lambda: svc.get_update_set("abc"), lambda: svc.get_app("x_acme")):
        try:
            call()
            assert False, "expected PermissionDenied"
        except PermissionDenied as e:
            assert e.gate == "read"


# --- sn_update_set(get) -----------------------------------------------------
def test_update_set_get_local_by_name():
    fc = FakeClient()
    fc.list_responses["sys_update_set"] = [
        {"sys_id": "u1", "name": "SnapComms", "state": "complete"}]
    fc.list_responses["sys_update_xml"] = [
        {"sys_id": "x1", "name": "BR: notify", "type": "sys_script",
         "target_name": "notify", "payload": "<record>ok</record>"}]
    out = _svc(fc).get_update_set("SnapComms")
    assert out["update_set"]["name"] == "SnapComms"
    assert out["update_set"]["kind"] == "sys_update_set"
    assert out["updates"][0]["name"] == "BR: notify"
    assert out["page"]["returned"] == 1


def test_update_set_get_remote_by_sys_id():
    fc = FakeClient()
    sid = "a" * 32
    fc.get_responses[("sys_remote_update_set", sid)] = {
        "sys_id": sid, "name": "Vendor App", "state": "loaded"}
    fc.list_responses["sys_update_xml"] = []
    out = _svc(fc).get_update_set(sid)
    assert out["update_set"]["kind"] == "sys_remote_update_set"
    assert out["updates"] == []


def test_update_set_not_found():
    out = _svc(FakeClient()).get_update_set("does-not-exist")
    assert out == {"not_found": "does-not-exist"}


def test_update_set_ambiguous_name():
    fc = FakeClient()
    fc.list_responses["sys_update_set"] = [{"sys_id": "u1", "name": "Dup"}]
    fc.list_responses["sys_remote_update_set"] = [{"sys_id": "u2", "name": "Dup"}]
    out = _svc(fc).get_update_set("Dup")
    assert "ambiguous" in out
    assert {c["sys_id"] for c in out["ambiguous"]} == {"u1", "u2"}


def test_update_set_payload_redacted_and_never_in_preview():
    # A distinctive secret value — assert it's gone from the redacted payload,
    # NOT a substring match against a timestamp.
    secret = "ZZZTOPSECRET9times"
    fc = FakeClient()
    fc.list_responses["sys_update_set"] = [{"sys_id": "u1", "name": "S"}]
    fc.list_responses["sys_update_xml"] = [
        {"sys_id": "x1", "name": "cred", "type": "sys_connection",
         "payload": {"client_secret": secret, "note": "safe"}}]
    out = _svc(fc).get_update_set("S")
    payload = out["updates"][0]["payload"]
    assert payload["client_secret"] == "***redacted***"
    assert payload["note"] == "safe"
    # secret value absent anywhere in the serialized payload
    import json
    assert secret not in json.dumps(payload)


def test_update_set_paging_more_flag():
    fc = FakeClient()
    fc.list_responses["sys_update_set"] = [{"sys_id": "u1", "name": "S"}]
    fc.list_responses["sys_update_xml"] = [
        {"sys_id": f"x{i}", "name": f"u{i}", "type": "t", "payload": "p"}
        for i in range(5)]
    out = _svc(fc).get_update_set("S", offset=0, limit=2)
    assert out["page"]["returned"] == 2
    assert out["page"]["more"] is True
    out2 = _svc(fc).get_update_set("S", offset=4, limit=2)
    assert out2["page"]["returned"] == 1
    assert out2["page"]["more"] is False


# --- sn_app(get) ------------------------------------------------------------
def test_app_get_by_scope_grouped_inventory():
    fc = FakeClient()
    fc.list_responses["sys_app"] = [
        {"sys_id": "app1", "name": "SnapComms", "scope": "x_acme_snapcomms",
         "version": "1.0.0", "vendor": "ACME"}]
    fc.list_responses["sys_metadata"] = [
        {"sys_id": "m1", "sys_class_name": "sys_script", "sys_name": "BR1"},
        {"sys_id": "m2", "sys_class_name": "sys_script", "sys_name": "BR2"},
        {"sys_id": "m3", "sys_class_name": "sys_security_acl", "sys_name": "ACL1"}]
    out = _svc(fc).get_app("x_acme_snapcomms")
    assert out["app"]["scope"] == "x_acme_snapcomms"
    assert out["inventory"]["sys_script"]["count"] == 2
    assert out["inventory"]["sys_security_acl"]["count"] == 1
    # inventory carries metadata, not bodies
    assert set(out["inventory"]["sys_script"]["rows"][0].keys()) == {
        "name", "sys_id", "updated_on", "updated_by"}


def test_app_get_by_sys_id():
    fc = FakeClient()
    sid = "b" * 32
    fc.get_responses[("sys_app", sid)] = {
        "sys_id": sid, "name": "App", "scope": "x_acme_app"}
    fc.list_responses["sys_metadata"] = []
    out = _svc(fc).get_app(sid)
    assert out["app"]["sys_id"] == sid
    assert out["inventory"] == {}


def test_app_not_found():
    out = _svc(FakeClient()).get_app("x_nope")
    assert out == {"not_found": "x_nope"}
