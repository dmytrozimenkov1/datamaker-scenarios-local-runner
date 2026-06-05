# Datamaker Local Python Runner

A standalone desktop app — a lightweight local Python IDE for developing and
running Datamaker scenarios. Python runs entirely on the client machine using a
**bundled, self-contained runtime** ([python-build-standalone]). No Docker, no
WSL, no system Python required.

[python-build-standalone]: https://github.com/astral-sh/python-build-standalone

---

## Handoff status (read this first)

This section is the source of truth for anyone (human or agent) picking up the
work.

**Branches**
- `main` — working v1: app shell, Monaco editor, runtime bootstrap, embedded
  terminal, run + live output (Milestones 1–5).
- `dev` — current working branch. Adds IDE features on top of v1: **file
  explorer** (with file ops), **editor tabs** (drag-to-reorder), **same-file
  go-to-definition** (Cmd/Ctrl+click), **autocomplete** (keywords/builtins +
  same-file symbols), **multiple terminals** (add/close/switch), and a native
  **application menu** (restores clipboard shortcuts in inputs).

**What works end-to-end (verified on macOS arm64, Node 26):**
- First-run bootstrap creates a venv from the bundled CPython 3.12 runtime and
  installs the Datamaker SDK.
- Editor with tabs, dirty tracking, multi-file models (undo/cursor preserved per
  file), Cmd+click go-to-definition within a file.
- File explorer: tree, open on click, New File/Folder, Rename (inline), Delete,
  live refresh via a filesystem watcher.
- Embedded terminal (xterm + node-pty) running inside the venv.
- Run button / Cmd+Enter: save → run with venv interpreter → stream
  stdout/stderr → Output panel with status + exit code; Stop works.

**Not done yet**
- **Milestone 6 — packaging** (electron-builder). Config is wired
  (`electron-builder.yml`) but never exercised. Next planned step.
- **Offline wheels**: `resources/vendor/` is empty, so the SDK installs from
  GitHub (online). For the air-gapped enterprise target, vendor wheels (see
  `resources/vendor/README.md`).
- Cross-file / accurate go-to-definition (would need a Python language server).

**Verify after any change**
```bash
npm run typecheck            # tsc over renderer + main/preload/scripts
npm run dev                  # launch (Vite + Electron, hot-reloads)
```

---

## The Datamaker SDK — important facts

The SDK is **`datamaker-py`** (<https://github.com/automators-com/datamaker-py>),
import name **`datamaker`**, requires **Python ≥ 3.11**. Key gotcha: **it is NOT
on PyPI** (the public PyPI `datamaker` is an unrelated CSV generator), so
`pip install datamaker-py` fails with "No matching distribution".

Install paths the app uses (see `electron/python/bootstrap.ts` +
`shared/datamaker.config.ts`):
1. **Offline-first** — `pip install --no-index --find-links resources/vendor
   datamaker-py` if wheels are vendored.
2. **Online fallback** — `pip install
   git+https://github.com/automators-com/datamaker-py.git` (needs network + git;
   proxy-aware). This is what currently runs in dev.

Runtime deps of the SDK: `python-dotenv`, `requests`, `ruff`, `tool`.

---

## Gotchas already solved (don't re-discover these)

- **Runtime fetch** (`scripts/fetch-python.mjs`): resolves the CPython URL from
  **uv's manifest** on `raw.githubusercontent.com`, NOT the GitHub releases API.
  Reason: `api.github.com` returns huge JSON that gets **truncated** on some
  corporate networks ("Unterminated string in JSON"). It targets **3.12** by
  default (the SDK needs ≥3.11; a naive "latest" pick landed on 3.10). Pinned
  release URLs are a fallback. Override with `--py 3.13` / `--target win-x64`.
- **Stale venv self-heal** (`bootstrap.ts`): if an existing venv's Python is
  < 3.11 it is deleted and rebuilt. Also single-flighted to avoid React
  StrictMode double-runs racing two installs (caused `File exists: venv`).
- **Native rebuild on Node ≥ 24/26** (`scripts/rebuild.mjs`): the
  `electron-rebuild` CLI crashes (`require is not defined in ES module scope`
  via yargs). We call `@electron/rebuild`'s **programmatic API** instead.
  `npm run rebuild` and `postinstall` both use it.
- **Terminal `posix_spawnp failed`**: usually node-pty not rebuilt for Electron
  (`npm run rebuild`) or a bad shell path. Shell selection in
  `electron/python/shell.ts` now verifies the binary exists (zsh→bash→sh).

---

## Architecture

```
electron/                 Main process
  main.ts                   window, secure webPreferences, dev/prod load
  menu.ts                   application menu (Edit roles -> clipboard works)
  ipc.ts                    all IPC handlers + workspace fs.watch -> fs:changed
  paths.ts                  cross-platform path resolution (dev vs packaged)
  proc.ts                   streaming child-process helper + venv-aware env
  workspace.ts              per-user workspace bootstrap (main.py, requirements)
  fs-explorer.ts            tree build + create/rename/delete (path-guarded)
  python/
    bootstrap.ts            venv + offline-first SDK install + verify (idempotent)
    runner.ts               run a script, stream stdout/stderr, stop
    pty.ts                  multi-session terminals by id (node-pty), venv PATH
    shell.ts                per-platform shell selection (existence-checked)
preload/preload.ts        typed contextBridge API (window.api.*)
shared/
  ipc.ts                    IPC channel names + payload types (shared M<->R)
  datamaker.config.ts       SDK package/import name + online install source
src/                      React renderer
  App.tsx                   state hub: open files, tabs, run, layout
  components/
    Toolbar.tsx             New/Open/Save/Run/Stop
    CodeEditor.tsx          raw Monaco, one model per file, suggestions, shortcuts
    Tabs.tsx                editor tabs (select/close/drag-reorder)
    FileTree.tsx            explorer tree + context menu + inline rename
    OutputPane.tsx          stdout/stderr + status + exit code
    terminal/
      TerminalDock.tsx      multi-terminal sessions (add/close/switch)
      TerminalView.tsx      one xterm.js view bound to one PTY id
    BootstrapModal.tsx      first-run setup progress UI
  editor/
    python-language.ts      Monaco definition + completion providers
    python-symbols.ts       same-file symbol scan (defs/classes/vars)
  monaco-setup.ts           Monaco worker env (bundled, offline/CSP-safe)

  Leftover empty stubs (env can't delete; remove manually):
  components/EditorPane.tsx, components/TerminalPane.tsx, python-definitions.ts
scripts/
  fetch-python.mjs          download the bundled runtime (uv manifest + pins)
  fetch-uv.mjs              optional: download the uv binary
  rebuild.mjs               rebuild node-pty for Electron (API, not CLI)
  postinstall.mjs           runs rebuild.mjs after npm install (non-fatal)
resources/
  python/                   bundled runtime (fetched, git-ignored)
  vendor/                   Datamaker SDK + deps as .whl (offline; empty for now)
  bin/                      optional uv binary (fetched, git-ignored)
```

Per-user workspace (created under Electron `userData`):
```
<userData>/workspace/        # macOS: ~/Library/Application Support/datamaker-local-runner/workspace
├── main.py                  # default: print("Hello World")
├── requirements.txt
└── venv/                    # auto-created on first launch (CPython 3.12)
```

### Key decisions
- Bundled runtime, not the python.org "embeddable" zip (that one has broken
  venv/pip). Interpreter path resolved at runtime (dev vs packaged, `python.exe`
  vs `bin/python3`).
- Electron security: `contextIsolation: true`, `nodeIntegration: false`,
  `sandbox: true`. Renderer touches files/Python/PTY only via the preload
  bridge. No Node APIs in React.
- Streaming, not buffering: script output streams via `spawn`.
- Monaco is driven directly (`monaco.editor.create`), using the locally bundled
  `monaco-editor` (no CDN) for offline + CSP compliance. (`@monaco-editor/react`
  is no longer used and can be removed from package.json.
  `src/components/EditorPane.tsx` is a leftover empty stub — safe to delete.)

---

## Getting started (development)

Prereqs: Node 18+ (works on 26) and Xcode Command Line Tools / build tools for
node-pty.

```bash
npm install                  # postinstall rebuilds node-pty for Electron
npm run fetch:python         # download CPython 3.12 for THIS machine
npm run fetch:uv             # optional but recommended (fast installs)
npm run rebuild              # if the terminal errors with posix_spawnp / ABI
npm run dev                  # launch
```

Cross-target runtime (dev on macOS, package for Windows):
```bash
node scripts/fetch-python.mjs --target win-x64
node scripts/fetch-uv.mjs     --target win-x64
```

The SDK package/import names and the online install source live in
`shared/datamaker.config.ts`.

---

## Feature notes for contributors

- **Tabs/editor**: each open file is keyed by its disk path (or `untitled:N`).
  `App.tsx` keeps current/last-saved text in refs (`contents`, `saved`) to avoid
  re-rendering on every keystroke; `dirty` flips drive tab dots. `CodeEditor`
  reconciles one Monaco model per key and swaps the active model on tab change.
- **Go-to-definition** (`python-definitions.ts`): heuristic scan for `def`,
  `class`, assignments, `for`/`as`/`import` targets in the current file. No
  scope/flow analysis, no cross-file. Upgrade path: Pyright/pylsp over LSP via
  `monaco-languageclient`.
- **Explorer** (`FileTree.tsx` + `electron/fs-explorer.ts`): all ops are
  constrained to the workspace (`resolveInWorkspace`). A recursive `fs.watch`
  emits `fs:changed` (debounced) so the tree refreshes live.

## Acceptance test
```python
from datamaker import DataMaker
dm = DataMaker(base_url="https://your-datamaker-instance/api")
```
```python
print("Hello from Python")   # Output -> stdout, exit code 0, status done
```

## Out of scope (do not build)
Datamaker API integration, auth, job polling, remote/cloud execution, scenario
sync, template/connection download, execution-history sync, multi-user, and a
package-management UI. Extra deps are installed manually via the embedded
terminal.
