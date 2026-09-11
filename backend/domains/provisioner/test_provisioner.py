import pytest
from backend.domains._fakes import FakeClient
from backend.domains.provisioner.service import ProvisionerService
from backend.shared.servicenow.errors import ProvisionerMissing

SCOPE = "0123456789abcdef0123456789abcdef"


def test_missing_provisioner_refuses():
    svc = ProvisionerService(FakeClient(), installed=False)
    with pytest.raises(ProvisionerMissing):
        svc.provision([{"table": "x_a_thing", "data": {}}], instance_name="dev")


def test_invalid_scope_sysid_rejected():
    svc = ProvisionerService(FakeClient(), installed=True)
    with pytest.raises(ValueError):
        svc.provision([{"table": "x_a_thing", "data": {}}], scope_sysid="x_acme_thing")


def test_provision_verifies_after_op():
    client = FakeClient()
    created = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    client.post_response = {"result": [
        {"table": "x_a_thing", "sys_id": created, "scope": SCOPE, "update_set": "u1"}
    ]}
    # verify-after-op re-queries the record and confirms scope
    client.get_responses[("x_a_thing", created)] = {
        "sys_id": created, "sys_scope": {"value": SCOPE}, "sys_updated_on": "2026-01-01"
    }
    svc = ProvisionerService(client, installed=True)
    out = svc.provision([{"table": "x_a_thing", "data": {"name": "x"}}],
                        scope_sysid=SCOPE, instance_name="dev")
    assert out[0]["verified"] is True
    # confirm a verify GET happened
    assert ("get", "x_a_thing", created) in client.calls


def test_provision_marks_unverified_on_scope_mismatch():
    client = FakeClient()
    created = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
    client.post_response = {"result": [
        {"table": "x_a_thing", "sys_id": created, "scope": SCOPE}
    ]}
    client.get_responses[("x_a_thing", created)] = {
        "sys_id": created, "sys_scope": {"value": "ffffffffffffffffffffffffffffffff"},
        "sys_updated_on": "2026-01-01",
    }
    svc = ProvisionerService(client, installed=True)
    out = svc.provision([{"table": "x_a_thing", "data": {}}], scope_sysid=SCOPE,
                        instance_name="dev")
    assert out[0]["verified"] is False


def test_provision_per_record_error_not_verified():
    client = FakeClient()
    client.post_response = {"result": [{"table": "x_a_thing", "error": "ACL denied"}]}
    svc = ProvisionerService(client, installed=True)
    out = svc.provision([{"table": "x_a_thing", "data": {}}], instance_name="dev")
    assert out[0]["verified"] is False
    assert out[0]["error"] == "ACL denied"
