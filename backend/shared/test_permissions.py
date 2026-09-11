import pytest
from backend.shared.config import Config, Instance, Permissions
from backend.shared.permissions import check_read, check_write
from backend.shared.servicenow.errors import PermissionDenied


def _cfg(perms: Permissions):
    c = Config()
    c.add_instance(Instance(name="dev", url="u", permissions=perms), make_active=True)
    return c, c.get_active()


def test_read_gate():
    _, inst = _cfg(Permissions(read=True))
    check_read(inst)  # no raise
    _, inst_off = _cfg(Permissions(read=False))
    with pytest.raises(PermissionDenied) as e:
        check_read(inst_off)
    assert e.value.gate == "read"


def test_write_blocked_when_instance_op_off():
    c, inst = _cfg(Permissions(create=False))
    with pytest.raises(PermissionDenied) as e:
        check_write(c, inst, "create", "incident")
    assert e.value.gate == "instance"


def test_write_allowed_when_instance_op_on():
    c, inst = _cfg(Permissions(create=True))
    check_write(c, inst, "create", "incident")  # no raise, any table


def test_write_allowed_any_table():
    # No table allowlist anymore: a granted op writes any table.
    c, inst = _cfg(Permissions(create=True))
    check_write(c, inst, "create", "x_custom_app_table")  # no raise


def test_per_op_independence_update_but_not_create():
    c, inst = _cfg(Permissions(create=False, update=True))
    check_write(c, inst, "update", "incident")  # allowed
    with pytest.raises(PermissionDenied) as e:
        check_write(c, inst, "create", "incident")  # blocked
    assert e.value.gate == "instance"


def test_check_write_rejects_read_op():
    c, inst = _cfg(Permissions())
    with pytest.raises(ValueError):
        check_write(c, inst, "read", "incident")
