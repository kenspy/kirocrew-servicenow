"""Shared test doubles for domain tests."""
from __future__ import annotations

from backend.shared.servicenow.client import ListResult


class FakeClient:
    """Records calls; returns scripted responses. Mirrors ServiceNowClient's surface."""

    def __init__(self):
        self.calls = []
        self.get_responses = {}      # (table, sys_id) -> dict|None
        self.list_responses = {}     # table -> list[dict]
        self.insert_response = {"sys_id": "inserted"}
        self.post_response = {"result": []}

    def get(self, table, sys_id, fields=None):
        self.calls.append(("get", table, sys_id))
        return self.get_responses.get((table, sys_id))

    def list(self, table, query="", fields=None, limit=None):
        self.calls.append(("list", table, query))
        rows = self.list_responses.get(table, [])
        return ListResult(rows, truncated=False)

    def insert(self, table, data):
        self.calls.append(("insert", table, data))
        return dict(self.insert_response)

    def update(self, table, sys_id, data):
        self.calls.append(("update", table, sys_id, data))
        return {"sys_id": sys_id, **data}

    def delete(self, table, sys_id):
        self.calls.append(("delete", table, sys_id))

    def post(self, path, body):
        self.calls.append(("post", path, body))
        return self.post_response
