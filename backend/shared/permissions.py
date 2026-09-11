"""A6 — the layered permission gate.

Writes pass ONE gate: the active instance's per-op permission
(create/update/delete). Reads pass the instance's read permission. (The older
global write-mode switch and per-table allowlist were removed as redundant with
per-instance CRUD; each mutation is additionally user-approved by the assistant.)
"""
from __future__ import annotations

from .config import Config, Instance
from .servicenow.errors import PermissionDenied

_WRITE_OPS = ("create", "update", "delete")


def check_read(instance: Instance) -> None:
    """Raise PermissionDenied if the instance's read permission is off."""
    if not instance.permissions.allows("read"):
        raise PermissionDenied(gate="read", op="read", instance=instance.name)


def check_write(config: Config, instance: Instance, op: str, table: str) -> None:
    """Raise PermissionDenied unless the active instance grants this write op."""
    if op not in _WRITE_OPS:
        raise ValueError(f"check_write expects a write op, got '{op}'")
    if not instance.permissions.allows(op):
        raise PermissionDenied(gate="instance", op=op, table=table, instance=instance.name)
