from backend.domains.audit.redact import redact, cap, sanitize, REDACTED


def test_redact_builtin_fields():
    r = redact({"name": "x", "password": "p", "client_secret": "s", "token": "t"})
    assert r["name"] == "x"
    assert r["password"] == REDACTED
    assert r["client_secret"] == REDACTED
    assert r["token"] == REDACTED


def test_redact_case_insensitive_and_substring():
    r = redact({"Authorization": "Bearer x", "u_password": "p", "API_KEY": "k"})
    assert r["Authorization"] == REDACTED
    assert r["u_password"] == REDACTED
    assert r["API_KEY"] == REDACTED


def test_redact_nested_dict_and_list():
    r = redact({"outer": {"secret": "s", "ok": "keep"}, "list": [{"token": "z"}, "plain"]})
    assert r["outer"]["secret"] == REDACTED
    assert r["outer"]["ok"] == "keep"
    assert r["list"][0]["token"] == REDACTED
    assert r["list"][1] == "plain"


def test_redact_extra_fields_merge():
    r = redact({"ssn": "123", "dob": "2000", "name": "keep"}, extra_fields=["ssn", "dob"])
    assert r["ssn"] == REDACTED and r["dob"] == REDACTED and r["name"] == "keep"


def test_redact_extra_does_not_remove_builtin():
    # extra list only ADDS; built-ins still redacted
    r = redact({"password": "p", "custom": "c"}, extra_fields=["custom"])
    assert r["password"] == REDACTED and r["custom"] == REDACTED


def test_cap_under_and_over():
    assert cap({"a": 1}) == {"a": 1}
    big = cap({"x": "A" * 20000}, limit_bytes=100)
    assert big.get("_truncated") is True and "truncated" in big["preview"]


def test_sanitize_redacts_before_capping():
    # a secret must never survive into a truncated preview
    s = sanitize({"client_secret": "S" * 20000}, limit_bytes=50)
    assert "S" * 100 not in str(s)
    assert REDACTED in str(s)


def test_sanitize_none_returns_empty():
    assert sanitize(None) == {}
