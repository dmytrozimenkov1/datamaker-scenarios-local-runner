import { contextBridge, ipcRenderer } from 'electron';
import {
  Channels,
  type FileResult,
  type WorkspaceInfo,
  type BootstrapProgress,
  type RunStatus,
  type RunData,
  type PtyStartOptions,
  type PtyExit,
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
    write: (data: string): void => ipcRenderer.send(Channels.ptyInput, data),
    resize: (cols: number, rows: number): void => ipcRenderer.send(Channels.ptyResize, cols, rows),
    kill: (): void => ipcRenderer.send(Channels.ptyKill),
    onData: (cb: (data: string) => void) => on<string>(Channels.ptyData, cb),
    onExit: (cb: (e: PtyExit) => void) => on<PtyExit>(Channels.ptyExit, cb),
  },
};

export type DatamakerApi = typeof api;

contextBridge.exposeInMainWorld('api', api);
