"""Tests for the per-instance TTL cache on Container.instances_status().

instances_status() does a live ServiceNow round-trip per instance, which blocked
first page load for seconds. These tests pin the caching behaviour that fixes it
WITHOUT any network: _probe_instance is stubbed with a call counter, so the tests
assert exactly when a live probe would fire.

Storage dir is pointed at a fresh tmp dir and the module reloaded (the store is
resolved at import time) — same seam as test_container.py.
"""
import importlib
import os

from backend.shared.config import Config, Instance, Permissions


def _fresh_container(tmp_path, ttl="30"):
    os.environ["KIROCREW_APP_STORAGE"] = str(tmp_path)
    os.environ["SND_STATUS_TTL"] = ttl
    import backend.container as container
    importlib.reload(container)
    return container


def _inst(iid, read=True):
    return Instance(name=iid, url=f"https://{iid}.example.com", id=iid,
                    permissions=Permissions(read=read))


def _counting_container(container, instances):
    """A Container whose live probe is replaced by a deterministic counter."""
    c = container.Container(config=Config(instances=instances))
    calls = {"n": 0}

    def fake_probe(inst):
        calls["n"] += 1
        return {"state": "connected", "message": "connected", "provisioner_installed": False}

    c._probe_instance = fake_probe  # type: ignore[method-assign]
    return c, calls


def test_second_call_within_ttl_is_served_from_cache(tmp_path):
    container = _fresh_container(tmp_path)
    c, calls = _counting_container(container, [_inst("a"), _inst("b")])

    first = c.instances_status()
    assert calls["n"] == 2  # one live probe per instance
    assert first["a"]["state"] == "connected"

    second = c.instances_status()
    assert calls["n"] == 2  # NO new probes — both served from cache
    assert second == first


def test_force_bypasses_cache(tmp_path):
    container = _fresh_container(tmp_path)
    c, calls = _counting_container(container, [_inst("a")])

    c.instances_status()
    assert calls["n"] == 1
    c.instances_status(force=True)
    assert calls["n"] == 2  # force re-probes even though the entry is fresh


def test_ttl_expiry_reprobes(tmp_path):
    # TTL of 0 means every entry is immediately stale.
    container = _fresh_container(tmp_path, ttl="0")
    c, calls = _counting_container(container, [_inst("a")])

    c.instances_status()
    c.instances_status()
    assert calls["n"] == 2  # second call re-probes because the entry aged out


def test_invalidate_drops_single_instance(tmp_path):
    container = _fresh_container(tmp_path)
    c, calls = _counting_container(container, [_inst("a"), _inst("b")])

    c.instances_status()
    assert calls["n"] == 2
    c._invalidate_status("a")  # creds/permission change on 'a' only
    c.instances_status()
    assert calls["n"] == 3  # 'a' re-probed, 'b' still served from cache


def test_read_disabled_not_cached(tmp_path):
    container = _fresh_container(tmp_path)
    # read-disabled is a config fact, resolved inside _probe_instance BEFORE any
    # network call; it must not occupy a cache slot that a later read-enable
    # would have to wait out. Use the REAL _probe_instance (its read-disabled
    # branch needs no network); stub _client_for so a bug that fell through to a
    # live probe would fail loudly rather than hit the network.
    c = container.Container(config=Config(instances=[_inst("a", read=False)]))

    def _no_network(inst):
        raise AssertionError("read-disabled instance must not open a client")

    c._client_for = _no_network  # type: ignore[method-assign]

    out = c.instances_status()
    assert out["a"]["state"] == "read_disabled"
    assert "a" not in c._status_cache  # never caches a config-only verdict
