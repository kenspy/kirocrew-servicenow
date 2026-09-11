from backend.shared.servicenow import errors


def test_auth_error_names_step_not_value():
    e = errors.AuthError("token_refresh", detail="ConnectionError")
    assert e.step == "token_refresh"
    assert "token_refresh" in str(e)


def test_permission_denied_carries_fields():
    e = errors.PermissionDenied(gate="instance", op="create", table="incident", instance="dev")
    assert e.gate == "instance" and e.op == "create" and e.table == "incident" and e.instance == "dev"
    s = str(e)
    assert "gate=instance" in s and "op=create" in s and "table=incident" in s


def test_not_tracked():
    e = errors.NotTracked("u_data")
    assert e.table == "u_data"
    assert "not update-set tracked" in str(e)


def test_provisioner_missing_and_scope_error():
    assert "provisioner" in str(errors.ProvisionerMissing("dev")).lower()
    se = errors.ScopeError("x_acme_thing")
    assert se.table == "x_acme_thing"
    assert "Global" in str(se)


def test_all_are_servicenow_errors():
    for e in (
        errors.AuthError("s"),
        errors.PermissionDenied(gate="read"),
        errors.NotTracked("t"),
        errors.ProvisionerMissing(),
        errors.ScopeError("t"),
    ):
        assert isinstance(e, errors.ServiceNowError)
