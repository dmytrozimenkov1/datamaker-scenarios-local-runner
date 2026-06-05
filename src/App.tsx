import { useCallback, useEffect, useRef, useState } from 'react';
import Toolbar from './components/Toolbar';
import EditorPane from './components/EditorPane';
import OutputPane, { OutputLine } from './components/OutputPane';
import TerminalPane from './components/TerminalPane';
import BootstrapModal from './components/BootstrapModal';
import type { RunStatus } from '../shared/ipc';

const DEFAULT_CONTENT = 'print("Hello World")\n';
type DockTab = 'output' | 'terminal';

function baseName(p: string | null): string {
  if (!p) return 'untitled.py';
  return p.split(/[\\/]/).pop() || p;
}

export default function App() {
  const [filePath, setFilePath] = useState<string | null>(null);
  const [content, setContent] = useState<string>(DEFAULT_CONTENT);
  const [savedContent, setSavedContent] = useState<string>(DEFAULT_CONTENT);
  const [dock, setDock] = useState<DockTab>('output');
  const [output, setOutput] = useState<OutputLine[]>([]);
  const [status, setStatus] = useState<RunStatus | null>(null);
  const [envReady, setEnvReady] = useState(false);
  const [showSetup, setShowSetup] = useState(false);

  const contentRef = useRef(content);
  contentRef.current = content;
  const filePathRef = useRef(filePath);
  filePathRef.current = filePath;

  const dirty = content !== savedContent;
  const isRunning = status?.kind === 'running';

  // --- Initial load --------------------------------------------------------
  useEffect(() => {
    (async () => {
      const info = await window.api.workspace.info();
      try {
        const res = await window.api.file.read(info.mainFile);
        if (res.content !== undefined) {
          setFilePath(info.mainFile);
          setContent(res.content);
          setSavedContent(res.content);
        }
      } catch {
        // main.py will be created on first save.
      }
      const { ready } = await window.api.bootstrap.status();
      setEnvReady(ready);
      if (!ready) setShowSetup(true);
    })();
  }, []);

  // --- Run output streaming ------------------------------------------------
  useEffect(() => {
    const offData = window.api.run.onData((d) => {
      setOutput((prev) => [...prev, { stream: d.stream, text: d.chunk }]);
    });
    const offStatus = window.api.run.onStatus((s) => setStatus(s));
    return () => { offData(); offStatus(); };
  }, []);

  // --- Actions -------------------------------------------------------------
  const doSave = useCallback(async (): Promise<string | null> => {
    const res = await window.api.file.save(filePathRef.current, contentRef.current);
    if (res.cancelled) return null;
    if (res.path) {
      setFilePath(res.path);
      setSavedContent(contentRef.current);
      return res.path;
    }
    return null;
  }, []);

  const onNew = useCallback(async () => {
    setFilePath(null);
    setContent(DEFAULT_CONTENT);
    setSavedContent('');
  }, []);

  const onOpen = useCallback(async () => {
    const res = await window.api.file.open();
    if (res.cancelled || res.content === undefined) return;
    setFilePath(res.path);
    setContent(res.content);
    setSavedContent(res.content);
  }, []);

  const onRun = useCallback(async () => {
    const path = await doSave(); // Run always auto-saves first.
    if (!path) return;
    setOutput([]);
    setStatus({ kind: 'running', exitCode: null });
    setDock('output');
    const res = await window.api.run.start(path);
    if (!res.ok) {
      setOutput([{ stream: 'stderr', text: `${res.error}\n` }]);
      setStatus({ kind: 'failed', exitCode: null });
    }
  }, [doSave]);

  const onStop = useCallback(() => { window.api.run.stop(); }, []);

  return (
    <div className="app">
      <Toolbar
        fileName={baseName(filePath)}
        dirty={dirty}
        isRunning={!!isRunning}
        envReady={envReady}
        onNew={onNew}
        onOpen={onOpen}
        onSave={doSave}
        onRun={onRun}
        onStop={onStop}
        onSetup={() => setShowSetup(true)}
      />

      <div className="workbench">
        <div className="editor-area">
          <EditorPane value={content} onChange={setContent} onRunShortcut={onRun} />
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
            {/* Terminal mounts once and persists; we only toggle visibility. */}
            <div className={`dock-pane ${dock === 'terminal' ? '' : 'hidden'}`}>
              <TerminalPane active={dock === 'terminal'} />
            </div>
          </div>
        </div>
      </div>

      {showSetup && (
        <BootstrapModal
          onClose={() => setShowSetup(false)}
          onReady={() => setEnvReady(true)}
        />
      )}
    </div>
  );
}
