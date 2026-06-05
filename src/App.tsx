import { useCallback, useEffect, useRef, useState } from 'react';
import Toolbar from './components/Toolbar';
import CodeEditor, { EditorFile } from './components/CodeEditor';
import Tabs, { TabItem } from './components/Tabs';
import FileTree from './components/FileTree';
import OutputPane, { OutputLine } from './components/OutputPane';
import TerminalDock from './components/terminal/TerminalDock';
import BootstrapModal from './components/BootstrapModal';
import type { RunStatus, FileNode } from '../shared/ipc';

const UNTITLED_SEED = 'print("Hello World")\n';
type DockTab = 'output' | 'terminal';

interface OpenFile {
  key: string; // stable id: disk path or `untitled:N`
  path: string | null; // disk path, null if unsaved
  name: string;
  dirty: boolean;
  seed: string; // content used to seed the editor model on first open
}

function baseName(p: string): string {
  return p.split(/[\\/]/).pop() || p;
}

export default function App() {
  const [tree, setTree] = useState<FileNode | null>(null);
  const [openFiles, setOpenFiles] = useState<OpenFile[]>([]);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [dock, setDock] = useState<DockTab>('output');
  const [output, setOutput] = useState<OutputLine[]>([]);
  const [status, setStatus] = useState<RunStatus | null>(null);
  const [envReady, setEnvReady] = useState(false);
  const [showSetup, setShowSetup] = useState(false);

  // Mutable refs (avoid re-renders on every keystroke / stale closures).
  const contents = useRef<Map<string, string>>(new Map()); // key -> current text
  const saved = useRef<Map<string, string>>(new Map()); // key -> last-saved text
  const openFilesRef = useRef(openFiles);
  openFilesRef.current = openFiles;
  const activeKeyRef = useRef(activeKey);
  activeKeyRef.current = activeKey;
  const untitledCounter = useRef(0);

  const active = openFiles.find((f) => f.key === activeKey) ?? null;
  const isRunning = status?.kind === 'running';

  const refreshTree = useCallback(async () => {
    const t = await window.api.fs.tree();
    setTree(t);
  }, []);

  // --- Initial load --------------------------------------------------------
  useEffect(() => {
    (async () => {
      const info = await window.api.workspace.info();
      await refreshTree();
      try {
        const res = await window.api.file.read(info.mainFile);
        if (res.content !== undefined) {
          const key = info.mainFile;
          contents.current.set(key, res.content);
          saved.current.set(key, res.content);
          setOpenFiles([
            { key, path: info.mainFile, name: baseName(info.mainFile), dirty: false, seed: res.content },
          ]);
          setActiveKey(key);
        }
      } catch {
        /* main.py will appear after first save */
      }
      const { ready } = await window.api.bootstrap.status();
      setEnvReady(ready);
      if (!ready) setShowSetup(true);
    })();
  }, [refreshTree]);

  // --- Live tree refresh on filesystem changes -----------------------------
  useEffect(() => window.api.fs.onChanged(() => void refreshTree()), [refreshTree]);

  // --- Run output streaming ------------------------------------------------
  useEffect(() => {
    const offData = window.api.run.onData((d) =>
      setOutput((prev) => [...prev, { stream: d.stream, text: d.chunk }])
    );
    const offStatus = window.api.run.onStatus((s) => setStatus(s));
    return () => {
      offData();
      offStatus();
    };
  }, []);

  // --- Editor content tracking --------------------------------------------
  const onContentChange = useCallback((key: string, value: string) => {
    contents.current.set(key, value);
    const isDirty = value !== (saved.current.get(key) ?? '');
    setOpenFiles((prev) => {
      const f = prev.find((x) => x.key === key);
      if (!f || f.dirty === isDirty) return prev; // no change -> no re-render
      return prev.map((x) => (x.key === key ? { ...x, dirty: isDirty } : x));
    });
  }, []);

  // --- Open / new / close --------------------------------------------------
  const openPath = useCallback(async (path: string) => {
    const found = openFilesRef.current.find((f) => f.path === path);
    if (found) {
      setActiveKey(found.key);
      return;
    }
    const res = await window.api.file.read(path);
    if (res.content === undefined) return;
    const content = res.content; // capture so narrowing survives the closure
    const key = path;
    contents.current.set(key, content);
    saved.current.set(key, content);
    setOpenFiles((prev) => [
      ...prev,
      { key, path, name: baseName(path), dirty: false, seed: content },
    ]);
    setActiveKey(key);
  }, []);

  const newUntitled = useCallback(() => {
    const n = ++untitledCounter.current;
    const key = `untitled:${n}`;
    contents.current.set(key, UNTITLED_SEED);
    saved.current.set(key, ''); // unsaved -> dirty
    setOpenFiles((prev) => [
      ...prev,
      { key, path: null, name: `Untitled-${n}.py`, dirty: true, seed: UNTITLED_SEED },
    ]);
    setActiveKey(key);
  }, []);

  const closeTab = useCallback((key: string) => {
    const prev = openFilesRef.current;
    const idx = prev.findIndex((f) => f.key === key);
    if (idx < 0) return;
    const next = prev.filter((f) => f.key !== key);
    setOpenFiles(next);
    if (activeKeyRef.current === key) {
      setActiveKey(next.length ? next[Math.min(idx, next.length - 1)].key : null);
    }
    contents.current.delete(key);
    saved.current.delete(key);
  }, []);

  // --- Save / run ----------------------------------------------------------
  const saveActive = useCallback(async (): Promise<string | null> => {
    const key = activeKeyRef.current;
    if (!key) return null;
    const f = openFilesRef.current.find((x) => x.key === key);
    if (!f) return null;
    const content = contents.current.get(key) ?? '';
    const res = await window.api.file.save(f.path, content);
    if (res.cancelled || !res.path) return null;
    saved.current.set(key, content);
    const savedPath = res.path;
    setOpenFiles((prev) =>
      prev.map((x) => (x.key === key ? { ...x, path: savedPath, name: baseName(savedPath), dirty: false } : x))
    );
    await refreshTree();
    return savedPath;
  }, [refreshTree]);

  const onRun = useCallback(async () => {
    const path = await saveActive();
    if (!path) return;
    setOutput([]);
    setStatus({ kind: 'running', exitCode: null });
    setDock('output');
    const res = await window.api.run.start(path);
    if (!res.ok) {
      setOutput([{ stream: 'stderr', text: `${res.error}\n` }]);
      setStatus({ kind: 'failed', exitCode: null });
    }
  }, [saveActive]);

  const onStop = useCallback(() => {
    window.api.run.stop();
  }, []);

  const onReorderTabs = useCallback((fromKey: string, toKey: string) => {
    setOpenFiles((prev) => {
      const from = prev.findIndex((f) => f.key === fromKey);
      const to = prev.findIndex((f) => f.key === toKey);
      if (from < 0 || to < 0 || from === to) return prev;
      const next = prev.slice();
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }, []);

  const onOpenDialog = useCallback(async () => {
    const res = await window.api.file.open();
    if (res.cancelled || !res.path) return;
    await openPath(res.path);
  }, [openPath]);

  // --- Explorer sync -------------------------------------------------------
  const onRenamed = useCallback((oldPath: string, newPath: string) => {
    setOpenFiles((prev) =>
      prev.map((f) => {
        if (f.path !== oldPath && f.key !== oldPath) return f;
        const cur = contents.current.get(f.key) ?? f.seed;
        const sav = saved.current.get(f.key) ?? cur;
        contents.current.delete(f.key);
        saved.current.delete(f.key);
        contents.current.set(newPath, cur);
        saved.current.set(newPath, sav);
        return { ...f, key: newPath, path: newPath, name: baseName(newPath), seed: cur };
      })
    );
    setActiveKey((cur) => (cur === oldPath ? newPath : cur));
  }, []);

  const onDeleted = useCallback(
    (path: string) => {
      const open = openFilesRef.current.find((f) => f.path === path || f.key === path);
      if (open) closeTab(open.key);
    },
    [closeTab]
  );

  // --- Derived props -------------------------------------------------------
  const editorFiles: EditorFile[] = openFiles.map((f) => ({
    key: f.key,
    path: f.path,
    initialContent: f.seed,
  }));
  const tabs: TabItem[] = openFiles.map((f) => ({ key: f.key, name: f.name, dirty: f.dirty }));

  return (
    <div className="app">
      <Toolbar
        fileName={active ? active.name : 'No file'}
        dirty={!!active?.dirty}
        isRunning={!!isRunning}
        envReady={envReady}
        onNew={newUntitled}
        onOpen={onOpenDialog}
        onSave={saveActive}
        onRun={onRun}
        onStop={onStop}
        onSetup={() => setShowSetup(true)}
      />

      <div className="body">
        <aside className="sidebar">
          <FileTree
            tree={tree}
            activePath={active?.path ?? null}
            onOpen={openPath}
            onRenamed={onRenamed}
            onDeleted={onDeleted}
            refresh={refreshTree}
          />
        </aside>

        <div className="main">
          <Tabs
            tabs={tabs}
            activeKey={activeKey}
            onSelect={setActiveKey}
            onClose={closeTab}
            onReorder={onReorderTabs}
          />

          <div className="editor-area">
            <CodeEditor
              files={editorFiles}
              activeKey={activeKey}
              onContentChange={onContentChange}
              onRun={onRun}
              onSave={saveActive}
            />
            {openFiles.length === 0 && (
              <div className="editor-empty">
                <p>No file open</p>
                <p className="hint">Open a file from the explorer, or press New.</p>
              </div>
            )}
          </div>

          <div className="dock">
            <div className="dock-tabs">
              <button className={dock === 'output' ? 'active' : ''} onClick={() => setDock('output')}>
                Output
              </button>
              <button className={dock === 'terminal' ? 'active' : ''} onClick={() => setDock('terminal')}>
                Terminal
              </button>
            </div>
            <div className="dock-body">
              <div className={`dock-pane ${dock === 'output' ? '' : 'hidden'}`}>
                <OutputPane lines={output} status={status} />
              </div>
              <div className={`dock-pane ${dock === 'terminal' ? '' : 'hidden'}`}>
                <TerminalDock active={dock === 'terminal'} />
              </div>
            </div>
          </div>
        </div>
      </div>

      {showSetup && (
        <BootstrapModal onClose={() => setShowSetup(false)} onReady={() => setEnvReady(true)} />
      )}
    </div>
  );
}
