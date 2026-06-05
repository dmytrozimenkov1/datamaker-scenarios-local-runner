import { spawn, SpawnOptions } from 'node:child_process';

export interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

/**
 * Run a command to completion, streaming each line to onLine as it arrives.
 * Used by the bootstrap so pip/uv/venv output is shown live, not buffered.
 */
export function runStreaming(
  command: string,
  args: string[],
  options: SpawnOptions,
  onLine?: (stream: 'stdout' | 'stderr', line: string) => void
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { ...options, shell: false });
    let stdout = '';
    let stderr = '';

    const wire = (stream: 'stdout' | 'stderr', buf: Buffer) => {
      const text = buf.toString();
      if (stream === 'stdout') stdout += text;
      else stderr += text;
      if (onLine) {
        for (const line of text.split(/\r?\n/)) {
          if (line.length) onLine(stream, line);
        }
      }
    };

    child.stdout?.on('data', (b: Buffer) => wire('stdout', b));
    child.stderr?.on('data', (b: Buffer) => wire('stderr', b));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

/** Build an env where the venv's bin/Scripts dir wins on PATH. */
export function envWithVenv(venvBin: string, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const sep = process.platform === 'win32' ? ';' : ':';
  const env: NodeJS.ProcessEnv = { ...base };
  env.PATH = `${venvBin}${sep}${base.PATH ?? ''}`;
  // Make the venv unambiguous to child Python processes.
  env.VIRTUAL_ENV = venvBin.replace(/[\\/](bin|Scripts)$/, '');
  // Avoid surprising user-site / pythonpath leakage from the host.
  delete env.PYTHONHOME;
  delete env.PYTHONPATH;
  return env;
}
