import pytest
from backend.domains._fakes import FakeClient
from backend.domains.audit.service import AuditService
from backend.domains.provisioner.service import ProvisionerService
from backend.domains.records.service import RecordsService
from backend.shared.config import Config, Instance, Permissions
from backend.shared.servicenow.errors import PermissionDenied, ProvisionerMissing


def build(perms: Permissions, *, provisioner_installed=True):
    config = Config()
    config.add_instance(Instance(name="dev", url="u", permissions=perms), make_active=True)
    client = FakeClient()
    prov = ProvisionerService(client, installed=provisioner_installed)
    audit = AuditService()
    svc = RecordsService(config, client, prov, audit)
    return svc, client, audit


def test_read_gate_blocks():
    svc, _, _ = build(Permissions(read=False))
    with pytest.raises(PermissionDenied) as e:
        svc.list("incident")
    assert e.value.gate == "read"


def test_global_create_uses_table_api():
    svc, client, audit = build(Permissions(create=True))
    svc.create("incident", {"short_description": "x"})
    assert any(c[0] == "insert" and c[1] == "incident" for c in client.calls)
    assert audit.query(op="create")[0]["table"] == "incident"


def test_scoped_create_routes_through_provisioner():
    svc, client, audit = build(Permissions(create=True))
    created = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    client.post_response = {"result": [{"table": "x_a_thing", "sys_id": created}]}
    client.get_responses[("x_a_thing", created)] = {"sys_id": created, "sys_updated_on": "t"}
    svc.create("x_a_thing", {"name": "y"})
    # a POST to the provisioner happened, NOT a Table API insert
    assert any(c[0] == "post" for c in client.calls)
    assert not any(c[0] == "insert" for c in client.calls)


def test_scoped_create_refused_when_provisioner_missing():
    svc, _, _ = build(Permissions(create=True), provisioner_installed=False)
    with pytest.raises(ProvisionerMissing):
        svc.create("x_a_thing", {"name": "y"})


def test_create_gated_by_instance_permission():
    svc, _, _ = build(Permissions(create=False))
    with pytest.raises(PermissionDenied) as e:
        svc.create("incident", {})
    assert e.value.gate == "instance"


def test_update_and_worknote_need_update_permission():
    svc, client, _ = build(Permissions(update=False))
    with pytest.raises(PermissionDenied):
        svc.update("incident", "0" * 32, {"state": "2"})
    with pytest.raises(PermissionDenied):
        svc.add_worknote("incident", "0" * 32, "a note")


def test_worknote_appends_to_journal_field():
    svc, client, _ = build(Permissions(update=True))
    svc.add_worknote("incident", "0" * 32, "hello")
    upd = [c for c in client.calls if c[0] == "update"][0]
    assert upd[3] == {"work_notes": "hello"}


def test_bulk_create_splits_scoped_and_global():
    svc, client, _ = build(Permissions(create=True))
    client.post_response = {"result": [{"table": "x_a_thing", "sys_id": "s"}]}
    client.get_responses[("x_a_thing", "s")] = {"sys_id": "s", "sys_updated_on": "t"}
    out = svc.bulk("create", [
        {"table": "x_a_thing", "data": {"n": 1}},
        {"table": "incident", "data": {"n": 2}},
    ])
    assert any(c[0] == "post" for c in client.calls)     # scoped via provisioner
    assert any(c[0] == "insert" for c in client.calls)   # global via Table API
    assert len(out) == 2


def test_bulk_gates_every_item_first():
    # create op off on the instance → the whole create batch is blocked at the instance gate
    svc, _, _ = build(Permissions(create=False))
    with pytest.raises(PermissionDenied) as e:
        svc.bulk("create", [
            {"table": "incident", "data": {}},
            {"table": "problem", "data": {}},
        ])
    assert e.value.gate == "instance"
