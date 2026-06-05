import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { workspaceDir } from './paths.js';
import type { FileNode, FsOpResult } from '../shared/ipc.js';

// Directories/files we never show in the explorer.
const IGNORED = new Set([
  'venv',
  '.venv',
  '__pycache__',
  '.git',
  'node_modules',
  '.DS_Store',
  '.mypy_cache',
  '.pytest_cache',
  '.ruff_cache',
]);

const MAX_DEPTH = 12;

/**
 * Guard against path traversal: every fs operation must resolve to a location
 * inside the workspace. Returns the resolved absolute path or throws.
 */
function resolveInWorkspace(p: string): string {
  const root = path.resolve(workspaceDir());
  const resolved = path.resolve(p);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw new Error('Path is outside the workspace.');
  }
  return resolved;
}

function readDirSorted(dir: string): fs.Dirent[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((e) => !IGNORED.has(e.name) && !e.name.startsWith('.DS_Store'))
    .sort((a, b) => {
      const ad = a.isDirectory() ? 0 : 1;
      const bd = b.isDirectory() ? 0 : 1;
      if (ad !== bd) return ad - bd; // dirs first
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    });
}

function buildNode(dir: string, depth: number): FileNode[] {
  if (depth > MAX_DEPTH) return [];
  const out: FileNode[] = [];
  for (const e of readDirSorted(dir)) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      out.push({ name: e.name, path: full, type: 'dir', children: buildNode(full, depth + 1) });
    } else if (e.isFile()) {
      out.push({ name: e.name, path: full, type: 'file' });
    }
  }
  return out;
}

/** Full project tree rooted at the workspace dir. */
export function getTree(): FileNode {
  const root = path.resolve(workspaceDir());
  return {
    name: path.basename(root) || 'workspace',
    path: root,
    type: 'dir',
    children: buildNode(root, 0),
  };
}

async function uniqueTarget(dir: string, name: string): Promise<string> {
  // If name exists, append a counter (foo.py -> foo-1.py).
  let target = path.join(dir, name);
  if (!fs.existsSync(target)) return target;
  const ext = path.extname(name);
  const base = path.basename(name, ext);
  let i = 1;
  do {
    target = path.join(dir, `${base}-${i}${ext}`);
    i++;
  } while (fs.existsSync(target));
  return target;
}

export async function createFile(dirPath: string, name: string): Promise<FsOpResult> {
  try {
    const dir = resolveInWorkspace(dirPath);
    const target = resolveInWorkspace(await uniqueTarget(dir, name || 'untitled.py'));
    await fsp.mkdir(path.dirname(target), { recursive: true });
    await fsp.writeFile(target, '', { flag: 'wx' });
    return { ok: true, path: target };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function createDir(dirPath: string, name: string): Promise<FsOpResult> {
  try {
    const dir = resolveInWorkspace(dirPath);
    const target = resolveInWorkspace(await uniqueTarget(dir, name || 'new-folder'));
    await fsp.mkdir(target, { recursive: false });
    return { ok: true, path: target };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function rename(oldPath: string, newName: string): Promise<FsOpResult> {
  try {
    const src = resolveInWorkspace(oldPath);
    if (!newName || newName.includes('/') || newName.includes('\\')) {
      throw new Error('Invalid name.');
    }
    const target = resolveInWorkspace(path.join(path.dirname(src), newName));
    if (fs.existsSync(target)) throw new Error('A file with that name already exists.');
    await fsp.rename(src, target);
    return { ok: true, path: target };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function deletePath(target: string): Promise<FsOpResult> {
  try {
    const p = resolveInWorkspace(target);
    if (p === path.resolve(workspaceDir())) throw new Error('Cannot delete the workspace root.');
    await fsp.rm(p, { recursive: true, force: true });
    return { ok: true, path: p };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
