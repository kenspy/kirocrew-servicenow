"""Container — composition root wiring config + client + domain services.

Both the MCP server and the HTTP routes obtain their domain services from here, so
tool and UI share one implementation. Credentials are resolved from app storage/env
per active instance; secrets never live on the config dataclasses.
"""
from __future__ import annotations

import json
import os
import time
from pathlib import Path
from typing import Optional

from .shared.config import Config
from .shared.servicenow.auth import build_auth
from .shared.servicenow.client import ServiceNowClient
from .domains.instances.service import InstancesService
from .domains.audit.service import AuditService
from .domains.provisioner.service import ProvisionerService, PROVISIONER_PATH
from .domains.records.service import RecordsService
from .domains.records.schema_service import SchemaService
from .domains.flows.service import FlowsService
from .domains.review.service import ReviewService

def _resolve_store() -> Path:
    """Resolve the app's persistent-data directory.

    Precedence:
      1. KIROCREW_APP_STORAGE env override (if the gateway sets it).
      2. ~/.kiro/crew/app-data/servicenow  — a data dir OUTSIDE the synced app
         tree, so a `kirocrew app install`/resync (which mirrors the source tree,
         and the source has no config.json/secrets.json) can never delete it.

    One-time migration: earlier builds stored config.json/secrets.json in the app
    ROOT (~/.kiro/crew/apps/servicenow), which a resync wiped. If those files are
    still present there and the new location has none, move them across so an
    upgrading install keeps its registered instances.
    """
    env = os.environ.get("KIROCREW_APP_STORAGE")
    if env:
        return Path(env)
    store = Path(os.path.expanduser("~/.kiro/crew/app-data/servicenow"))
    legacy = Path(os.path.expanduser("~/.kiro/crew/apps/servicenow"))
    if legacy != store:
        try:
            store.mkdir(parents=True, exist_ok=True)
            for fn in ("config.json", "secrets.json"):
                old, new = legacy / fn, store / fn
                if old.exists() and not new.exists():
                    new.write_bytes(old.read_bytes())
                    try:
                        os.chmod(new, 0o600) if fn == "secrets.json" else None
                    except OSError:
                        pass
        except OSError:
            pass
    return store


_STORE = _resolve_store()
_CONFIG_FILE = _STORE / "config.json"

# How long a per-instance connection probe stays fresh before instances_status()
# re-probes it live. The probe is a real ServiceNow round-trip, so a short TTL
# keeps page loads instant (served from cache) while still catching a dropped
# connection within the window. Env-overridable for testing.
_STATUS_TTL = float(os.environ.get("SND_STATUS_TTL", "30"))


def _load_config() -> Config:
    if _CONFIG_FILE.exists():
        return Config.from_dict(json.loads(_CONFIG_FILE.read_text()))
    return Config()


def _secret(instance_id: str, key: str) -> str:
    """Resolve a per-instance secret from secrets.json, keyed by the stable id.

    Single source of truth — no environment-variable fallback. The file is
    written 0600 and never returned to the UI.
    """
    sfile = _STORE / "secrets.json"
    if sfile.exists():
        try:
            data = json.loads(sfile.read_text())
            return data.get(instance_id, {}).get(key, "")
        except (OSError, ValueError):
            return ""
    return ""


class Container:
    def __init__(self, config: Optional[Config] = None):
        self.config = config or _load_config()
        self.audit = AuditService(path=_STORE / "audit.jsonl",
                                  redact_fields=self.config.audit_redact_fields)
        self.instances = InstancesService(self.config)
        self._client_cache: dict[str, ServiceNowClient] = {}
        # Per-instance connection-probe cache. instances_status() does a live
        # authenticated ServiceNow round-trip (token exchange + two remote reads)
        # per instance, which blocked first page load for seconds; this serves a
        # recent result and only re-probes an instance whose entry has aged past
        # _STATUS_TTL. Keyed by instance id: {id: (monotonic_deadline, status)}.
        # Dropped per-instance wherever the client cache is dropped, so a creds
        # or permission change re-probes immediately rather than serving a stale
        # "auth_failed"/"connected".
        self._status_cache: dict[str, tuple[float, dict]] = {}

    # --- persistence ---------------------------------------------------------
    def instances_status(self, *, force: bool = False) -> dict:
        """Return {instance_id: {state, provisioner_installed, message}} for all instances.

        state: 'connected' | 'read_disabled' | 'auth_failed' | 'error'.

        Each instance is probed with a cheap authenticated read, but the result
        is cached per instance for ``_STATUS_TTL`` seconds: the probe is a live
        ServiceNow round-trip (token exchange + two remote reads), so probing
        every instance on every page load blocked first paint for seconds. A
        cached entry is served until it ages out; only stale/missing instances
        re-probe. ``force=True`` bypasses the cache for an explicit refresh.

        The cache is dropped per instance wherever ``_client_cache`` is (creds,
        permission, or deletion changes), so a fix is reflected on the next call
        rather than waiting out the TTL.
        """
        now = time.monotonic()
        out: dict = {}
        for inst in self.config.instances:
            cached = self._status_cache.get(inst.id)
            if not force and cached is not None and cached[0] > now:
                out[inst.id] = cached[1]
                continue
            status = self._probe_instance(inst)
            # read_disabled is a config fact, not a probe result — don't let it
            # occupy a cache slot that a later read-enable would have to wait out.
            if status.get("state") != "read_disabled":
                self._status_cache[inst.id] = (now + _STATUS_TTL, status)
            out[inst.id] = status
        return out

    def _probe_instance(self, inst) -> dict:
        """One live connection probe for a single instance (no caching here)."""
        if not inst.permissions.read:
            return {"state": "read_disabled",
                    "message": "read disabled for this instance"}
        try:
            client = self._client_for(inst)
            client.list("sys_user", fields=["sys_id"], limit=1)
            return {
                "state": "connected",
                "provisioner_installed": self._provisioner_installed_for(client),
                "message": "connected",
            }
        except Exception as exc:
            return {"state": "auth_failed",
                    "message": f"{type(exc).__name__}"}

    def _invalidate_status(self, instance_id: str) -> None:
        """Drop a single instance's cached probe so the next status call re-probes."""
        self._status_cache.pop(instance_id, None)

    def _client_for(self, inst) -> ServiceNowClient:
        if inst.id not in self._client_cache:
            auth = build_auth(
                instance_url=inst.url, kind=inst.auth.kind, client_id=inst.auth.client_id,
                client_secret=_secret(inst.id, "client_secret"),
                username=_secret(inst.id, "username"),
                password=_secret(inst.id, "password"),
            )
            self._client_cache[inst.id] = ServiceNowClient(inst.url, auth)
        return self._client_cache[inst.id]

    def _provisioner_installed_for(self, client) -> bool:
        try:
            return bool(client.list("sys_ws_definition", query="name=provisioner",
                                    limit=1).records)
        except Exception:
            return False

    def save(self) -> None:
        _STORE.mkdir(parents=True, exist_ok=True)
        _CONFIG_FILE.write_text(json.dumps(self.config.to_dict(), indent=2))

    def save_instance_secrets(self, instance_id: str, secrets: dict) -> None:
        """Write per-instance secrets to a 0600 secrets file, keyed by the stable id
        (write-only; never returned)."""
        if not secrets:
            return
        _STORE.mkdir(parents=True, exist_ok=True)
        sfile = _STORE / "secrets.json"
        existing = {}
        if sfile.exists():
            existing = json.loads(sfile.read_text())
        existing[instance_id] = {**existing.get(instance_id, {}), **secrets}
        sfile.write_text(json.dumps(existing))
        try:
            os.chmod(sfile, 0o600)
        except OSError:
            pass
        self._client_cache.pop(instance_id, None)  # force rebuild with new creds
        self._invalidate_status(instance_id)  # re-probe with the new creds next call

    def has_secret(self, instance_id: str, key: str = "client_secret") -> bool:
        """Whether a secret exists for the instance — presence only, never the value."""
        return bool(_secret(instance_id, key))

    def delete_instance_secrets(self, instance_id: str) -> None:
        """Remove a deleted instance's secrets entry and drop its cached client."""
        self._client_cache.pop(instance_id, None)
        self._invalidate_status(instance_id)
        sfile = _STORE / "secrets.json"
        if not sfile.exists():
            return
        try:
            existing = json.loads(sfile.read_text())
        except (OSError, ValueError):
            return
        if instance_id in existing:
            del existing[instance_id]
            sfile.write_text(json.dumps(existing))

    def delete_tester_credential(self, instance_id: str) -> None:
        """Remove ONLY the browser-lane impersonator credential (tester_username +
        tester_password) for an instance, leaving client_secret and other secrets
        intact. Used by the Impersonator-tab Clear action."""
        self._client_cache.pop(instance_id, None)
        sfile = _STORE / "secrets.json"
        if not sfile.exists():
            return
        try:
            existing = json.loads(sfile.read_text())
        except (OSError, ValueError):
            return
        entry = existing.get(instance_id)
        if not isinstance(entry, dict):
            return
        entry.pop("tester_username", None)
        entry.pop("tester_password", None)
        existing[instance_id] = entry
        sfile.write_text(json.dumps(existing))
        try:
            os.chmod(sfile, 0o600)
        except OSError:
            pass
            try:
                os.chmod(sfile, 0o600)
            except OSError:
                pass

    def test_connection(self, *, url, auth_kind="client_credentials", client_id="",
                        client_secret="", username="", password="", instance_id="") -> dict:
        """Grant-aware probe of supplied creds, WITHOUT saving anything.

        - basic: a cheap authenticated read (proves user/pass).
        - client_credentials: force a token exchange, then a cheap read to prove
          the token authorizes an API call end to end.
        When editing an existing instance (instance_id given) a blank secret
        field falls back to the saved secret ("blank = keep"), so the probe
        works without re-typing the secret. Never returns the token.
        """
        if instance_id:
            client_secret = client_secret or _secret(instance_id, "client_secret")
            username = username or _secret(instance_id, "username")
            password = password or _secret(instance_id, "password")
        try:
            auth = build_auth(
                instance_url=url, kind=auth_kind, client_id=client_id,
                client_secret=client_secret, username=username, password=password,
            )
            probe = ServiceNowClient(url, auth)
            if auth_kind == "client_credentials":
                # header() forces the client-credentials exchange; the read then
                # proves the acquired token actually authorizes an API call.
                auth.header()
                probe.list("sys_user", fields=["sys_id"], limit=1)
                return {"ok": True, "message": "Token acquired and verified"}
            # basic (or any other): cheapest authenticated read
            probe.list("sys_user", fields=["sys_id"], limit=1)
            return {"ok": True, "message": "Connection succeeded"}
        except Exception as exc:
            return {"ok": False, "message": f"{type(exc).__name__}: {exc}"}

    # --- per-active-instance service graph -----------------------------------
    def _client(self) -> ServiceNowClient:
        return self._client_for(self.config.get_active())

    def _provisioner(self) -> ProvisionerService:
        installed = self._provisioner_installed()
        return ProvisionerService(self._client(), installed=installed)

    def records(self) -> RecordsService:
        return RecordsService(self.config, self._client(), self._provisioner(), self.audit)

    def flows(self) -> FlowsService:
        return FlowsService(self._client())

    def schema(self) -> SchemaService:
        return SchemaService(self._client())

    def review(self) -> ReviewService:
        return ReviewService(self.config, self._client())

    # --- whoami --------------------------------------------------------------
    def _provisioner_installed(self) -> bool:
        try:
            res = self._client().list("sys_ws_definition",
                                      query="name=provisioner", limit=1)
            return bool(res.records)
        except Exception:
            return False

    def whoami(self) -> dict:
        try:
            inst = self.config.get_active()
        except KeyError:
            return {"error": "no active instance configured"}
        if not inst.permissions.read:
            return {"instance": inst.name, "read": False,
                    "note": "read disabled for this instance"}
        return {
            "id": inst.id,
            "instance": inst.name,
            "url": inst.url,
            "permissions": inst.permissions.to_dict(),
            "provisioner_installed": self._provisioner_installed(),
        }


_container: Optional[Container] = None


def get_container() -> Container:
    """Return a Container with config freshly loaded from disk on every call.

    The singleton pattern caused a stale-active-instance bug: if the user
    changed the active instance via the UI (which writes config.json), the MCP
    server process kept returning the old active instance because its in-memory
    Config was never refreshed.  Loading fresh per-call is cheap (one small JSON
    read) and is the correct behaviour for a stateless request handler.

    The ``_container`` global is honoured when set (test seam via
    ``set_container``) so unit tests can inject a pre-built Container; outside
    tests it is always ``None`` and a fresh Container is constructed.
    """
    if _container is not None:
        return _container
    return Container()


def set_container(c: Optional[Container]) -> None:
    """Test seam — inject a pre-built Container (or None to clear)."""
    global _container
    _container = c
