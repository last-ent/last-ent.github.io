# AGENTS.md — last-ent.github.io

Universal rules live in the global `~/.config/opencode/AGENTS.md`. This file
holds only this repo's facts.

## Project Ops
- **Test command:** `make build` (Nikola build must succeed)
- **Source branch:** `src` — all hand edits land here; commit + push.
- **Default / deploy branch:** `master` — generated output tree
  (`GITHUB_DEPLOY_BRANCH` in `conf.py`), never hand-edited.

## Deploy rule (site deploys ship BOTH branches)

Every change that affects the published site — above all a rebuilt bundle
under `files/` (e.g. collator) — is not done until **both** are pushed:

1. Commit + push the source change on `src`
   (`GIT_TERMINAL_PROMPT=0 GIT_ASKPASS=echo git push origin src`).
2. Deploy: `make deploy` (`nikola github_deploy` → ghp-import to `master`),
   then verify `origin/master` carries the new output
   (`git fetch origin`, `git ls-tree origin/master <path>`).

Pushing `src` alone does **not** put anything live. The global
"never push the Default branch" spec rule does not apply here: for this
repo `master` is the deploy target, and the only way onto it is
`make deploy` from a committed `src`.

## Solchess subproject bundles: always deploy, test live only

- Bundles under `files/` (`grader/`, `curator/`, `collator/`, `endgame/`,
  `solchess/`, …) are built in the sibling solchess repo
  (`~/Documents/Code/solchess`, or a `solchess-spec-*` worktree) and
  replicated here. They are tested **only** on the live site
  (`https://last-ent.com/<name>/`); `make build` / local preview is a gate,
  never verification.
- Whenever a bundle is rebuilt or replicated here, deploy in the same pass
  per the Deploy rule above (commit + push `src`, `make deploy`, verify
  `origin/master` and the live URL). A bundle change committed here but
  not deployed is unfinished work.
- No exceptions by default: skip live deployment/testing only when the
  user explicitly says otherwise (e.g. "don't deploy", "local only").
