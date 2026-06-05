import os from 'node:os';
import fs from 'node:fs';
import { venvBinDir } from '../paths.js';

export { envWithVenv } from '../proc.js';

function firstExisting(paths: (string | undefined)[], fallback: string): string {
  for (const p of paths) {
    if (!p) continue;
    try {
      if (fs.existsSync(p)) return p;
    } catch {
      /* ignore */
    }
  }
  return fallback;
}

/**
 * Pick a sensible interactive shell per platform for the embedded terminal,
 * verifying the binary actually exists. A non-existent shell path is a common
 * cause of node-pty "posix_spawnp failed".
 */
export function PLATFORM_SHELL(): { shell: string; args: string[] } {
  if (process.platform === 'win32') {
    const sysRoot = process.env.SystemRoot || 'C:\\Windows';
    const shell = firstExisting(
      [
        process.env.COMSPEC,
        `${sysRoot}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`,
      ],
      'powershell.exe'
    );
    return { shell, args: [] };
  }
  // GUI-launched apps may have no SHELL; fall back through common shells.
  const shell = firstExisting(
    [process.env.SHELL, '/bin/zsh', '/bin/bash', '/bin/sh'],
    '/bin/sh'
  );
  return { shell, args: ['-l'] };
}

/** Exported for potential future prompt customization. */
export function defaultPrompt(): string {
  return `(${venvBinDir()})`;
}

export const _home = os.homedir();
