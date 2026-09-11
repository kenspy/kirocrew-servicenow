import json
import pytest
from backend.shared.servicenow.client import ServiceNowClient, HttpResponse, MAX_LIMIT
from backend.shared.servicenow.errors import AuthError, ServiceNowError


class FakeAuth:
    def __init__(self):
        self.n = 0
        self.invalidated = 0

    def header(self):
        self.n += 1
        return f"Bearer tok{self.n}"

    def invalidate(self):
        self.invalidated += 1


def make_transport(responses):
    """responses: list of HttpResponse returned in order; records calls."""
    calls = []

    def transport(method, url, headers, body):
        calls.append((method, url, headers, body))
        return responses[len(calls) - 1]

    transport.calls = calls
    return transport


def _result(obj):
    return json.dumps({"result": obj})


def test_get_ok():
    t = make_transport([HttpResponse(200, _result({"sys_id": "abc", "name": "x"}), {})])
    c = ServiceNowClient("https://d", FakeAuth(), transport=t)
    rec = c.get("incident", "0" * 32)
    assert rec["name"] == "x"


def test_401_refresh_retry_once_then_succeeds():
    t = make_transport([
        HttpResponse(401, "", {}),
        HttpResponse(200, _result({"sys_id": "abc"}), {}),
    ])
    auth = FakeAuth()
    c = ServiceNowClient("https://d", auth, transport=t)
    rec = c.get("incident", "0" * 32)
    assert rec["sys_id"] == "abc"
    assert auth.invalidated == 1
    assert len(t.calls) == 2


def test_401_twice_raises_auth_error():
    t = make_transport([HttpResponse(401, "", {}), HttpResponse(401, "", {})])
    c = ServiceNowClient("https://d", FakeAuth(), transport=t)
    with pytest.raises(AuthError):
        c.get("incident", "0" * 32)


def test_list_limit_and_truncation():
    # ask for limit 2; transport returns 3 (limit+1) → truncated
    rows = [{"sys_id": str(i)} for i in range(3)]
    t = make_transport([HttpResponse(200, _result(rows), {})])
    c = ServiceNowClient("https://d", FakeAuth(), transport=t)
    res = c.list("incident", query="active=true", limit=2)
    assert len(res.records) == 2
    assert res.truncated is True
    # verify it requested limit+1
    assert "sysparm_limit=3" in t.calls[0][1]


def test_list_no_truncation():
    rows = [{"sys_id": "0"}]
    t = make_transport([HttpResponse(200, _result(rows), {})])
    c = ServiceNowClient("https://d", FakeAuth(), transport=t)
    res = c.list("incident", limit=10)
    assert res.truncated is False
    assert len(res.records) == 1


def test_list_rejects_unbounded():
    c = ServiceNowClient("https://d", FakeAuth(), transport=make_transport([]))
    with pytest.raises(ValueError):
        c.list("incident", limit=0)
    with pytest.raises(ValueError):
        c.list("incident", limit=MAX_LIMIT + 1)


def test_http_error_raises():
    t = make_transport([HttpResponse(500, "boom", {})])
    c = ServiceNowClient("https://d", FakeAuth(), transport=t)
    with pytest.raises(ServiceNowError):
        c.get("incident", "0" * 32)


def test_insert_update_delete_and_post():
    t = make_transport([
        HttpResponse(201, _result({"sys_id": "new"}), {}),
        HttpResponse(200, _result({"sys_id": "new", "state": "2"}), {}),
        HttpResponse(204, "", {}),
        HttpResponse(200, json.dumps({"ok": True}), {}),
    ])
    c = ServiceNowClient("https://d", FakeAuth(), transport=t)
    assert c.insert("incident", {"short_description": "x"})["sys_id"] == "new"
    assert c.update("incident", "0" * 32, {"state": "2"})["state"] == "2"
    c.delete("incident", "0" * 32)  # no raise
    assert c.post("/api/x_prov/provision", {"records": []})["ok"] is True
