import pytest
from backend.shared import sysid


def test_is_sysid_valid():
    assert sysid.is_sysid("521d65bf1b1234567890abcdef012345") is True  # 32 hex chars
    assert sysid.is_sysid("0123456789abcdef0123456789abcdef") is True


def test_is_sysid_invalid():
    assert not sysid.is_sysid("x_acme_jira")          # scope string
    assert not sysid.is_sysid("0123456789ABCDEF0123456789ABCDEF")  # uppercase
    assert not sysid.is_sysid("0123")                 # too short
    assert not sysid.is_sysid("0123456789abcdef0123456789abcdeff")  # too long
    assert not sysid.is_sysid(None)
    assert not sysid.is_sysid(12345)


def test_require_sysid_ok():
    v = "0123456789abcdef0123456789abcdef"
    assert sysid.require_sysid(v) == v


def test_require_sysid_raises_and_truncates():
    with pytest.raises(ValueError) as e:
        sysid.require_sysid("supersecretlongvalue", field="update_set")
    msg = str(e.value)
    assert "update_set" in msg
    assert "supersecretlongvalue" not in msg  # verbatim secret not echoed


def test_query_helpers():
    assert sysid.eq("active", "true") == "active=true"
    assert sysid.and_("a=1", "b=2") == "a=1^b=2"
    assert sysid.or_("a=1", "b=2") == "a=1^ORb=2"
    assert sysid.in_("state", ["1", "2", "3"]) == "stateIN1,2,3"
    assert sysid.and_("a=1", "") == "a=1"  # empties dropped
