import { contextBridge, ipcRenderer } from 'electron';
import {
  Channels,
  type FileResult,
  type WorkspaceInfo,
  type BootstrapProgress,
  type RunStatus,
  type RunData,
  type PtyStartOptions,
  type PtyData,
  type PtyExit,
  type FileNode,
  type FsOpResult,
} from '../shared/ipc.js';

// Helper to subscribe to a main->renderer event and return an unsubscribe fn.
function on<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api = {
  file: {
    new: (): Promise<FileResult> => ipcRenderer.invoke(Channels.fileNew),
    open: (): Promise<FileResult> => ipcRenderer.invoke(Channels.fileOpen),
    read: (path: string): Promise<FileResult> => ipcRenderer.invoke(Channels.fileRead, path),
    save: (path: string | null, content: string): Promise<FileResult> =>
      ipcRenderer.invoke(Channels.fileSave, path, content),
    saveAs: (content: string): Promise<FileResult> =>
      ipcRenderer.invoke(Channels.fileSaveAs, content),
  },
  workspace: {
    info: (): Promise<WorkspaceInfo> => ipcRenderer.invoke(Channels.workspaceInfo),
  },
  fs: {
    tree: (): Promise<FileNode> => ipcRenderer.invoke(Channels.fsTree),
    createFile: (dirPath: string, name: string): Promise<FsOpResult> =>
      ipcRenderer.invoke(Channels.fsCreateFile, dirPath, name),
    createDir: (dirPath: string, name: string): Promise<FsOpResult> =>
      ipcRenderer.invoke(Channels.fsCreateDir, dirPath, name),
    rename: (oldPath: string, newName: string): Promise<FsOpResult> =>
      ipcRenderer.invoke(Channels.fsRename, oldPath, newName),
    delete: (target: string): Promise<FsOpResult> =>
      ipcRenderer.invoke(Channels.fsDelete, target),
    onChanged: (cb: () => void) => on<void>(Channels.fsChanged, cb),
  },
  bootstrap: {
    status: (): Promise<{ ready: boolean }> => ipcRenderer.invoke(Channels.bootstrapStatus),
    start: (): Promise<{ started: boolean }> => ipcRenderer.invoke(Channels.bootstrapStart),
    onProgress: (cb: (p: BootstrapProgress) => void) => on<BootstrapProgress>(Channels.bootstrapProgress, cb),
  },
  run: {
    start: (filePath: string | null): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke(Channels.runStart, filePath),
    stop: (): Promise<{ ok: boolean }> => ipcRenderer.invoke(Channels.runStop),
    onData: (cb: (d: RunData) => void) => on<RunData>(Channels.runData, cb),
    onStatus: (cb: (s: RunStatus) => void) => on<RunStatus>(Channels.runStatus, cb),
  },
  terminal: {
    start: (opts: PtyStartOptions): Promise<{ ok: boolean; error?: string }> =>
      ipcRenderer.invoke(Channels.ptyStart, opts),
    write: (id: string, data: string): void => ipcRenderer.send(Channels.ptyInput, id, data),
    resize: (id: string, cols: number, rows: number): void =>
      ipcRenderer.send(Channels.ptyResize, id, cols, rows),
    kill: (id: string): void => ipcRenderer.send(Channels.ptyKill, id),
    onData: (cb: (d: PtyData) => void) => on<PtyData>(Channels.ptyData, cb),
    onExit: (cb: (e: PtyExit) => void) => on<PtyExit>(Channels.ptyExit, cb),
  },
};

export type DatamakerApi = typeof api;

contextBridge.exposeInMainWorld('api', api);
