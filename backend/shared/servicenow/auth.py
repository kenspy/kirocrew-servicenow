"""A3 — ServiceNow authentication: OAuth 2.0 Client Credentials and Basic.

Stdlib-only. The HTTP call is injectable (``token_fetcher``) so tests need no network.
Secrets are never logged or placed in exceptions.
"""
from __future__ import annotations

import base64
import time
from typing import Callable, Optional

from .errors import AuthError

# A token_fetcher takes (token_url, params: dict) and returns the parsed JSON dict.
TokenFetcher = Callable[[str, dict], dict]


def ssl_context():
    """Return an SSL context for the app's outbound HTTPS calls.

    Some Python builds (notably the macOS python.org / Homebrew interpreters)
    ship with an EMPTY default trust store — ``ssl.get_default_verify_paths()``
    returns no cafile/capath — so every HTTPS verify fails with
    CERTIFICATE_VERIFY_FAILED before a single request byte is sent. When the
    optional ``certifi`` bundle is importable we pin the context to it so the
    server certificate verifies regardless of how the host Python was installed;
    otherwise we fall back to the stdlib default (correct on a machine whose
    trust store IS configured). Verification is never disabled.
    """
    import ssl
    try:
        import certifi
        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        return ssl.create_default_context()


class BasicAuth:
    def __init__(self, username: str, password: str):
        self._header = "Basic " + base64.b64encode(f"{username}:{password}".encode()).decode()

    def header(self) -> str:
        return self._header


class ClientCredentialsAuth:
    """OAuth 2.0 client-credentials grant against <instance>/oauth_token.do.

    Headless service-identity auth: exchanges client_id + client_secret for a
    short-lived access token, caches it until shortly before expiry, then
    re-acquires. There is no refresh token in this grant.
    """

    def __init__(
        self,
        instance_url: str,
        client_id: str,
        client_secret: str,
        *,
        token_fetcher: Optional[TokenFetcher] = None,
        clock: Callable[[], float] = time.monotonic,
        skew_seconds: int = 30,
    ):
        self._token_url = instance_url.rstrip("/") + "/oauth_token.do"
        self._client_id = client_id
        self._client_secret = client_secret
        self._fetch = token_fetcher or _default_token_fetcher
        self._clock = clock
        self._skew = skew_seconds
        self._access_token: Optional[str] = None
        self._expires_at: float = 0.0

    def _fresh(self) -> bool:
        return self._access_token is not None and self._clock() < (self._expires_at - self._skew)

    def _acquire(self) -> None:
        params = {
            "grant_type": "client_credentials",
            "client_id": self._client_id,
            "client_secret": self._client_secret,
        }
        try:
            data = self._fetch(self._token_url, params)
        except RuntimeError as exc:  # controlled, secret-free HTTP detail from the fetcher
            detail = str(exc)
            if self._client_secret:
                detail = detail.replace(self._client_secret, "***")
            raise AuthError("token_client_credentials", detail=detail) from None
        except Exception as exc:  # network/parse — surface the reason, never the secret
            # URLError.reason (SSL/socket/DNS text) and str(exc) are safe: the secret
            # lives only in the request body, never in a connection-layer error. A bare
            # type name (old behavior) hid the actual cause (CA vs proxy vs DNS).
            import urllib.error
            if isinstance(exc, urllib.error.URLError):
                detail = f"URLError: {exc.reason}"
            else:
                detail = f"{type(exc).__name__}: {exc}"
            if self._client_secret:
                detail = detail.replace(self._client_secret, "***")
            raise AuthError("token_client_credentials", detail=detail) from None
        token = data.get("access_token")
        if not token:
            raise AuthError("token_client_credentials", detail="no access_token in response")
        self._access_token = token
        # client-credentials returns no refresh token; ignore any refresh_token field
        expires_in = float(data.get("expires_in", 1800))
        self._expires_at = self._clock() + expires_in

    def header(self) -> str:
        if not self._fresh():
            self._acquire()
        return f"Bearer {self._access_token}"

    def invalidate(self) -> None:
        """Force a re-acquire on next header() — used after a 401 retry."""
        self._access_token = None
        self._expires_at = 0.0


def build_auth(
    *,
    instance_url: str,
    kind: str,
    client_id: str = "",
    client_secret: str = "",
    username: str = "",
    password: str = "",
    token_fetcher: Optional[TokenFetcher] = None,
):
    """Build an auth provider for the instance's grant.

    Supported kinds: 'client_credentials' (headless OAuth 2.0) and 'basic'.
    """
    if kind == "client_credentials" and client_id and client_secret:
        return ClientCredentialsAuth(
            instance_url, client_id, client_secret,
            token_fetcher=token_fetcher,
        )
    if kind == "basic" and username and password:
        return BasicAuth(username, password)
    raise AuthError("build_auth", detail="no usable client-credentials or basic credentials")


def _default_token_fetcher(token_url: str, params: dict) -> dict:
    import json
    import urllib.error
    import urllib.parse
    import urllib.request

    body = urllib.parse.urlencode(params).encode()
    req = urllib.request.Request(token_url, data=body, method="POST")
    req.add_header("Content-Type", "application/x-www-form-urlencoded")
    try:
        with urllib.request.urlopen(req, timeout=30, context=ssl_context()) as resp:  # noqa: S310 (trusted instance URL)
            return json.loads(resp.read().decode())
    except urllib.error.HTTPError as exc:
        # ServiceNow returns the OAuth error in the body (e.g. {"error":"invalid_client",
        # "error_description":"..."}). Surface status + a trimmed body so the cause is
        # visible, without leaking the request params (which carry the secret).
        detail = ""
        try:
            detail = exc.read().decode("utf-8", "replace")[:300]
        except Exception:
            pass
        raise RuntimeError(f"HTTP {exc.code}: {detail or exc.reason}") from None
