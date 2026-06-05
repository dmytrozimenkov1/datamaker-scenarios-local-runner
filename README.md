# Datamaker Local Python Runner

A standalone desktop app — a lightweight local Python IDE for developing and
running Datamaker scenarios. Python runs entirely on the client machine using a
**bundled, self-contained runtime** ([python-build-standalone]). No Docker, no
WSL, no system Python required.

> Status: **Milestones 1–5 scaffolded** (app shell, editor, runtime bootstrap,
> terminal, run + output). Milestone 6 (packaging) is wired but not yet
> exercised. See [Verifying](#verifying-each-milestone).

[python-build-standalone]: https://github.com/astral-sh/python-build-standalone

## Architecture

```
electron/        Main process: window, IPC, python/venv/pty management
  paths.ts         Cross-platform path resolution (dev vs packaged, win vs *nix)
  proc.ts          Streaming child-process helper + venv-aware env
  workspace.ts     Per-user workspace bootstrap (main.py, requirements.txt)
  ipc.ts           Typed IPC handlers
  python/
    bootstrap.ts   First-run venv + offline-first SDK install + verify
    runner.ts      Run a script, stream stdout/stderr live, stop
    pty.ts         Embedded terminal backed by node-pty
    shell.ts       Per-platform shell selection
preload/         Typed contextBridge bridge over IPC (no Node in renderer)
shared/          IPC channel + payload types shared by main & preload
src/             React renderer (Monaco editor, xterm terminal, output panel)
scripts/         Build-time runtime/uv fetchers, native rebuild
resources/
  python/          Bundled runtime (fetched, git-ignored)
  vendor/          Datamaker SDK + deps as .whl (offline-first)
  bin/             Optional uv binary (fetched, git-ignored)
```

At runtime the app creates a per-user workspace under Electron `userData`:

```
<userData>/workspace/
├── main.py            # default: print("Hello World")
├── requirements.txt
└── venv/              # auto-created on first launch
```

### Key decisions

- **Bundled runtime**, not the python.org "embeddable" zip (that one has broken
  `venv`/`pip`). The interpreter path is resolved at runtime relative to the
  app's resources, handling dev vs. packaged and `python.exe` vs `bin/python3`.
- **Offline-first install**: on first run the venv is built and the SDK is
  installed from local wheels (`pip install --no-index --find-links vendor …`),
  falling back to an online install (proxy-aware) only if wheels are missing.
- **Electron security**: `contextIsolation: true`, `nodeIntegration: false`,
  `sandbox: true`. The renderer touches files / Python / the PTY only through
  the typed preload bridge.
- **Streaming, not buffering**: script `stdout`/`stderr` stream to the output
  panel in real time via `spawn` — never buffered until exit.

## Getting started (development)

Prerequisites: Node 18+ and platform build tools for native modules (node-pty).

```bash
npm install                      # installs deps; postinstall rebuilds node-pty
npm run fetch:python             # download the runtime for THIS machine
npm run fetch:uv                 # optional but recommended (fast installs)
npm run dev                      # launch the app (Vite + Electron)
```

Cross-target runtime fetch (e.g. develop on macOS, package for Windows):

```bash
node scripts/fetch-python.mjs --target win-x64
node scripts/fetch-uv.mjs     --target win-x64
```

Populate `resources/vendor/` with the Datamaker SDK wheels — see
`resources/vendor/README.md`. The package/import names live in
`shared/datamaker.config.ts` (defaults: `datamaker-py` / `datamaker`).

## Verifying each milestone

**Static checks (no GUI needed):**

```bash
npm run typecheck     # tsc over renderer + main/preload/scripts
npm run build         # typecheck + Vite build of renderer & electron bundles
```

**M1 — App shell:** `npm run dev` opens a window with a top toolbar
(New/Open/Save/Run), a Monaco editor filling the top, and a bottom dock with
**Output** and **Terminal** tabs.

**M2 — Editor:** New seeds `print("Hello World")`; Open/Save work via native
dialogs; the title shows a dirty dot (●) until saved; Run auto-saves first.

**M3 — Bootstrap:** On first launch a setup modal creates `venv/`, installs the
SDK from vendored wheels (or online fallback), then verifies
`python -c "import datamaker"`. It's idempotent — relaunch skips setup if the
venv already imports the SDK cleanly.

**M4 — Terminal:** The Terminal tab opens a shell **inside the venv**; `python`
and `pip` resolve to the venv. `pip install <pkg>` and
`pip install -r requirements.txt` land in the workspace venv only, never
globally.

**M5 — Run + Output:** Run (or Ctrl/Cmd+Enter) saves → executes with the venv
interpreter → streams stdout/stderr live. The Output panel shows stream text,
exit code, duration, and status (running / done / failed / stopped). Stop
terminates a running process.

## Acceptance test

```python
from datamaker import DataMaker
dm = DataMaker(base_url="https://your-datamaker-instance/api")
```

```python
print("Hello from Python")
# Output panel -> stdout: "Hello from Python", exit code: 0, status: done
```

## Out of scope

Datamaker API integration, auth, job polling, remote/cloud execution, scenario
sync, template/connection download, execution-history sync, multi-user, and a
package-management UI. Extra dependencies are installed manually via the
embedded terminal.
