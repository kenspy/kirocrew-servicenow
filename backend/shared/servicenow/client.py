"""A5 — ServiceNow Table API client, bound to the active instance.

Stdlib-only HTTP via an injectable ``transport`` (so tests need no network).
- get / list / insert / update / delete → Table API
- post → invoke the Scripted REST provisioner endpoint
- on HTTP 401: invalidate the token, refresh, retry ONCE
- list: default limit 100, reject unbounded scans, report truncation
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any, Callable, Optional

from .errors import AuthError, ServiceNowError

DEFAULT_LIMIT = 100
MAX_LIMIT = 10000


@dataclass
class HttpResponse:
    status: int
    body: str
    headers: dict


# transport(method, url, headers, body) -> HttpResponse
Transport = Callable[[str, str, dict, Optional[bytes]], HttpResponse]


class ListResult:
    def __init__(self, records: list[dict], truncated: bool):
        self.records = records
        self.truncated = truncated

    def __iter__(self):
        return iter(self.records)


class ServiceNowClient:
    def __init__(self, instance_url: str, auth, *, transport: Optional[Transport] = None):
        self._base = instance_url.rstrip("/")
        self._auth = auth
        self._transport = transport or _default_transport

    # --- low-level with 401-retry-once --------------------------------------
    def _request(self, method: str, url: str, body: Optional[dict] = None) -> Any:
        payload = json.dumps(body).encode() if body is not None else None
        for attempt in (1, 2):
            headers = {
                "Authorization": self._auth.header(),
                "Accept": "application/json",
            }
            if payload is not None:
                headers["Content-Type"] = "application/json"
            resp = self._transport(method, url, headers, payload)
            if resp.status == 401 and attempt == 1 and hasattr(self._auth, "invalidate"):
                self._auth.invalidate()
                continue
            if resp.status == 401:
                raise AuthError("request", detail="401 after refresh")
            if resp.status >= 400:
                raise ServiceNowError(f"HTTP {resp.status} for {method} {_strip(url)}")
            return json.loads(resp.body) if resp.body else {}
        raise AuthError("request", detail="unreachable")  # pragma: no cover

    def _table_url(self, table: str, sys_id: str = "") -> str:
        u = f"{self._base}/api/now/table/{table}"
        return f"{u}/{sys_id}" if sys_id else u

    # --- public API ----------------------------------------------------------
    def get(self, table: str, sys_id: str, fields: Optional[list[str]] = None) -> Optional[dict]:
        url = self._table_url(table, sys_id)
        if fields:
            url += "?sysparm_fields=" + ",".join(fields)
        data = self._request("GET", url)
        return data.get("result")

    def list(
        self,
        table: str,
        query: str = "",
        fields: Optional[list[str]] = None,
        limit: Optional[int] = None,
    ) -> ListResult:
        if limit is None:
            limit = DEFAULT_LIMIT
        if limit <= 0 or limit > MAX_LIMIT:
            raise ValueError(f"limit must be 1..{MAX_LIMIT}; unbounded scans are rejected")
        # request one extra row to detect truncation
        params = [f"sysparm_limit={limit + 1}"]
        if query:
            params.append("sysparm_query=" + query)
        if fields:
            params.append("sysparm_fields=" + ",".join(fields))
        url = self._table_url(table) + "?" + "&".join(params)
        rows = self._request("GET", url).get("result", [])
        truncated = len(rows) > limit
        return ListResult(rows[:limit], truncated)

    def insert(self, table: str, data: dict) -> dict:
        return self._request("POST", self._table_url(table), body=data).get("result", {})

    def update(self, table: str, sys_id: str, data: dict) -> dict:
        return self._request("PATCH", self._table_url(table, sys_id), body=data).get("result", {})

    def delete(self, table: str, sys_id: str) -> None:
        self._request("DELETE", self._table_url(table, sys_id))

    def post(self, path: str, body: dict) -> Any:
        """POST to an absolute-or-relative Scripted REST path (e.g. the provisioner)."""
        url = path if path.startswith("http") else f"{self._base}{path}"
        return self._request("POST", url, body=body)


def _strip(url: str) -> str:
    """Drop query string from a URL for safe logging (no accidental token leakage)."""
    return url.split("?", 1)[0]


def _default_transport(method: str, url: str, headers: dict, body: Optional[bytes]) -> HttpResponse:
    import urllib.error
    import urllib.request

    from .auth import ssl_context

    req = urllib.request.Request(url, data=body, method=method)
    for k, v in headers.items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=60, context=ssl_context()) as resp:  # noqa: S310 (trusted instance)
            return HttpResponse(resp.status, resp.read().decode(), dict(resp.headers))
    except urllib.error.HTTPError as e:
        return HttpResponse(e.code, e.read().decode() if e.fp else "", dict(e.headers or {}))
