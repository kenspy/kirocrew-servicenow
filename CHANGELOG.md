# Changelog

All notable changes to the ServiceNow app are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.2] - 2026-12-01

### Added
- **Browser-first developer and tester** — both agents use the Kiro Crew Browser panel first (live, recorded replay), with the Playwright lane kept as a fallback. The developer builds through the UI when asked and checks instance permissions before any browser write.
- **Dev-test loop (preview)** — `HAND-OFF` and `RESULT: PASS|FAIL` formats; the architect or assistant coordinates up to 3 rounds, one browser agent at a time; the tester ends impersonation before returning.

### Fixed
- **Portable agent launch paths** — agent files no longer carry a machine-specific interpreter or user path; they are resolved to the real install at app load (works for any user and OS).
- **Client secret redaction** — token errors never echo the client secret.
- **Tests no longer write into the real browser-session registry**; stale test expectations updated.

### Changed
- README: Windows is marked experimental; added agent collaboration, platform support and update notes.
- Removed machine-specific paths from `AGENTS.md`; the portability backlog is now a short resolved note.

## [0.2.1] - 2026-12-01

### Added
- **Update source** — `app-registry.json` lets Kiro Crew track this repository as an App Store registry and prompt when a newer version is published.
- **Agent collaboration** — specialist agents can call sibling agents via `spawn_run` when another lane's expertise is needed.
- **In-app docs** — the header support menu's **Docs** item opens a two-pane modal (left-nav list of how-tos + rendered markdown) served from a repo-root `docs/` folder via `GET /docs` and `GET /docs/{slug}`. The left nav is a grouped **accordion**: docs carry `group` + `order` frontmatter and the backend returns them grouped and ordered. Seeded with a *Getting started* group (Instances, Agents, Active Sessions, Saved Sessions, Activity log) and an *Instance* group (Connection, Impersonator, Settings) walking through each dashboard card and the instance editor's tabs.
- **Support menu** (ported into source) — a header support button with Docs/About, an About panel (description, author, repository, disclaimer) and a Version → changelog popup.

### Fixed
- **Instance status showed `AuthError` on every instance** when the host Python had an empty default trust store (common on macOS python.org / Homebrew builds): HTTPS verification failed with `CERTIFICATE_VERIFY_FAILED` before auth could even be tested. Outbound HTTPS calls (token exchange and Table API) now use `certifi`'s CA bundle when available, falling back to the system default. Certificate verification is never disabled.

## [0.2.0] - 2026-10-08

First tagged release.

### Added
- **Spec-driven development** — non-trivial changes are planned Requirements → Design → Tasks and approved before any code is written.
- **Scoped-record provisioner** — a server-side provisioner creates records in the correct application scope and update set, which the raw Table API cannot do on its own.
- **API lane + browser lane** — build changes through both the Table/scoped-record API and a real logged-in browser (Flow Designer, spoke wizards, UI-only steps).
- **Independent verification** — a tester lane confirms results via fast DOM reads and record API checks.
- **Per-instance CRUD permissions** and an **instance-tagged audit log** gating every write.
- **Architect official-docs lookup** — the architect can cite current ServiceNow docs via `web_search`/`web_fetch` when designing scoped-app architecture (#11).
- **GitHub dev workflow** — `.gitignore`, pre-push hook, `CONTRIBUTING`, and `AGENTS.md` repo conventions (#1, #6).

### Changed
- Renamed the `servicenow-developer` skill to `servicenow-development` (skill names the procedure, not the agent) (#7).
- Hover-reveal scrollbars on scrollable UI cards (#8).

### Fixed
- Serve saved-session media from all instances, not just the active one (#9).

### Licensing
- Dual-notice **Commons Clause + MIT** license added (#10).

[0.2.2]: https://github.com/kenspy/kirocrew-servicenow/releases/tag/v0.2.2
[0.2.1]: https://github.com/kenspy/kirocrew-servicenow/releases/tag/v0.2.1
[0.2.0]: https://github.com/kenspy/kirocrew-servicenow/releases/tag/v0.2.0
