"""T6.2 — registry: sn_update_set / sn_app are declared with real input schemas
and dispatch to ReviewService."""
from __future__ import annotations

from backend.mcp_tools.registry import TOOLS, dispatch
from backend.mcp_tools.server import _shape_to_schema


def test_new_tools_declared():
    assert "sn_update_set" in TOOLS
    assert "sn_app" in TOOLS


def test_new_tools_have_real_properties():
    # guards the empty-properties marshalling regression
    for name in ("sn_update_set", "sn_app"):
        props, required = _shape_to_schema(TOOLS[name]["input"])
        assert "identifier" in props and props["identifier"]["type"] == "string"
        assert "identifier" in required
        assert props["offset"]["type"] == "integer"
        assert props["limit"]["type"] == "integer"
        assert "offset" not in required and "limit" not in required


def test_dispatch_routes_to_review(monkeypatch=None):
    calls = {}

    class FakeReview:
        def get_update_set(self, identifier, *, offset=0, limit=50):
            calls["update_set"] = (identifier, offset, limit)
            return {"ok": "us"}

        def get_app(self, identifier, *, offset=0, limit=50):
            calls["app"] = (identifier, offset, limit)
            return {"ok": "app"}

    class FakeContainer:
        def review(self):
            return FakeReview()

    import backend.mcp_tools.registry as reg
    orig = reg.get_container
    reg.get_container = lambda: FakeContainer()
    try:
        assert dispatch("sn_update_set", {"identifier": "S", "limit": 10})["ok"] == "us"
        assert calls["update_set"] == ("S", 0, 10)
        assert dispatch("sn_app", {"identifier": "x_acme", "offset": 5})["ok"] == "app"
        assert calls["app"] == ("x_acme", 5, 50)
    finally:
        reg.get_container = orig
