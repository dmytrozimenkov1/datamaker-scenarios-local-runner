import { spawn, ChildProcessWithoutNullStreams } from 'node:child_process';
import { BrowserWindow } from 'electron';
import { venvPython, venvBinDir, workspaceDir, venvExists } from '../paths.js';
import { envWithVenv } from '../proc.js';
import { Channels, type RunData, type RunStatus } from '../../shared/ipc.js';

let current: ChildProcessWithoutNullStreams | null = null;

function send(win: BrowserWindow, channel: string, payload: unknown) {
  if (!win.isDestroyed()) win.webContents.send(channel, payload);
}

/**
 * Execute a Python file with the workspace venv interpreter and stream
 * stdout/stderr to the renderer in real time. `-u` forces unbuffered output so
 * lines appear as the script prints them.
 */
export function runScript(win: BrowserWindow, filePath: string): { ok: boolean; error?: string } {
  if (current) {
    return { ok: false, error: 'A script is already running. Stop it first.' };
  }
  if (!venvExists()) {
    return { ok: false, error: 'The workspace environment is not ready yet. Run setup first.' };
  }

  const started = Date.now();
  const child = spawn(venvPython(), ['-u', filePath], {
    cwd: workspaceDir(),
    env: envWithVenv(venvBinDir()),
    shell: false,
  });
  current = child;

  send(win, Channels.runStatus, { kind: 'running', exitCode: null } satisfies RunStatus);

  child.stdout.on('data', (b: Buffer) =>
    send(win, Channels.runData, { stream: 'stdout', chunk: b.toString() } satisfies RunData)
  );
  child.stderr.on('data', (b: Buffer) =>
    send(win, Channels.runData, { stream: 'stderr', chunk: b.toString() } satisfies RunData)
  );

  child.on('error', (err) => {
    send(win, Channels.runData, { stream: 'stderr', chunk: `\n[runner error] ${err.message}\n` } satisfies RunData);
  });

  child.on('close', (code, signal) => {
    const wasStopped = signal === 'SIGTERM' || signal === 'SIGKILL';
    const status: RunStatus = {
      kind: wasStopped ? 'stopped' : code === 0 ? 'done' : 'failed',
      exitCode: code,
      durationMs: Date.now() - started,
    };
    current = null;
    send(win, Channels.runStatus, status);
  });

  return { ok: true };
}

export function stopScript(): { ok: boolean } {
  if (!current) return { ok: false };
  // Try graceful first; force kill shortly after if still alive.
  current.kill('SIGTERM');
  const ref = current;
  setTimeout(() => {
    if (ref && !ref.killed) {
      try {
        ref.kill('SIGKILL');
      } catch {
        /* already gone */
      }
    }
  }, 2000);
  return { ok: true };
}

export function isRunning(): boolean {
  return current !== null;
}
