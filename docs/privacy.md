---
title: Public-repository privacy
description: Rules for keeping secrets and personal financial data out of source control, builds, and shared artifacts.
---

## Public content

The repository describes general investment and retirement use cases. Documentation,
tests, fixtures, examples, screenshots, issue reports, and pull requests must use
invented data that cannot identify a real person or household.

Do not commit personal account identifiers, balances, holdings, transactions, dates of
birth, tax returns, benefit statements, provider credentials, personal goals, or account
exports. Removing a name from a real financial record does not make it synthetic.

## Local storage conventions

Prefer a private location outside the repository and its build context. The life-phase
planner supports explicit local JSON file downloads and loading; it does not autosave
financial data to browser storage or a server. Standalone growth and portfolio
worksheets remain in memory only.

Asset library & mixes also supports explicit local file downloads. Its
`asset-library.private.json` file contains asset research, source references,
historical observations, unfinished inputs, and portfolio-mix assumptions, but
not calculated reports. The same private-location guidance applies. Imports
validate the versioned structure, references and 2 MiB limit, with at most
200 assets and 20 mixes. Unlike life-phase imports, a library import replaces
the open research workspace only after explicit confirmation. Cancel preserves
the open library. The workspace performs no external data refresh, provider
requests, browser-storage writes or automatic saves.

**Save active plan** requests an unencrypted download containing the active plan's
inputs, disabled assumptions, and strategy variants, but not calculated reports.
The generic filename `life-phase-plan.private.json` avoids exposing account or plan
names in the suggested filename; the file contents are still sensitive.
Your browser controls the final download location. Do not use a public repository
or shared/synced folder unless you understand and accept who can access it.

Loading reads only a file you select, in the browser. It does not upload data, change
the original file, or overwrite an open plan. The loader checks the supported format
and version, nested draft structure, and a 2 MiB size limit. It preserves unfinished
financial inputs for later editing. File contents and paths are not logged or
included in error messages. Loading is not a tax or financial validation.

There is no automatic backup or recovery. Save each plan separately and save again
after edits. Reloading clears the in-memory financial drafts; to recover saved work,
load your private file and recalculate. To remove saved data, delete the downloaded
files and any copies, backups, recycle-bin entries, or synced versions yourself.
The app cannot delete files from your disk or control your browser's download history.

If local working files must be kept in the workspace, `.local/` is the designated
ignored scratch directory. For example:

```text
.local/
  imports/
  scenarios/
  exports/
  notes/
```

These are conventions, not pre-created directories or an implemented storage API.
The ignore rules also cover `local-data/`, `personal-data/`, `private-data/`, files
named `*.private.*` or `*.personal.*`, and common local database formats and journals.
Ordinary JSON and CSV files are deliberately not ignored globally so synthetic
fixtures can be reviewed and committed.

Do not place real data in `src/`, `public/`, fixtures, or documentation. Vite can ship
imported source data and public assets even when Git ignores them. Ignored directories
are not encrypted, access-controlled, or automatically excluded from every hosting,
backup, development-server, editor, or AI tool.

Review an AI tool's file-access behavior before opening personal files in the workspace.
An ignored file is not automatically excluded from an assistant's context.

## Environment files and secrets

Only the root `.env.example` is intended for source control. It contains explanations
and, when needed, fake placeholders only. `.env`, `.env.*`, `*.env`, `.envrc`, and
local environment directories are ignored, including nested environment files.

Keep credentials in a secret manager or a future server-side environment. Never put
secrets in `VITE_*` variables: Vite exposes these to browser clients. An ignored
environment file does not make its bundled values private. Keep the committed
`.npmrc` free of registry authentication tokens.

Common key containers, `secrets/`, `.secrets/`, browser authentication state, HAR
recordings, and generated test reports are ignored. A secret under an arbitrary
filename can still be committed; file patterns are not content scanning.

## Before publishing

1. Use synthetic data in all examples and captures.
2. Review the staged file list and diff locally.
3. Confirm private paths are ignored with `git check-ignore -v -- .local/example.json`.
4. Run `npm run test:privacy` to check the ignore policy.
5. Review generated build and deployment inputs separately from the Git diff.
6. Enable GitHub secret scanning and push protection where available.

Secret scanning and push protection are recommendations, not configured by this change.
They do not reliably detect personal financial information.

Git ignore rules do not affect already tracked files and can be bypassed with a
force-add. If a credential is exposed, revoke or rotate it immediately. Removing a file
in a later commit does not remove it from history, forks, caches, or downloaded artifacts.
Coordinate any history cleanup separately rather than assuming the ignore file repairs it.

## Future application privacy requirements

- Revisit encryption, access control, and retention before adding browser-storage or hosted persistence.
- Define migration, backup, and recovery behavior before adding automatic saves or revision history.
- Keep personal values out of URLs, analytics, console logs, errors, and shared links.
- Require explicit approval before sending selected scenario data to an AI provider.
- Send the minimum necessary data and explain what leaves the device.
- Review provider retention and training terms before enabling AI features.
- Keep provider credentials server-side; do not add browser API keys as a shortcut.

Browser-local storage is not a security guarantee. Same-origin scripts and people with
access to the browser profile may be able to read it. Encryption and access-control
requirements must follow an explicit threat model, not an assumption that local means safe.
