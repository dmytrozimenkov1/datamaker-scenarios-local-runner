import { useEffect, useRef } from 'react';
import * as monaco from 'monaco-editor';
import { registerPythonLanguageFeatures } from '../editor/python-language';

export interface EditorFile {
  /** Stable identity (disk path, or `untitled:N`). */
  key: string;
  /** Disk path, or null for an unsaved buffer. */
  path: string | null;
  /** Content used ONLY when the model is first created. */
  initialContent: string;
}

interface Props {
  files: EditorFile[];
  activeKey: string | null;
  onContentChange: (key: string, value: string) => void;
  onRun: () => void;
  onSave: () => void;
}

// Language providers are global per language; register exactly once.
let languageRegistered = false;

function uriFor(file: EditorFile): monaco.Uri {
  return file.path
    ? monaco.Uri.file(file.path)
    : monaco.Uri.parse(`inmemory://workspace/${encodeURIComponent(file.key)}`);
}

/**
 * A Monaco editor that keeps one text model per open file, so undo history and
 * cursor position survive tab switches (like a real IDE). Models are created on
 * demand and disposed when their tab closes.
 */
export default function CodeEditor({ files, activeKey, onContentChange, onRun, onSave }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const models = useRef<Map<string, monaco.editor.ITextModel>>(new Map());
  const subs = useRef<Map<string, monaco.IDisposable>>(new Map());

  // Latest-callback refs avoid stale closures inside Monaco commands/listeners.
  const onChangeRef = useRef(onContentChange);
  onChangeRef.current = onContentChange;
  const onRunRef = useRef(onRun);
  onRunRef.current = onRun;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  // Create the editor once.
  useEffect(() => {
    if (!hostRef.current || editorRef.current) return;
    if (!languageRegistered) {
      registerPythonLanguageFeatures(monaco);
      languageRegistered = true;
    }
    const editor = monaco.editor.create(hostRef.current, {
      theme: 'vs-dark',
      automaticLayout: true,
      fontSize: 13,
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      tabSize: 4,
      renderWhitespace: 'selection',
      // Defaults already map Cmd/Ctrl+click -> Go to Definition (and
      // Alt/Option+click -> add cursor), which is exactly what we want.
      // IntelliSense-style suggestions as you type:
      quickSuggestions: { other: true, comments: false, strings: false },
      suggestOnTriggerCharacters: true,
      tabCompletion: 'on',
      wordBasedSuggestions: 'off', // our provider already includes file symbols
      suggestSelection: 'first',
    });
    editorRef.current = editor;
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => onRunRef.current());
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => onSaveRef.current());

    return () => {
      editor.dispose();
      editorRef.current = null;
      for (const s of subs.current.values()) s.dispose();
      for (const m of models.current.values()) m.dispose();
      subs.current.clear();
      models.current.clear();
    };
  }, []);

  // Reconcile models with the set of open files.
  useEffect(() => {
    const editor = editorRef.current;
    const present = new Set(files.map((f) => f.key));

    // Dispose models for files that were closed.
    for (const [key, model] of models.current) {
      if (!present.has(key)) {
        if (editor && editor.getModel() === model) editor.setModel(null);
        subs.current.get(key)?.dispose();
        subs.current.delete(key);
        model.dispose();
        models.current.delete(key);
      }
    }

    // Create models for newly opened files.
    for (const f of files) {
      if (models.current.has(f.key)) continue;
      const uri = uriFor(f);
      const model = monaco.editor.getModel(uri) ?? monaco.editor.createModel(f.initialContent, 'python', uri);
      models.current.set(f.key, model);
      const sub = model.onDidChangeContent(() => onChangeRef.current(f.key, model.getValue()));
      subs.current.set(f.key, sub);
    }
  }, [files]);

  // Swap the active model into the editor.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const model = activeKey ? models.current.get(activeKey) ?? null : null;
    if (editor.getModel() !== model) editor.setModel(model);
    if (model) editor.focus();
  }, [activeKey, files]);

  return <div className="code-editor" ref={hostRef} />;
}
