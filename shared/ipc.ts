// Single source of truth for IPC channel names and payload shapes.
// Imported by BOTH the main process and the preload bridge so the two never
// drift. Renderer code consumes the typed `window.api` surface (see
// src/global.d.ts), never these channels directly.

export const Channels = {
  // File operations
  fileNew: 'file:new',
  fileOpen: 'file:open',
  fileSave: 'file:save',
  fileSaveAs: 'file:saveAs',
  fileRead: 'file:read',

  // Workspace / runtime bootstrap
  workspaceInfo: 'workspace:info',
  bootstrapStart: 'bootstrap:start',
  bootstrapStatus: 'bootstrap:status',
  bootstrapProgress: 'bootstrap:progress', // main -> renderer (event)

  // Script run
  runStart: 'run:start',
  runStop: 'run:stop',
  runData: 'run:data',     // main -> renderer (event)
  runStatus: 'run:status', // main -> renderer (event)

  // Embedded terminal (PTY)
  ptyStart: 'pty:start',
  ptyInput: 'pty:input',
  ptyResize: 'pty:resize',
  ptyKill: 'pty:kill',
  ptyData: 'pty:data',     // main -> renderer (event)
  ptyExit: 'pty:exit',     // main -> renderer (event)

  // File explorer (project tree + file ops)
  fsTree: 'fs:tree',
  fsCreateFile: 'fs:createFile',
  fsCreateDir: 'fs:createDir',
  fsRename: 'fs:rename',
  fsDelete: 'fs:delete',
  fsChanged: 'fs:changed',   // main -> renderer (event)
} as const;

export interface FileNode {
  name: string;
  /** Absolute path. */
  path: string;
  type: 'file' | 'dir';
  /** Present for directories; sorted dirs-first then alphabetically. */
  children?: FileNode[];
}

export interface FsOpResult {
  ok: boolean;
  /** Absolute path of the created/renamed target, when applicable. */
  path?: string;
  error?: string;
}

export interface FileResult {
  /** Absolute path of the file, or null if the user cancelled a dialog. */
  path: string | null;
  /** File contents (for open/read). */
  content?: string;
  /** True if the operation was cancelled by the user. */
  cancelled?: boolean;
}

export interface WorkspaceInfo {
  workspaceDir: string;
  venvDir: string;
  mainFile: string;
  requirementsFile: string;
  /** Resolved interpreter the bundled runtime points at (pre-venv). */
  bundledPython: string;
  /** Interpreter inside the workspace venv (may not exist until bootstrap). */
  venvPython: string;
  venvReady: boolean;
}

export type BootstrapPhase =
  | 'idle'
  | 'checking'
  | 'creating-workspace'
  | 'creating-venv'
  | 'installing-sdk'
  | 'verifying'
  | 'ready'
  | 'error';

export interface BootstrapProgress {
  phase: BootstrapPhase;
  /** Human-readable status line for the progress UI. */
  message: string;
  /** Raw log line streamed from pip/uv/python, if any. */
  log?: string;
  /** Set when phase === 'error'. */
  error?: string;
  done: boolean;
}

export type RunStatusKind = 'running' | 'done' | 'failed' | 'stopped';

export interface RunStatus {
  kind: RunStatusKind;
  exitCode: number | null;
  /** Wall-clock duration in ms once finished. */
  durationMs?: number;
}

export interface RunData {
  stream: 'stdout' | 'stderr';
  chunk: string;
}

export interface PtyStartOptions {
  /** Caller-assigned session id (supports multiple concurrent terminals). */
  id: string;
  cols: number;
  rows: number;
}

export interface PtyData {
  id: string;
  data: string;
}

export interface PtyExit {
  id: string;
  exitCode: number;
}
