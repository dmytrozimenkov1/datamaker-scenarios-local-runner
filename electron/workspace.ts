import fs from 'node:fs';
import {
  workspaceDir,
  mainFile,
  requirementsFile,
  venvDir,
  bundledPython,
  venvPython,
  venvExists,
} from './paths.js';
import type { WorkspaceInfo } from '../shared/ipc.js';

const DEFAULT_MAIN = 'print("Hello World")\n';
const DEFAULT_REQUIREMENTS =
  '# Add extra dependencies here, then run:\n#   pip install -r requirements.txt\n# inside the embedded terminal. They install into the workspace venv only.\n';

/** Create the workspace dir and seed default files (idempotent). */
export function ensureWorkspace(): void {
  fs.mkdirSync(workspaceDir(), { recursive: true });
  if (!fs.existsSync(mainFile())) {
    fs.writeFileSync(mainFile(), DEFAULT_MAIN, 'utf8');
  }
  if (!fs.existsSync(requirementsFile())) {
    fs.writeFileSync(requirementsFile(), DEFAULT_REQUIREMENTS, 'utf8');
  }
}

export function getWorkspaceInfo(): WorkspaceInfo {
  return {
    workspaceDir: workspaceDir(),
    venvDir: venvDir(),
    mainFile: mainFile(),
    requirementsFile: requirementsFile(),
    bundledPython: bundledPython(),
    venvPython: venvPython(),
    venvReady: venvExists(),
  };
}
