#!/usr/bin/env python3
"""Repository checks run by CI on every pull request and before a release.

Standard library only, so it runs anywhere with Python 3.10+:

    python3 scripts/ci_checks.py                  # PR checks
    python3 scripts/ci_checks.py --release v0.2.3 # PR checks + release checks
    python3 scripts/ci_checks.py --notes 0.2.3    # print that CHANGELOG section

Each check prints what it found; the script exits 1 if any check failed.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# Icons the Kiro Crew dashboard's vendored lucide-react shim actually exports.
# A named import outside this list builds fine but throws at runtime.
LUCIDE_ALLOWLIST = {
    "AlertTriangle", "ArrowLeft", "ArrowRight", "ArrowUp", "Bell", "Bot", "Brain",
    "Building2", "Calendar", "Check", "ChevronRight", "Clock", "Code", "Download",
    "ExternalLink", "Gamepad2", "Heart", "Home", "Loader2", "Menu", "MessageSquare",
    "Moon", "Package", "Plug", "Plus", "Power", "RefreshCw", "Rocket", "Search",
    "Settings", "Shield", "Sparkles", "Star", "Sun", "Tag", "Trash2", "Users",
    "Wand2", "Waves", "X", "Zap",
}

# Machine-specific paths that must never be committed.
MACHINE_PATH = re.compile(r"/Users/[A-Za-z0-9._-]+/|/Applications/KiroCrew|[A-Za-z]:\\Users\\")
# Files that may legitimately contain fake machine paths.
MACHINE_PATH_EXEMPT = re.compile(r"(^|/)test_[^/]*\.py$|^ui/dist/|^scripts/ci_checks\.py$")
# Files that must never be tracked.
FORBIDDEN_FILES = re.compile(r"(^|/)(secrets\.json|config\.json|[^/]*\.local\.json|\.env)$")
TEXT_SUFFIXES = {".py", ".json", ".md", ".js", ".mjs", ".ts", ".tsx", ".xml", ".yml", ".yaml", ".txt", ".html", ".css", ".sh", ""}

failures: list[str] = []


def fail(msg: str) -> None:
    failures.append(msg)
    print(f"  FAIL  {msg}")


def ok(msg: str) -> None:
    print(f"  ok    {msg}")


def tracked_files() -> list[str]:
    out = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True)
    return [line for line in out.stdout.splitlines() if line]


def load_json(rel: str):
    try:
        return json.loads((ROOT / rel).read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        fail(f"{rel} does not parse: {exc}")
        return None


def check_json() -> dict:
    print("JSON files parse")
    data = {}
    for rel in ["app.json", "app-registry.json", *sorted(str(p.relative_to(ROOT)) for p in (ROOT / "agents").glob("*.json"))]:
        value = load_json(rel)
        if value is not None:
            data[rel] = value
    if not failures:
        ok(f"{len(data)} files")
    return data


def check_portable_launch(data: dict) -> None:
    print("MCP launch specs and resources are portable")
    before = len(failures)
    for rel, spec in data.items():
        if rel == "app-registry.json" or not isinstance(spec, dict):
            continue
        for name, server in (spec.get("mcpServers") or {}).items():
            cmd = server.get("command", "")
            if cmd not in ("python3", "python"):
                fail(f"{rel}: mcpServers.{name}.command must be bare python3, got {cmd!r}")
            for arg in server.get("args") or []:
                if arg.startswith("/") or re.match(r"^[A-Za-z]:[\\/]", arg) or arg.startswith("~"):
                    fail(f"{rel}: mcpServers.{name}.args must be relative, got {arg!r}")
        for res in spec.get("resources") or []:
            if isinstance(res, str) and res.startswith("file://") and not res.startswith("file://.kiro/"):
                fail(f"{rel}: resource must be relative (file://.kiro/...), got {res!r}")
    if len(failures) == before:
        ok("bare python3, relative script paths and steering resources")


def check_manifest(data: dict) -> None:
    print("app.json manifest rules")
    before = len(failures)
    app = data.get("app.json") or {}
    perms = app.get("permissions") or {}
    if app.get("crons") and perms.get("cron") is not True:
        fail('app.json declares crons but permissions.cron is not true')
    declared = set(perms.get("mcpTools") or [])
    for rel, spec in data.items():
        if not rel.startswith("agents/"):
            continue
        for tool in spec.get("allowedTools") or []:
            if tool.startswith("@kirocrew-core/"):
                name = tool.split("/", 1)[1]
                if name not in declared:
                    fail(f"{rel} grants {tool} but app.json permissions.mcpTools does not declare {name!r} "
                         "(Kiro Crew will withhold it)")
    if len(failures) == before:
        ok("crons permission and every granted Kiro Crew tool is declared")


def check_tracked(files: list[str]) -> None:
    print("No secrets or machine paths in tracked files")
    before = len(failures)
    for rel in files:
        if FORBIDDEN_FILES.search(rel):
            fail(f"{rel} must not be tracked")
    for rel in files:
        path = ROOT / rel
        if MACHINE_PATH_EXEMPT.search(rel) or path.suffix not in TEXT_SUFFIXES or not path.is_file():
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError):
            continue
        for n, line in enumerate(text.splitlines(), 1):
            if MACHINE_PATH.search(line):
                fail(f"{rel}:{n}: machine-specific path: {line.strip()[:100]}")
    if len(failures) == before:
        ok(f"{len(files)} files scanned")


def check_lucide() -> None:
    print("lucide-react imports stay inside the dashboard allowlist")
    before = len(failures)
    named = re.compile(r"import\s*\{([^}]*)\}\s*from\s*['\"]lucide-react['\"]")
    targets = sorted((ROOT / "ui" / "src").rglob("*.ts*")) + [ROOT / "ui" / "dist" / "index.mjs"]
    for path in targets:
        if not path.is_file():
            continue
        for match in named.finditer(path.read_text(encoding="utf-8")):
            for part in match.group(1).split(","):
                name = part.strip().split(" as ")[0].strip()
                if name and name not in LUCIDE_ALLOWLIST:
                    fail(f"{path.relative_to(ROOT)} imports lucide icon {name!r}, which the dashboard does not export")
    if not (ROOT / "ui" / "dist" / "index.mjs").is_file():
        fail("ui/dist/index.mjs is missing (the app installs without a build step)")
    if len(failures) == before:
        ok("all icons allowed, bundle present")


def check_docs_and_steering() -> None:
    print("Docs and steering headers")
    before = len(failures)
    for path in sorted((ROOT / "docs").glob("*.md")):
        text = path.read_text(encoding="utf-8")
        if not re.match(r"<!--[\s\S]*?group:\s*\S[\s\S]*?order:\s*\d+[\s\S]*?-->", text):
            fail(f"docs/{path.name}: needs a <!-- group: / order: --> header")
        if not re.search(r"^# \S", text, re.M):
            fail(f"docs/{path.name}: needs a '# Title' line")
    for path in sorted((ROOT / "steering").glob("*.md")):
        head = path.read_text(encoding="utf-8").split("---")
        front = head[1] if len(head) > 2 else ""
        if "inclusion:" not in front or "description:" not in front:
            fail(f"steering/{path.name}: frontmatter needs inclusion and description")
    if len(failures) == before:
        ok("docs and steering files well formed")


def check_version(data: dict, release: str | None) -> None:
    print("Version consistency")
    before = len(failures)
    version = str((data.get("app.json") or {}).get("version") or "")
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        fail(f"app.json version {version!r} is not MAJOR.MINOR.PATCH")
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    badge = re.search(r"badge/version-([0-9.]+)-", readme)
    if not badge or badge.group(1) != version:
        fail(f"README version badge ({badge.group(1) if badge else 'missing'}) does not match app.json ({version})")
    if release is not None:
        tag = release.lstrip("vV")
        if tag != version:
            fail(f"release {release} does not match app.json version {version}")
        if changelog_section(version) is None:
            fail(f"CHANGELOG.md has no '## [{version}]' section")
    if len(failures) == before:
        ok(f"version {version}" + (" ready to release" if release else ""))


def changelog_section(version: str) -> str | None:
    text = (ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
    match = re.search(rf"^## \[{re.escape(version)}\][^\n]*\n(.*?)(?=^## \[|^\[[^\]]+\]:|\Z)", text, re.M | re.S)
    return match.group(1).strip() if match else None


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--release", metavar="TAG", help="also check that TAG (e.g. v0.2.3) is releasable")
    parser.add_argument("--notes", metavar="VERSION", help="print the CHANGELOG section for VERSION and exit")
    args = parser.parse_args()

    if args.notes:
        section = changelog_section(args.notes.lstrip("vV"))
        if section is None:
            print(f"No CHANGELOG section for {args.notes}", file=sys.stderr)
            return 1
        print(section)
        return 0

    data = check_json()
    check_portable_launch(data)
    check_manifest(data)
    check_tracked(tracked_files())
    check_lucide()
    check_docs_and_steering()
    check_version(data, args.release)

    print()
    if failures:
        print(f"{len(failures)} check(s) failed.")
        return 1
    print("All checks passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
