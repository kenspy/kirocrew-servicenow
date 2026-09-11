import pytest
from backend.shared.servicenow import auth
from backend.shared.servicenow.errors import AuthError


class FakeClock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


def test_client_credentials_fetches_then_caches():
    calls = []

    def fetcher(url, params):
        calls.append(params)
        return {"access_token": "tok1", "expires_in": 1800}

    clk = FakeClock()
    a = auth.ClientCredentialsAuth("https://dev.service-now.com", "cid", "sec",
                                   token_fetcher=fetcher, clock=clk)
    assert a.header() == "Bearer tok1"
    a.header()  # cached — no second fetch
    assert len(calls) == 1
    assert calls[0]["grant_type"] == "client_credentials"
    # no refresh_token participates in this grant
    assert "refresh_token" not in calls[0]


def test_client_credentials_reacquires_on_expiry():
    seq = iter(["tokA", "tokB"])

    def fetcher(url, params):
        return {"access_token": next(seq), "expires_in": 100}

    clk = FakeClock()
    a = auth.ClientCredentialsAuth("https://d", "c", "s", token_fetcher=fetcher, clock=clk)
    assert a.header() == "Bearer tokA"
    clk.t += 200  # past expiry + skew
    assert a.header() == "Bearer tokB"


def test_client_credentials_missing_access_token_raises():
    def fetcher(url, params):
        return {"error": "invalid_client"}  # no access_token

    a = auth.ClientCredentialsAuth("https://d", "c", "s", token_fetcher=fetcher, clock=FakeClock())
    with pytest.raises(AuthError) as e:
        a.header()
    assert e.value.step == "token_client_credentials"


def test_client_credentials_error_has_no_secret():
    def fetcher(url, params):
        raise ConnectionError("boom secret=" + params["client_secret"])

    a = auth.ClientCredentialsAuth("https://d", "cid", "supersecret",
                                   token_fetcher=fetcher, clock=FakeClock())
    with pytest.raises(AuthError) as e:
        a.header()
    assert "supersecret" not in str(e.value)
    assert e.value.step == "token_client_credentials"


def test_invalidate_forces_reacquire():
    calls = []

    def fetcher(url, params):
        calls.append(1)
        return {"access_token": "t", "expires_in": 1800}

    a = auth.ClientCredentialsAuth("https://d", "c", "s", token_fetcher=fetcher, clock=FakeClock())
    a.header()
    a.invalidate()
    a.header()
    assert len(calls) == 2


def test_build_auth_client_credentials():
    a = auth.build_auth(instance_url="https://d", kind="client_credentials",
                        client_id="c", client_secret="s",
                        token_fetcher=lambda u, p: {"access_token": "t", "expires_in": 1800})
    assert isinstance(a, auth.ClientCredentialsAuth)


def test_build_auth_basic():
    a = auth.build_auth(instance_url="https://d", kind="basic",
                        username="admin", password="pw")
    assert isinstance(a, auth.BasicAuth)
    assert a.header().startswith("Basic ")


def test_build_auth_client_credentials_missing_secret_raises():
    with pytest.raises(AuthError):
        auth.build_auth(instance_url="https://d", kind="client_credentials", client_id="c")


def test_build_auth_no_creds_raises():
    with pytest.raises(AuthError):
        auth.build_auth(instance_url="https://d", kind="client_credentials")
