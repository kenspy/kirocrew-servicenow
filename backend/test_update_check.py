"""Tests for the update-check route (installed version vs the latest GitHub release).

No network: the GitHub fetch and the installed version are stubbed.
"""
import json

from backend import routes


def test_version_tuple_orders_releases():
    assert routes._version_tuple("v0.2.10") > routes._version_tuple("0.2.9")
    assert routes._version_tuple("0.2.2") == routes._version_tuple("v0.2.2")
    assert routes._version_tuple("") < routes._version_tuple("0.0.1")


def test_update_check_reports_newer_release(monkeypatch):
    import asyncio
    monkeypatch.setattr(routes, "_installed_version", lambda: "0.2.2")
    monkeypatch.setattr(routes, "_fetch_latest_release", lambda: ("v0.2.3", "https://example.test/r"))
    monkeypatch.setitem(routes._update_cache, "at", 0.0)
    monkeypatch.setattr(routes, "_json", lambda data, status=200: data)
    body = asyncio.run(routes.update_check(None, None))
    assert body["update_available"] is True and body["latest"] == "0.2.3"


def test_update_check_failure_means_no_update(monkeypatch):
    import asyncio

    def boom():
        raise OSError("offline")
    monkeypatch.setattr(routes, "_installed_version", lambda: "0.2.2")
    monkeypatch.setattr(routes, "_fetch_latest_release", boom)
    monkeypatch.setitem(routes._update_cache, "at", 0.0)
    monkeypatch.setattr(routes, "_json", lambda data, status=200: data)
    body = asyncio.run(routes.update_check(None, None))
    assert body["update_available"] is False
