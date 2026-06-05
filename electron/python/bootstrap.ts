import fs from 'node:fs';
import { runStreaming, envWithVenv } from '../proc.js';
import {
  bundledPython,
  venvPython,
  venvDir,
  venvBinDir,
  venvExists,
  vendorDir,
  hasVendoredWheels,
  hasUv,
  uvBinary,
  hasBundledPython,
  workspaceDir,
} from '../paths.js';
import { ensureWorkspace } from '../workspace.js';
import { DatamakerConfig } from '../../shared/datamaker.config.js';
import type { BootstrapProgress } from '../../shared/ipc.js';

type Emit = (p: BootstrapProgress) => void;

const emit = (
  onProgress: Emit,
  phase: BootstrapProgress['phase'],
  message: string,
  extra: Partial<BootstrapProgress> = {}
) => onProgress({ phase, message, done: false, ...extra });

/** Stream child output into progress logs. */
const logLine = (onProgress: Emit, phase: BootstrapProgress['phase'], message: string) =>
  (_s: 'stdout' | 'stderr', line: string) =>
    onProgress({ phase, message, log: line, done: false });

/**
 * Verify the SDK imports cleanly inside the venv.
 * Returns true on exit code 0.
 */
async function verifySdk(onProgress?: Emit): Promise<boolean> {
  if (!venvExists()) return false;
  const res = await runStreaming(
    venvPython(),
    ['-c', `import ${DatamakerConfig.importName}; print('ok')`],
    { env: envWithVenv(venvBinDir()), cwd: workspaceDir() },
    onProgress ? logLine(onProgress, 'verifying', 'Verifying SDK import...') : undefined
  );
  return res.code === 0 && res.stdout.includes('ok');
}

// datamaker-py declares requires-python >=3.11. Keep this in sync with the SDK.
const MIN_PYTHON: [number, number] = [3, 11];

/**
 * True if the existing venv's interpreter satisfies the SDK's minimum Python.
 * Used to detect a stale venv (e.g. one built from an older bundled runtime)
 * so we can rebuild it instead of failing the install.
 */
async function venvPythonVersionOk(): Promise<boolean> {
  if (!venvExists()) return false;
  const res = await runStreaming(
    venvPython(),
    ['-c', 'import sys; print("%d.%d" % sys.version_info[:2])'],
    { cwd: workspaceDir() }
  );
  const m = res.stdout.trim().match(/(\d+)\.(\d+)/);
  if (!m) return false;
  const [maj, min] = [Number(m[1]), Number(m[2])];
  return maj > MIN_PYTHON[0] || (maj === MIN_PYTHON[0] && min >= MIN_PYTHON[1]);
}

async function createVenv(onProgress: Emit): Promise<void> {
  emit(onProgress, 'creating-venv', 'Creating the workspace virtual environment...');
  // Always start from a clean directory — guards against a partial/leftover
  // venv (e.g. from an interrupted or concurrent run) causing "File exists".
  fs.rmSync(venvDir(), { recursive: true, force: true });
  if (hasUv()) {
    const res = await runStreaming(
      uvBinary(),
      ['venv', venvDir(), '--python', bundledPython()],
      { cwd: workspaceDir() },
      logLine(onProgress, 'creating-venv', 'Creating venv with uv...')
    );
    if (res.code !== 0) {
      throw new Error(`uv venv failed (exit ${res.code}). ${res.stderr.slice(-500)}`);
    }
    return;
  }
  const res = await runStreaming(
    bundledPython(),
    ['-m', 'venv', venvDir()],
    { cwd: workspaceDir() },
    logLine(onProgress, 'creating-venv', 'Creating venv with bundled python...')
  );
  if (res.code !== 0) {
    throw new Error(`python -m venv failed (exit ${res.code}). ${res.stderr.slice(-500)}`);
  }
}

async function installSdk(onProgress: Emit): Promise<void> {
  const pkg = DatamakerConfig.packageName;
  const offline = hasVendoredWheels();
  emit(
    onProgress,
    'installing-sdk',
    offline
      ? `Installing ${pkg} from vendored wheels (offline)...`
      : `Vendored wheels not found — installing ${pkg} from network...`
  );

  const onLog = logLine(onProgress, 'installing-sdk', `Installing ${pkg}...`);
  // Respect enterprise proxy settings on the online fallback path.
  const env = envWithVenv(venvBinDir());

  // Offline: install the distribution name from vendored wheels.
  // Online: the package isn't on PyPI, so install from the configured source
  // (GitHub repo by default), not from the distribution name.
  const target = offline ? pkg : DatamakerConfig.onlineInstallSpec;

  let res;
  if (hasUv()) {
    const args = ['pip', 'install', '--python', venvPython()];
    if (offline) args.push('--no-index', '--find-links', vendorDir());
    args.push(target);
    res = await runStreaming(uvBinary(), args, { cwd: workspaceDir(), env }, onLog);
  } else {
    const args = ['-m', 'pip', 'install'];
    if (offline) args.push('--no-index', '--find-links', vendorDir());
    args.push(target);
    res = await runStreaming(venvPython(), args, { cwd: workspaceDir(), env }, onLog);
  }

  if (res.code !== 0) {
    const hint = offline
      ? `Check that the ${pkg} wheel and all its dependency wheels are present in ${vendorDir()}.`
      : `Tried to install from "${target}". This package is not on PyPI — the online ` +
        `fallback needs network + git access (and HTTP_PROXY/HTTPS_PROXY/NO_PROXY if behind a proxy). ` +
        `For locked-down VMs, vendor wheels into ${vendorDir()} instead.`;
    throw new Error(`Installing ${pkg} failed (exit ${res.code}). ${hint}\n${res.stderr.slice(-800)}`);
  }
}

/**
 * Full first-run bootstrap. Idempotent: if the venv already exists and the SDK
 * imports cleanly, it short-circuits to 'ready'.
 */
let inFlight: Promise<void> | null = null;

export function bootstrap(onProgress: Emit): Promise<void> {
  // Guard against concurrent runs (e.g. React StrictMode invokes the setup
  // effect twice in dev, which previously raced two installs into one venv).
  if (inFlight) return inFlight;
  inFlight = runBootstrap(onProgress).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function runBootstrap(onProgress: Emit): Promise<void> {
  try {
    emit(onProgress, 'checking', 'Checking workspace and runtime...');

    if (!hasBundledPython()) {
      throw new Error(
        'Bundled Python runtime not found. Run `npm run fetch:python` before launching, ' +
          'or rebuild the installer so resources/python is populated.'
      );
    }

    emit(onProgress, 'creating-workspace', 'Preparing workspace folder...');
    ensureWorkspace();

    // Idempotency: skip everything if already good.
    if (venvExists() && (await verifySdk())) {
      onProgress({ phase: 'ready', message: 'Environment ready.', done: true });
      return;
    }

    // Self-heal: a venv built with an unsupported Python (e.g. an older bundled
    // runtime) can't run the SDK. Rebuild it rather than failing the install.
    if (venvExists() && !(await venvPythonVersionOk())) {
      emit(
        onProgress,
        'creating-venv',
        `Existing environment uses an unsupported Python (need >= ${MIN_PYTHON[0]}.${MIN_PYTHON[1]}). Rebuilding...`
      );
      fs.rmSync(venvDir(), { recursive: true, force: true });
    }

    if (!venvExists()) {
      await createVenv(onProgress);
    }

    await installSdk(onProgress);

    emit(onProgress, 'verifying', 'Verifying SDK import...');
    const ok = await verifySdk(onProgress);
    if (!ok) {
      throw new Error(
        `Post-install check failed: \`import ${DatamakerConfig.importName}\` did not succeed in the venv.`
      );
    }

    onProgress({ phase: 'ready', message: 'Environment ready.', done: true });
  } catch (err) {
    onProgress({
      phase: 'error',
      message: 'Bootstrap failed.',
      error: err instanceof Error ? err.message : String(err),
      done: true,
    });
  }
}

/** Lightweight status check used on app start to decide whether to show setup UI. */
export async function isReady(): Promise<boolean> {
  if (!fs.existsSync(venvDir())) return false;
  return verifySdk();
}
