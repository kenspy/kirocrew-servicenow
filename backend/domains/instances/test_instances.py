import pytest
from backend.shared.config import Config
from backend.domains.instances.service import InstancesService


def test_register_first_is_active_and_defaults():
    svc = InstancesService(Config())
    d = svc.register("dev", "https://dev.service-now.com", make_active=True)
    assert d["id"]
    assert d["permissions"] == {"read": True, "create": False, "update": False, "delete": False}
    assert svc.active().name == "dev"


def test_set_active_and_list_marks_active():
    svc = InstancesService(Config())
    dev = svc.register("dev", "u")
    prod = svc.register("prod", "u2")
    svc.set_active(prod["id"])
    listing = {i["name"]: i["active"] for i in svc.list()}
    assert listing == {"dev": False, "prod": True}


def test_set_permissions_per_op():
    svc = InstancesService(Config())
    dev = svc.register("dev", "u")
    svc.set_permissions(dev["id"], update=True)
    inst = svc.config.get_instance(dev["id"])
    assert inst.permissions.update is True
    assert inst.permissions.create is False


def test_set_permissions_unknown_rejected():
    svc = InstancesService(Config())
    dev = svc.register("dev", "u")
    with pytest.raises(ValueError):
        svc.set_permissions(dev["id"], frobnicate=True)


def test_remove_instance():
    svc = InstancesService(Config())
    dev = svc.register("dev", "u", make_active=True)
    svc.remove(dev["id"])
    assert svc.list() == []


def test_rename_instance():
    svc = InstancesService(Config())
    dev = svc.register("dev", "u")
    svc.rename(dev["id"], "development")
    assert svc.config.get_instance(dev["id"]).name == "development"


def test_deactivate():
    svc = InstancesService(Config())
    dev = svc.register("dev", "u", make_active=True)
    assert svc.config.active_instance_id == dev["id"]
    svc.deactivate()
    assert svc.config.active_instance_id is None
