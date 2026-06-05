import { ipcMain, dialog, BrowserWindow, app } from 'electron';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { Channels, type FileResult, type PtyStartOptions } from '../shared/ipc.js';
import { getWorkspaceInfo, ensureWorkspace } from './workspace.js';
import { bootstrap, isReady } from './python/bootstrap.js';
import { runScript, stopScript } from './python/runner.js';
import { startPty, writePty, resizePty, killPty, killAllPtys } from './python/pty.js';
import { workspaceDir, mainFile } from './paths.js';
import { getTree, createFile, createDir, rename, deletePath } from './fs-explorer.js';

/** Watch the workspace and notify the renderer (debounced) so the tree refreshes. */
function startWorkspaceWatcher(getWin: () => BrowserWindow | null): void {
  let timer: NodeJS.Timeout | null = null;
  const notify = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      const win = getWin();
      if (win && !win.isDestroyed()) win.webContents.send(Channels.fsChanged);
    }, 200);
  };
  try {
    // Recursive watch is supported on macOS and Windows. Wrapped in try/catch
    // so an unsupported platform (some Linux) degrades to manual refresh.
    fsSync.watch(workspaceDir(), { recursive: true }, notify);
  } catch {
    /* no live watch available; renderer can refresh manually */
  }
}

export function registerIpc(getWin: () => BrowserWindow | null): void {
  // ---- Files --------------------------------------------------------------
  ipcMain.handle(Channels.fileNew, async (): Promise<FileResult> => {
    // A "new" file is unsaved scaffolding in the editor; default content lives
    // in the renderer. Here we just report the default workspace target path.
    return { path: null, content: 'print("Hello World")\n' };
  });

  ipcMain.handle(Channels.fileOpen, async (): Promise<FileResult> => {
    const win = getWin();
    const result = await dialog.showOpenDialog(win!, {
      defaultPath: workspaceDir(),
      properties: ['openFile'],
      filters: [{ name: 'Python', extensions: ['py'] }, { name: 'All Files', extensions: ['*'] }],
    });
    if (result.canceled || !result.filePaths[0]) return { path: null, cancelled: true };
    const p = result.filePaths[0];
    const content = await fs.readFile(p, 'utf8');
    return { path: p, content };
  });

  ipcMain.handle(Channels.fileRead, async (_e, p: string): Promise<FileResult> => {
    const content = await fs.readFile(p, 'utf8');
    return { path: p, content };
  });

  ipcMain.handle(
    Channels.fileSave,
    async (_e, p: string | null, content: string): Promise<FileResult> => {
      let target = p;
      if (!target) {
        const win = getWin();
        const result = await dialog.showSaveDialog(win!, {
          defaultPath: path.join(workspaceDir(), 'untitled.py'),
          filters: [{ name: 'Python', extensions: ['py'] }],
        });
        if (result.canceled || !result.filePath) return { path: null, cancelled: true };
        target = result.filePath;
      }
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, content, 'utf8');
      return { path: target };
    }
  );

  ipcMain.handle(
    Channels.fileSaveAs,
    async (_e, content: string): Promise<FileResult> => {
      const win = getWin();
      const result = await dialog.showSaveDialog(win!, {
        defaultPath: path.join(workspaceDir(), 'untitled.py'),
        filters: [{ name: 'Python', extensions: ['py'] }],
      });
      if (result.canceled || !result.filePath) return { path: null, cancelled: true };
      await fs.writeFile(result.filePath, content, 'utf8');
      return { path: result.filePath };
    }
  );

  // ---- Workspace / bootstrap ---------------------------------------------
  ipcMain.handle(Channels.workspaceInfo, async () => {
    ensureWorkspace();
    return getWorkspaceInfo();
  });

  ipcMain.handle(Channels.bootstrapStatus, async () => ({ ready: await isReady() }));

  ipcMain.handle(Channels.bootstrapStart, async () => {
    const win = getWin();
    if (!win) return { started: false };
    await bootstrap((p) => {
      if (!win.isDestroyed()) win.webContents.send(Channels.bootstrapProgress, p);
    });
    return { started: true };
  });

  // ---- Run ----------------------------------------------------------------
  ipcMain.handle(Channels.runStart, async (_e, filePath: string | null) => {
    const win = getWin();
    if (!win) return { ok: false, error: 'No window.' };
    const target = filePath || mainFile();
    return runScript(win, target);
  });

  ipcMain.handle(Channels.runStop, async () => stopScript());

  // ---- PTY ----------------------------------------------------------------
  ipcMain.handle(Channels.ptyStart, async (_e, opts: PtyStartOptions) => {
    const win = getWin();
    if (!win) return { ok: false, error: 'No window.' };
    return startPty(win, opts);
  });
  ipcMain.on(Channels.ptyInput, (_e, id: string, data: string) => writePty(id, data));
  ipcMain.on(Channels.ptyResize, (_e, id: string, cols: number, rows: number) =>
    resizePty(id, cols, rows)
  );
  ipcMain.on(Channels.ptyKill, (_e, id: string) => killPty(id));

  // ---- File explorer ------------------------------------------------------
  ipcMain.handle(Channels.fsTree, async () => {
    ensureWorkspace();
    return getTree();
  });
  ipcMain.handle(Channels.fsCreateFile, async (_e, dirPath: string, name: string) =>
    createFile(dirPath, name)
  );
  ipcMain.handle(Channels.fsCreateDir, async (_e, dirPath: string, name: string) =>
    createDir(dirPath, name)
  );
  ipcMain.handle(Channels.fsRename, async (_e, oldPath: string, newName: string) =>
    rename(oldPath, newName)
  );
  ipcMain.handle(Channels.fsDelete, async (_e, target: string) => deletePath(target));

  startWorkspaceWatcher(getWin);

  app.on('before-quit', () => killAllPtys());
}
