# Deterministic CI baseline

Prepared for Node 24.12.0 using only built-in modules. No npm install, browser,
YouTube, advertisement, Recorder session or Human visual gate is required.

## Commands

Ordinary changes: `node tools/ci.mjs --base <full-base-commit-SHA>`.
Preview without executing checks: append `--plan`.
The comparison is `base...HEAD`; local uncommitted/untracked work is not a
substitute for a committed CI checkpoint. Tests selected from tracked files only.

The always-on set covers the package itself (two equal builds, manifest, file
list, forbidden text), READ-only/security, the fixed page extractor, the Replay
Control Plane, who may read the chat and how often (the Worker's checks and
ledger, and the acquisition owner), the shared image budget, the avatar switch,
settings, and the lifecycle of the renderer. Changed tests and reverse transitive literal
relative dependencies add affected fixtures. Established repo-root reads using
`readFileSync('tools/...')` or `readFileSync(path.join(root, 'tools/...'))`
also create dependency edges; filename labels and unused path construction do not.
A source/tool change without a
known test dependency is an error, not a silent skip. Browser-global/dynamic
dependencies are not completely modeled by the literal graph; inspect the plan
and explicitly use an integration checkpoint when coverage is uncertain.

Coherent integration/merge-ready/Phase-exit/RC checkpoint only:
`node tools/ci.mjs --integration`. This selects all tracked deterministic Node
tests and may generate disposable builds. It does not authorize real
browser or Recorder operations. Full-suite failures must be resolved before
claiming that checkpoint; the command itself is not release evidence.

Both modes syntax-check tracked JavaScript under src/popup/tools/test, parse
manifest/locales, make the whole package in memory (which checks manifest,
privileges, file list, module borders and forbidden text), and run the selected tests sequentially with a finite child-process timeout.

## Workflow and trust

`.github/workflows/deterministic.yml` uses the JSON subset of YAML so Node can
parse its actual configuration without adding a YAML dependency. It runs for
pull requests, for pushes to `main` and for pushes of version tags (`v*`), and
runs every test each time, because a merge or a release is a coherent checkpoint
and may remove files that no test maps to. A push to a working branch starts
nothing: open a pull request. Manual dispatch requires selecting the integration
input; without it there is no comparison base and the run fails explicitly.

`main` accepts changes only through a pull request whose `deterministic` check
passed. Renaming that job means changing the branch protection as well.

Actions are pinned to immutable revisions; checkout does not persist credentials.
The token has contents:read only. Event data passes through quoted environment
variables and the Node entrypoint accepts only a full hexadecimal commit SHA.
No secrets, install scripts, caches, deployment, artifact upload or publishing.
These guards are not a substitute for the exact-RC security surface audit.

## Do not run `node --test` without file names

Node then also executes the files in `test/fixtures/`. Three of them write their
captured results into `docs/` when they are run directly. `tools/ci.mjs` names
the test files and never does that.

## Tests removed with the page-side acquisition

The former page-side (MAIN world) acquisition, its diagnostics and its recorder
tools are no longer part of the product. The tests that matched the text of that
code, or drove it, were removed with it. What they protected is now checked by
behaviour: see `docs/product-integration/INTEGRATION-MAP.md`.
