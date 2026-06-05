import os from 'node:os';
import { venvBinDir } from '../paths.js';

export { envWithVenv } from '../proc.js';

/** Pick a sensible interactive shell per platform for the embedded terminal. */
export function PLATFORM_SHELL(): { shell: string; args: string[] } {
  if (process.platform === 'win32') {
    // PowerShell is present on all supported Windows targets.
    return { shell: 'powershell.exe', args: [] };
  }
  const shell = process.env.SHELL || '/bin/bash';
  return { shell, args: ['-l'] };
}

/** Exported for potential future prompt customization. */
export function defaultPrompt(): string {
  return `(${venvBinDir()})`;
}

export const _home = os.homedir();
