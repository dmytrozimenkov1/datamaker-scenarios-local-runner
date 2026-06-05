// Force @monaco-editor/react to use the locally bundled monaco-editor instead
// of its default CDN loader. Required for the offline/air-gapped target and to
// satisfy the renderer Content-Security-Policy (script-src 'self').
import * as monaco from 'monaco-editor';
import { loader } from '@monaco-editor/react';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';

// Python uses a Monarch tokenizer (no dedicated language worker), so the base
// editor worker is all we need.
(self as unknown as { MonacoEnvironment: unknown }).MonacoEnvironment = {
  getWorker() {
    return new EditorWorker();
  },
};

loader.config({ monaco });
