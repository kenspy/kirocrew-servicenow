"""Tests for the container's per-instance secret helpers — focused on the
impersonator (tester) credential added by the tester-impersonation spec.

The container resolves its storage dir from KIROCREW_APP_STORAGE at import time,
so each test points it at a fresh tmp dir and reloads the module.
"""
import importlib
import json
import os


def _fresh_container(tmp_path):
    os.environ["KIROCREW_APP_STORAGE"] = str(tmp_path)
    import backend.container as container
    importlib.reload(container)
    return container


def test_delete_tester_credential_keeps_client_secret(tmp_path):
    container = _fresh_container(tmp_path)
    c = container.Container()
    iid = "inst-1"
    # save both the API-lane secret and the browser-lane impersonator credential
    c.save_instance_secrets(iid, {
        "client_secret": "cc-secret",
        "tester_username": "admin",
        "tester_password": "hunter2",
    })
    assert c.has_secret(iid, "client_secret")
    assert c.has_secret(iid, "tester_password")

    c.delete_tester_credential(iid)

    # tester creds gone, client_secret preserved
    assert not c.has_secret(iid, "tester_password")
    assert container._secret(iid, "tester_username") == ""
    assert c.has_secret(iid, "client_secret")
    assert container._secret(iid, "client_secret") == "cc-secret"


def test_delete_tester_credential_missing_entry_is_noop(tmp_path):
    container = _fresh_container(tmp_path)
    c = container.Container()
    # no secrets file / no entry — must not raise
    c.delete_tester_credential("nope")


def test_tester_password_never_in_config(tmp_path):
    container = _fresh_container(tmp_path)
    c = container.Container()
    c.save_instance_secrets("inst-2", {"tester_password": "s3cr3t"})
    # secrets live only in secrets.json, never config.json
    cfg = tmp_path / "config.json"
    if cfg.exists():
        assert "s3cr3t" not in cfg.read_text()
    sfile = tmp_path / "secrets.json"
    assert "s3cr3t" in json.loads(sfile.read_text())["inst-2"]["tester_password"]
