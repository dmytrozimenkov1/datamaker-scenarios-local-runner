// Configure the locally bundled monaco-editor so the app works fully offline
// and within the renderer Content-Security-Policy (script-src 'self'). We drive
// Monaco directly (see CodeEditor.tsx) rather than via the CDN loader.
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';

// Python uses a Monarch tokenizer (no dedicated language worker), so the base
// editor worker is all we need.
(self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = {
  getWorker() {
    return new EditorWorker();
  },
};
