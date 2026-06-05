import Editor, { OnMount } from '@monaco-editor/react';

interface Props {
  value: string;
  onChange: (value: string) => void;
  onRunShortcut: () => void;
}

export default function EditorPane({ value, onChange, onRunShortcut }: Props) {
  const handleMount: OnMount = (editor, monaco) => {
    // Ctrl/Cmd+Enter runs the current file.
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, onRunShortcut);
  };

  return (
    <Editor
      height="100%"
      theme="vs-dark"
      language="python"
      value={value}
      onChange={(v) => onChange(v ?? '')}
      onMount={handleMount}
      options={{
        fontSize: 13,
        minimap: { enabled: false },
        automaticLayout: true,
        scrollBeyondLastLine: false,
        tabSize: 4,
        renderWhitespace: 'selection',
      }}
    />
  );
}
