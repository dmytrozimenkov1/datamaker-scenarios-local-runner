import type { IPty } from 'node-pty';
import { BrowserWindow } from 'electron';
import { workspaceDir, venvBinDir } from '../paths.js';
import { envWithVenv, PLATFORM_SHELL } from './shell.js';
import { Channels, type PtyStartOptions, type PtyData, type PtyExit } from '../../shared/ipc.js';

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

// Multiple concurrent terminal sessions, keyed by a renderer-assigned id.
const sessions = new Map<string, IPty>();

function send(win: BrowserWindow, channel: string, payload: unknown) {
  if (!win.isDestroyed()) win.webContents.send(channel, payload);
}

/**
 * Start a shell session with the workspace venv prepended to PATH so `python`
 * and `pip` resolve to the venv. Any `pip install` from a terminal lands in the
 * venv only — never globally. Idempotent per id.
 */
export function startPty(
  win: BrowserWindow,
  { id, cols, rows }: PtyStartOptions
): { ok: boolean; error?: string } {
  if (sessions.has(id)) return { ok: true };

  const { shell, args } = PLATFORM_SHELL();
  try {
    const pty = loadPty();
    const env = envWithVenv(venvBinDir());

    const term = pty.spawn(shell, args, {
      name: 'xterm-color',
      cols: cols || 80,
      rows: rows || 24,
      cwd: workspaceDir(),
      env: env as { [key: string]: string },
    });
    sessions.set(id, term);

    term.onData((data) => send(win, Channels.ptyData, { id, data } satisfies PtyData));
    term.onExit(({ exitCode }) => {
      sessions.delete(id);
      send(win, Channels.ptyExit, { id, exitCode } satisfies PtyExit);
    });
    return { ok: true };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err);
    // "posix_spawnp failed" almost always means node-pty's native addon was
    // not rebuilt for Electron, or the shell path is invalid.
    const hint = /spawn|posix_spawn|NODE_MODULE_VERSION|dlopen|\.node/i.test(raw)
      ? ` (shell="${shell}", cwd="${workspaceDir()}"). ` +
        'If this mentions spawn/NODE_MODULE_VERSION, rebuild the native module: `npm run rebuild`.'
      : '';
    return { ok: false, error: raw + hint };
  }
}

export function writePty(id: string, data: string): void {
  sessions.get(id)?.write(data);
}

export function resizePty(id: string, cols: number, rows: number): void {
  try {
    sessions.get(id)?.resize(Math.max(cols, 1), Math.max(rows, 1));
  } catch {
    /* session may have exited */
  }
}

export function killPty(id: string): void {
  const term = sessions.get(id);
  if (!term) return;
  try {
    term.kill();
  } catch {
    /* ignore */
  }
  sessions.delete(id);
}

/** Kill every session (used on app quit). */
export function killAllPtys(): void {
  for (const id of [...sessions.keys()]) killPty(id);
}
