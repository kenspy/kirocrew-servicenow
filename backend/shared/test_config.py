import pytest
from backend.shared.config import Config, Instance, Permissions


def test_new_instance_permission_defaults():
    p = Permissions()
    assert p.read is True
    assert p.create is False and p.update is False and p.delete is False


def test_permissions_allows_and_unknown_op():
    p = Permissions(update=True)
    assert p.allows("update") is True
    assert p.allows("create") is False
    with pytest.raises(ValueError):
        p.allows("frobnicate")


def test_instance_gets_generated_id():
    a = Instance(name="dev", url="u")
    b = Instance(name="dev", url="u")  # same label, different id
    assert a.id and b.id and a.id != b.id


def test_add_instance_does_not_auto_activate():
    c = Config()
    inst = Instance(name="dev", url="https://dev.service-now.com")
    c.add_instance(inst)  # no make_active
    assert c.active_instance_id is None  # activation is deliberate, not automatic
    c.set_active(inst.id)
    assert c.active_instance_id == inst.id


def test_add_instance_make_active_explicit():
    c = Config()
    inst = Instance(name="dev", url="u")
    c.add_instance(inst, make_active=True)
    assert c.active_instance_id == inst.id


def test_deactivate_clears_active():
    c = Config()
    inst = Instance(name="dev", url="u")
    c.add_instance(inst, make_active=True)
    c.deactivate()
    assert c.active_instance_id is None
    with pytest.raises(KeyError):
        c.get_active()


def test_set_active_validates_existence():
    c = Config()
    dev = Instance(name="dev", url="u")
    prod = Instance(name="prod", url="u2")
    c.add_instance(dev)
    c.add_instance(prod)
    c.set_active(prod.id)
    assert c.active_instance_id == prod.id
    with pytest.raises(KeyError):
        c.set_active("no-such-id")


def test_remove_active_clears_it():
    c = Config()
    dev = Instance(name="dev", url="u")
    prod = Instance(name="prod", url="u2")
    c.add_instance(dev, make_active=True)
    c.add_instance(prod)
    c.remove_instance(dev.id)
    assert c.active_instance_id is None  # cleared, not auto-promoted
    assert len(c.instances) == 1


def test_rename_changes_label_not_id_or_secrets_key():
    c = Config()
    dev = Instance(name="dev", url="u")
    c.add_instance(dev, make_active=True)
    original_id = dev.id
    c.rename_instance(dev.id, "development")
    assert c.get_instance(original_id).name == "development"
    assert dev.id == original_id  # id (the secrets key) is unchanged
    assert c.active_instance_id == original_id
    with pytest.raises(ValueError):
        c.rename_instance(dev.id, "   ")  # empty rename rejected


def test_roundtrip_serialization():
    c = Config()
    dev = Instance(name="dev", url="u", permissions=Permissions(create=True))
    c.add_instance(dev, make_active=True)
    c2 = Config.from_dict(c.to_dict())
    assert c2.get_instance(dev.id).permissions.create is True
    assert c2.active_instance_id == dev.id


def test_legacy_write_gate_keys_ignored():
    # A config that still carries the removed gates loads without error.
    c = Config.from_dict({
        "instances": [{"name": "dev", "url": "u",
                       "permissions": {"read": True, "create": True}}],
        "write_mode_on": True,
        "writable_tables": ["incident"],
    })
    assert not hasattr(c, "write_mode_on")
    assert not hasattr(c, "writable_tables")


def test_audit_redact_fields_roundtrip():
    c = Config(audit_redact_fields=["ssn", "dob"])
    c2 = Config.from_dict(c.to_dict())
    assert c2.audit_redact_fields == ["ssn", "dob"]
    # absent key tolerated
    assert Config.from_dict({"instances": []}).audit_redact_fields == []


def test_migration_backfills_id_and_maps_active():
    # legacy config: no ids, active_instance by name
    legacy = {
        "instances": [
            {"name": "dev", "url": "u", "auth": {"kind": "basic"},
             "permissions": {"read": True, "create": False, "update": False, "delete": False}},
        ],
        "active_instance": "dev",
        "write_mode_on": False,
        "writable_tables": [],
    }
    c = Config.from_dict(legacy)
    inst = c.instances[0]
    assert inst.id  # backfilled
    assert c.active_instance_id == inst.id  # old name-active mapped to new id


def test_get_active_without_active_raises():
    with pytest.raises(KeyError):
        Config().get_active()
