"""A4 — structured error types for ServiceNow operations.

Every error is non-fatal to the agent turn and MUST NOT carry secret values
(credentials, tokens). They carry diagnostic fields the UI/agent can act on.
"""
from __future__ import annotations


class ServiceNowError(Exception):
    """Base for all app ServiceNow errors. Secret-free by contract."""


class AuthError(ServiceNowError):
    """Authentication/authorization failure. Names the failing step, never the value."""

    def __init__(self, step: str, detail: str = ""):
        self.step = step
        super().__init__(f"auth failed at step '{step}'" + (f": {detail}" if detail else ""))


class PermissionDenied(ServiceNowError):
    """A write (or read) blocked by one of the layered gates."""

    def __init__(self, *, gate: str, op: str = "", table: str = "", instance: str = ""):
        self.gate = gate  # "instance" | "read"
        self.op = op
        self.table = table
        self.instance = instance
        bits = [f"gate={gate}"]
        if op:
            bits.append(f"op={op}")
        if table:
            bits.append(f"table={table}")
        if instance:
            bits.append(f"instance={instance}")
        super().__init__("permission denied (" + ", ".join(bits) + ")")


class NotTracked(ServiceNowError):
    """Target table is not update-set tracked, so a create won't be captured."""

    def __init__(self, table: str):
        self.table = table
        super().__init__(f"table '{table}' is not update-set tracked; change not captured")


class ProvisionerMissing(ServiceNowError):
    """A scoped create was requested but the ServiceNow-side provisioner is absent."""

    def __init__(self, instance: str = ""):
        self.instance = instance
        super().__init__(
            "scoped create requires the Scripted REST provisioner, which is not "
            "installed on this instance — import the provisioner update set first"
        )


class ScopeError(ServiceNowError):
    """A scoped create was attempted via raw Table API (would land in Global)."""

    def __init__(self, table: str):
        self.table = table
        super().__init__(
            f"create on scoped table '{table}' must route through the provisioner, "
            f"not the raw Table API (which writes to Global scope)"
        )
