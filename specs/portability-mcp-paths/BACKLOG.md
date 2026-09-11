# Backlog: portable MCP launch paths (pre-distribution blocker)

Status: DEFERRED — app works for the author's own machine; this blocks sharing / public release.
Last confirmed: 2026-09-11 (KiroCrew 0.6.0).

## Problem

`mcpServers.core` in `app.json` + all 8 agent configs hardcodes TWO machine-specific
absolute paths that will not work for another user or on Windows:

1. **`command`** = `/Applications/KiroCrew.app/Contents/Resources/backend-dist/kirocrew-backend-arm64/bin/python3.12`
   - REQUIRED, not cosmetic: this is the only CA-equipped (certifi) interpreter.
   - CONFIRMED by test on 0.6.0: bare `python3` resolves PATH-first to
     `/usr/local/bin/python3` (python.org build, no certifi/CA store) and the token
     TLS handshake dies with `AuthError: token_client_credentials: URLError`.
     `sn_whoami` still succeeds because it reads config and makes no outbound call,
     which masks the failure.
   - The host's `resolve_stdio_command` (apps/interpreter.py) is supposed to rewrite a
     bare `python3` -> the gateway's own CA-equipped `sys.executable`, but it does NOT
     apply to this app's spec at live launch (empirically). So bare `python3` is unsafe.
   - The path is also KiroCrew-version- and arch-specific (`kirocrew-backend-arm64`),
     so it can break on an app-bundle upgrade that moves the interpreter, and is wrong
     on x64 / Windows.

2. **`args[0]`** = `/Users/markensongilles/.kiro/crew/apps/servicenow/backend/mcp_tools/server.py`
   - The `-m backend.mcp_tools.server` module form is a documented `ModuleNotFoundError`
     for an INSTALLED (non-builtin) app: the gateway does not put the app root on the
     child cwd/PYTHONPATH, so the import fails. `server.py` self-bootstraps `sys.path`
     once launched, but it still needs an absolute path to be FOUND.
   - There is no manifest-level fix: `resolve_stdio_command` rewrites only `command`,
     never `args`; there is no `${appRoot}` token; there is no install-time arg rewrite;
     and a literal `~` is NOT expanded (stdio spawn is execve-style, no shell).

## Why it's genuinely hard

The app ALWAYS lives at `app_dir(name)` = `config_dir()/apps/<name>` where
`config_dir()` = `KIROCREW_HOME` (if valid) else `Path.home()/.kiro/crew`
(`Path.home()` = `$HOME` on POSIX, `%USERPROFILE%` on Windows). So the path is
deterministically `home + fixed suffix` — derivable — BUT nothing derives it at
launch: the manifest is static JSON, and none of the host's rewrite paths touch `args`.

## Proposed fix (not yet built)

`backend.hooks.onInstall` (or `onEnable`) hook — the one place the host's own
`app_dir("servicenow")` is callable — resolves BOTH paths per-machine at install time
and writes them into the effective launch spec:
- interpreter: the gateway's own CA-equipped `sys.executable` (resolve via the host,
  cross-platform), and
- server.py: `app_dir("servicenow")/backend/mcp_tools/server.py`.

Open questions for the future session:
- Does 0.6.0 expose an install-time manifest-rewrite surface, or must the hook write
  a separate resolved config the launcher reads?
- Confirm the interpreter the hook picks actually carries certifi on every platform
  (the whole point — a portable bare name reintroduces the CA-less failure).
- Verify on Windows (`python.exe`, `%USERPROFILE%`) and x64 (`kirocrew-backend-x64`).

## What NOT to do (learned this session)

- Do NOT flip `command` to bare `python3` / `python3.12` — reproduces the URLError.
- Do NOT put a `~` path in `args`.
- Do NOT blame the sandbox for the URLError — an un-sandboxed shell probe passing only
  means it used a CA-equipped interpreter; the sandbox was never the cause.
