# Vendored wheels (offline-first install)

The Datamaker SDK is **`datamaker-py`** from
<https://github.com/automators-com/datamaker-py>. It is **not published to
PyPI**, so a plain `pip install datamaker-py` fails. Import name: `datamaker`.
Requires Python **>= 3.11**.

Runtime dependencies (from its `pyproject.toml`, v0.7.0): `python-dotenv`,
`requests`, `ruff`, `tool` — plus requests' transitive deps (`certifi`,
`urllib3`, `idna`, `charset-normalizer`).

Drop the SDK wheel **and all dependency wheels** here so the app installs with
no network. The bootstrap then runs, conceptually:

```
pip install --no-index --find-links resources/vendor datamaker-py
```

## Populate (run on a machine WITH network access)

### Same platform as the target (simplest)

`pip wheel` builds the SDK from the repo **and** downloads every dependency as a
wheel in one step:

```bash
pip wheel "git+https://github.com/automators-com/datamaker-py.git@v0.7.0" \
  -w resources/vendor
```

You should end up with `datamaker_py-0.7.0-*.whl` plus wheels for requests,
python-dotenv, ruff, tool, certifi, urllib3, idna, charset-normalizer.

### Cross-platform (e.g. build on macOS, ship to Windows)

`ruff` ships platform-specific wheels, so fetch deps for the **target**
platform/python explicitly and build the pure-Python SDK separately:

```bash
# 1. Build the (pure-Python) SDK wheel — platform independent.
pip wheel "git+https://github.com/automators-com/datamaker-py.git@v0.7.0" \
  --no-deps -w resources/vendor

# 2. Download dependency wheels for the target (Windows + Python 3.12 shown).
pip download python-dotenv requests ruff tool \
  --dest resources/vendor \
  --only-binary=:all: \
  --platform win_amd64 \
  --python-version 3.12 \
  --implementation cp
```

> Match `--python-version` to the bundled runtime fetched by
> `scripts/fetch-python.mjs` (it now selects CPython 3.12 by default). Repeat
> step 2 per target, e.g. `--platform macosx_11_0_arm64`.

Package name, import name, and the online fallback source live in
`shared/datamaker.config.ts`.

## No wheels here?

The app falls back to an **online** install from the GitHub repo
(`git+https://github.com/automators-com/datamaker-py.git`), which needs network
+ `git` and respects `HTTP_PROXY`/`HTTPS_PROXY`/`NO_PROXY`. On air-gapped VMs,
vendor the wheels above instead.
