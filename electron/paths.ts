import { app } from 'electron';
import path from 'node:path';
import fs from 'node:fs';

const isWin = process.platform === 'win32';

/**
 * Root of the shipped resources. In a packaged app, extraResources are placed
 * directly under process.resourcesPath. In dev, they live in <project>/resources.
 */
export function resourcesRoot(): string {
  return app.isPackaged
    ? process.resourcesPath
    : path.join(app.getAppPath(), 'resources');
}

export function resourcePath(...segments: string[]): string {
  return path.join(resourcesRoot(), ...segments);
}

/**
 * Absolute path to the bundled python-build-standalone interpreter.
 * Windows ships python.exe at the install root; *nix ships bin/python3.
 */
export function bundledPython(): string {
  const root = resourcePath('python');
  return isWin
    ? path.join(root, 'python.exe')
    : path.join(root, 'bin', 'python3');
}

/** Optional bundled uv binary (single executable). */
export function uvBinary(): string {
  return resourcePath('bin', isWin ? 'uv.exe' : 'uv');
}

export function hasUv(): boolean {
  try {
    return fs.existsSync(uvBinary());
  } catch {
    return false;
  }
}

export function hasBundledPython(): boolean {
  try {
    return fs.existsSync(bundledPython());
  } catch {
    return false;
  }
}

/** Folder of vendored wheels for offline-first installs. */
export function vendorDir(): string {
  return resourcePath('vendor');
}

/** True if at least one .whl is present in the vendor dir. */
export function hasVendoredWheels(): boolean {
  try {
    return (
      fs.existsSync(vendorDir()) &&
      fs.readdirSync(vendorDir()).some((f) => f.endsWith('.whl'))
    );
  } catch {
    return false;
  }
}

// ---- Per-user workspace ----------------------------------------------------

export function workspaceDir(): string {
  return path.join(app.getPath('userData'), 'workspace');
}

export function venvDir(): string {
  return path.join(workspaceDir(), 'venv');
}

/** Interpreter inside the workspace venv. */
export function venvPython(): string {
  return isWin
    ? path.join(venvDir(), 'Scripts', 'python.exe')
    : path.join(venvDir(), 'bin', 'python');
}

/** Directory that holds the venv's executables (for PATH prepending). */
export function venvBinDir(): string {
  return isWin
    ? path.join(venvDir(), 'Scripts')
    : path.join(venvDir(), 'bin');
}

export function mainFile(): string {
  return path.join(workspaceDir(), 'main.py');
}

export function requirementsFile(): string {
  return path.join(workspaceDir(), 'requirements.txt');
}

export function venvExists(): boolean {
  try {
    return fs.existsSync(venvPython());
  } catch {
    return false;
  }
}

export const PLATFORM = { isWin };
