# Contributing

Contributions are welcome. Every change goes through a pull request against
`main`; nobody pushes to `main` directly.

## One-time setup (per clone)

Activate the tracked git hooks:

```bash
git config core.hooksPath .githooks
```

This installs a `pre-push` hook that rejects direct pushes to `main`.
(`core.hooksPath` is a local setting, so every fresh clone must run this once.)

Contributors without write access fork the repository and open the pull request
from their fork.

## Making a change

```bash
# 1. Branch off main
git switch main && git pull
git switch -c feat/short-description      # feat/ fix/ docs/ chore/ refactor/

# 2. Check your work locally (the same checks CI runs)
python3 scripts/ci_checks.py
python3 -m pytest backend -q

# 3. Commit and push the branch
git add <files>
git commit -m "feat: describe the change"
git push -u origin feat/short-description

# 4. Open a PR against main
gh pr create --base main --fill
```

## Automated checks (CI)

Every pull request runs the **CI** workflow (`.github/workflows/ci.yml`). It must
pass before a PR is merged. It checks that:

- `app.json`, `app-registry.json` and every agent file parse.
- MCP servers are declared only in `app.json` (bare `python3`, script path
  relative to the app), agents refer to them as `@servicenow:<server>`, agent file
  resources use `file://{APP_ROOT}/...`, and cron scripts are relative to the app.
  Machine-specific paths break the app for every other user and OS.
- Every Kiro Crew tool an agent grants is declared in `app.json`
  `permissions.mcpTools` (otherwise Kiro Crew withholds it), and declared crons
  have `permissions.cron`.
- No tracked file contains a home-directory or app-bundle path, and no secrets
  or config files are tracked.
- UI code imports only lucide icons the Kiro Crew dashboard exports.
- Docs and steering files have their headers, and the README version badge
  matches `app.json`.
- The backend compiles and its tests pass. Browser tests that need Playwright are
  skipped when Playwright is not installed.

The workflow runs with a read-only token, so a pull request from a fork cannot
write to the repository.

## Releases

A merge to `main` is not a release. Releasing is a separate step done by the
maintainer:

1. In a PR, bump `version` in `app.json` and the README badge, and add a
   `## [x.y.z] - YYYY-MM-DD` section to `CHANGELOG.md`. Merge it.
2. Run **Actions > Release > Run workflow** with that version.

The **Release** workflow (`.github/workflows/release.yml`) runs every CI check,
confirms the version matches `app.json`, the CHANGELOG has its section and the
tag does not exist yet. Only then does it create the `vX.Y.Z` tag and the GitHub
release, using the CHANGELOG section as the notes. If any check fails, nothing is
published.

## Branch naming

| Prefix      | Use for                           |
|-------------|-----------------------------------|
| `feat/`     | new functionality                 |
| `fix/`      | bug fixes                         |
| `docs/`     | documentation only                |
| `chore/`    | tooling, deps, housekeeping       |
| `ci/`       | CI and release automation         |
| `refactor/` | internal change, no behavior diff |

## Rules

- Never push directly to `main`. Open a PR.
- Keep PRs focused: one logical change per PR.
- Never commit secrets, `config.json`, `secrets.json` or machine-specific paths.

## Reviewing and merging

- The maintainer reviews and merges PRs.
- Use **Squash and merge** to keep `main` history linear.
- Delete the branch after merge.
