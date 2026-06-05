import type { IPty } from 'node-pty';
import { BrowserWindow } from 'electron';
import { workspaceDir, venvBinDir, venvExists } from '../paths.js';
import { envWithVenv, PLATFORM_SHELL } from './shell.js';
import { Channels, type PtyStartOptions, type PtyExit } from '../../shared/ipc.js';

// node-pty is a native module loaded lazily so the rest of the main process can
// be reasoned about / typechecked even when the addon isn't built yet.
let ptyModule: typeof import('node-pty') | null = null;
function loadPty(): typeof import('node-pty') {
  if (!ptyModule) {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    ptyModule = require('node-pty');
  }
  return ptyModule!;
}

let term: IPty | null = null;

function send(win: BrowserWindow, channel: string, payload: unknown) {
  if (!win.isDestroyed()) win.webContents.send(channel, payload);
}

/**
 * Start a shell with the workspace venv prepended to PATH so `python` and `pip`
 * resolve to the venv. Any `pip install` from this terminal lands in the venv
 * only — never globally.
 */
export function startPty(win: BrowserWindow, opts: PtyStartOptions): { ok: boolean; error?: string } {
  if (term) {
    return { ok: true };
  }
  try {
    const pty = loadPty();
    const { shell, args } = PLATFORM_SHELL();
    // Prepend the venv bin dir even if the venv isn't ready yet; it becomes
    // active automatically once bootstrap creates it.
    const env = envWithVenv(venvBinDir());
    if (venvExists()) env.VIRTUAL_ENV = env.VIRTUAL_ENV; // explicit, already set

    term = pty.spawn(shell, args, {
      name: 'xterm-color',
      cols: opts.cols || 80,
      rows: opts.rows || 24,
      cwd: workspaceDir(),
      env: env as { [key: string]: string },
    });

    term.onData((data) => send(win, Channels.ptyData, data));
    term.onExit(({ exitCode }) => {
      term = null;
      send(win, Channels.ptyExit, { exitCode } satisfies PtyExit);
    });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function writePty(data: string): void {
  term?.write(data);
}

export function resizePty(cols: number, rows: number): void {
  try {
    term?.resize(Math.max(cols, 1), Math.max(rows, 1));
  } catch {
    /* terminal may have exited */
  }
}

export function killPty(): void {
  try {
    term?.kill();
  } catch {
    /* ignore */
  }
  term = null;
}
