"""B1 — instances domain: manage registered instances and the active one.

Keyed by the stable instance id; `name` is a mutable label.
"""
from __future__ import annotations

from ...shared.config import Config, Instance, AuthConfig, Permissions


class InstancesService:
    def __init__(self, config: Config):
        self.config = config

    def list(self) -> list[dict]:
        active_id = self.config.active_instance_id
        return [
            {**i.to_dict(), "active": i.id == active_id}
            for i in self.config.instances
        ]

    def register(self, name: str, url: str, *, auth_kind: str = "client_credentials",
                 client_id: str = "", make_active: bool = False) -> dict:
        inst = Instance(
            name=name, url=url,
            auth=AuthConfig(kind=auth_kind, client_id=client_id),
            permissions=Permissions(),  # read on, writes off by default
        )
        self.config.add_instance(inst, make_active=make_active)
        return inst.to_dict()  # includes the generated id

    def set_active(self, instance_id: str) -> None:
        self.config.set_active(instance_id)

    def deactivate(self) -> None:
        self.config.deactivate()

    def remove(self, instance_id: str) -> None:
        self.config.remove_instance(instance_id)

    def rename(self, instance_id: str, new_name: str) -> None:
        self.config.rename_instance(instance_id, new_name)

    def update_auth(self, instance_id: str, *, url: str = "", auth_kind: str = "",
                    client_id: str = "") -> dict:
        """Update an existing instance's non-secret connection fields in place."""
        inst = self.config.get_instance(instance_id)
        if url:
            inst.url = url
        if auth_kind:
            inst.auth.kind = auth_kind
        if client_id:
            inst.auth.client_id = client_id
        return inst.to_dict()

    def update_evidence_path(self, instance_id: str, evidence_path: str) -> dict:
        """Set (or clear) the evidence folder path for an instance.

        Empty string clears it, reverting to the default ($KIROCREW_SCRATCH).
        """
        inst = self.config.get_instance(instance_id)
        inst.evidence_path = evidence_path.strip()
        return inst.to_dict()

    def update_privacy_mode(self, instance_id: str, enabled: bool) -> dict:
        """Enable or disable privacy mode (PII blur) for an instance."""
        inst = self.config.get_instance(instance_id)
        inst.privacy_mode = bool(enabled)
        return inst.to_dict()

    def set_permissions(self, instance_id: str, **perms: bool) -> dict:
        inst = self.config.get_instance(instance_id)
        for op, val in perms.items():
            if op not in ("read", "create", "update", "delete"):
                raise ValueError(f"unknown permission '{op}'")
            setattr(inst.permissions, op, bool(val))
        return inst.to_dict()

    def active(self) -> Instance:
        return self.config.get_active()
