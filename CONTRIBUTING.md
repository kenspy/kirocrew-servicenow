# Contributing

This repo is private and uses a **feature-branch → PR → review → merge** workflow.
`main` is protected by convention and a local pre-push hook (server-side branch
protection needs GitHub Pro on a private repo, so we enforce it locally).

## One-time setup (per clone)

Activate the tracked git hooks:

```bash
git config core.hooksPath .githooks
```

This installs a `pre-push` hook that **rejects direct pushes to `main`**.
(`core.hooksPath` is a local setting, so every fresh clone must run this once.)

## Making a change

```bash
# 1. Branch off main
git switch main && git pull
git switch -c feat/short-description      # feat/ fix/ docs/ chore/ refactor/

# 2. Commit your work
git add -A
git commit -m "feat: describe the change"

# 3. Push the feature branch
git push -u origin feat/short-description

# 4. Open a PR against main
gh pr create --base main --fill
```

## Branch naming

| Prefix      | Use for                          |
|-------------|----------------------------------|
| `feat/`     | new functionality                |
| `fix/`      | bug fixes                        |
| `docs/`     | documentation only               |
| `chore/`    | tooling, deps, housekeeping      |
| `refactor/` | internal change, no behavior diff|

## Rules

- **Never push directly to `main`** — the pre-push hook blocks it. Open a PR.
- Baseline/initial commits to `main` are made by the maintainer via GitHub Desktop.
- Keep PRs focused; one logical change per PR.
- Emergency bypass (discouraged): `git push --no-verify`.

## Reviewing & merging

- The maintainer reviews and merges PRs (solo-dev: self-review is fine).
- Prefer **Squash and merge** to keep `main` history linear.
- Delete the branch after merge.
