"""A1 — configuration model: registered instances, active instance, write settings.

Each instance has a stable uuid `id` (the key everywhere) and a mutable, human-facing
`name` label. Per-op CRUD permissions {read, create, update, delete}; a newly
registered instance defaults to read-on / writes-off (browsable, not writable).
Secrets live in app storage keyed by the instance id — never on these dataclasses.
"""
from __future__ import annotations

from dataclasses import dataclass, field, asdict
from typing import Optional
from uuid import uuid4

_OPS = ("read", "create", "update", "delete")


@dataclass
class Permissions:
    read: bool = True
    create: bool = False
    update: bool = False
    delete: bool = False

    def allows(self, op: str) -> bool:
        if op not in _OPS:
            raise ValueError(f"unknown op '{op}'")
        return bool(getattr(self, op))

    def to_dict(self) -> dict:
        return {op: getattr(self, op) for op in _OPS}

    @classmethod
    def from_dict(cls, d: Optional[dict]) -> "Permissions":
        d = d or {}
        return cls(**{op: bool(d.get(op, cls.__dataclass_fields__[op].default)) for op in _OPS})


@dataclass
class AuthConfig:
    """Reference to credentials; secrets themselves live in app storage, not here."""
    kind: str = "client_credentials"  # "client_credentials" | "basic"
    client_id: str = ""
    # secret values are resolved at call time from secure storage keyed by instance id;
    # they are intentionally NOT stored on this dataclass.


@dataclass
class Instance:
    name: str
    url: str
    id: str = field(default_factory=lambda: uuid4().hex)
    auth: AuthConfig = field(default_factory=AuthConfig)
    permissions: Permissions = field(default_factory=Permissions)
    evidence_path: str = ""  # base folder for videos + screenshots; "" = use scratch
    privacy_mode: bool = False  # blur PII in the live stream / video / screenshots via CSS injection

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "url": self.url,
            "auth": asdict(self.auth),
            "permissions": self.permissions.to_dict(),
            "evidence_path": self.evidence_path,
            "privacy_mode": self.privacy_mode,
        }

    @classmethod
    def from_dict(cls, d: dict) -> "Instance":
        return cls(
            id=d.get("id") or uuid4().hex,  # backfill id for pre-id configs
            name=d["name"],
            url=d["url"],
            auth=AuthConfig(**(d.get("auth") or {})),
            permissions=Permissions.from_dict(d.get("permissions")),
            evidence_path=d.get("evidence_path", ""),
            privacy_mode=bool(d.get("privacy_mode", False)),
        )


@dataclass
class Config:
    instances: list[Instance] = field(default_factory=list)
    active_instance_id: Optional[str] = None
    audit_redact_fields: list[str] = field(default_factory=list)  # merged on top of built-in defaults
    audit_retention_days: int = 90  # prune entries older than this; safety = cron ships disabled

    # --- instance management (keyed by stable id) ----------------------------
    def add_instance(self, inst: Instance, *, make_active: bool = False) -> None:
        if any(i.id == inst.id for i in self.instances):
            raise ValueError(f"instance id '{inst.id}' already registered")
        self.instances.append(inst)
        # No auto-promotion: a newly registered instance is INACTIVE until the
        # user deliberately activates it. Registering an unconfigured/token-less
        # instance must not silently become the agent's target.
        if make_active:
            self.active_instance_id = inst.id

    def get_instance(self, instance_id: str) -> Instance:
        for i in self.instances:
            if i.id == instance_id:
                return i
        raise KeyError(f"no instance '{instance_id}'")

    def get_active(self) -> Instance:
        if self.active_instance_id is None:
            raise KeyError("no active instance set")
        return self.get_instance(self.active_instance_id)

    def set_active(self, instance_id: str) -> None:
        self.get_instance(instance_id)  # validates existence
        self.active_instance_id = instance_id

    def deactivate(self) -> None:
        """Clear the active pointer so no instance is targeted by tools."""
        self.active_instance_id = None

    def remove_instance(self, instance_id: str) -> None:
        self.get_instance(instance_id)  # validates existence (raises KeyError)
        self.instances = [i for i in self.instances if i.id != instance_id]
        if self.active_instance_id == instance_id:
            # active was removed → clear it (do NOT silently promote another;
            # activation is a deliberate choice)
            self.active_instance_id = None

    def rename_instance(self, instance_id: str, new_name: str) -> None:
        new_name = (new_name or "").strip()
        if not new_name:
            raise ValueError("new instance name is empty")
        self.get_instance(instance_id).name = new_name  # label only; id is the key

    # --- (de)serialization ---------------------------------------------------
    def to_dict(self) -> dict:
        return {
            "instances": [i.to_dict() for i in self.instances],
            "active_instance_id": self.active_instance_id,
            "audit_redact_fields": list(self.audit_redact_fields),
            "audit_retention_days": self.audit_retention_days,
        }

    @classmethod
    def from_dict(cls, d: Optional[dict]) -> "Config":
        d = d or {}
        instances = [Instance.from_dict(x) for x in d.get("instances", [])]
        # active id: prefer new key; else migrate the old name-based active_instance.
        active = d.get("active_instance_id")
        if active is None and d.get("active_instance"):
            old_name = d["active_instance"]
            active = next((i.id for i in instances if i.name == old_name), None)
        # NOTE: legacy keys write_mode_on / writable_tables are ignored if present
        # (the two older write gates were removed; per-instance CRUD is the gate).
        return cls(
            instances=instances,
            active_instance_id=active,
            audit_redact_fields=list(d.get("audit_redact_fields", [])),
            audit_retention_days=int(d.get("audit_retention_days", 90)),
        )
