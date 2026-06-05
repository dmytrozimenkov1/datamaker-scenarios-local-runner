import { ipcMain, dialog, BrowserWindow, app } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Channels, type FileResult, type PtyStartOptions } from '../shared/ipc.js';
import { getWorkspaceInfo, ensureWorkspace } from './workspace.js';
import { bootstrap, isReady } from './python/bootstrap.js';
import { runScript, stopScript } from './python/runner.js';
import { startPty, writePty, resizePty, killPty } from './python/pty.js';
import { workspaceDir, mainFile } from './paths.js';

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
  ipcMain.on(Channels.ptyInput, (_e, data: string) => writePty(data));
  ipcMain.on(Channels.ptyResize, (_e, cols: number, rows: number) => resizePty(cols, rows));
  ipcMain.on(Channels.ptyKill, () => killPty());

  app.on('before-quit', () => killPty());
}
