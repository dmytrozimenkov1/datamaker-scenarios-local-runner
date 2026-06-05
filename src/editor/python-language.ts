import type * as Monaco from 'monaco-editor';
import { findDefinition, collectSymbols, type SymbolKind } from './python-symbols';

// Python keywords and common builtins offered as completions. This is the
// lightweight, no-language-server path: keyword/builtin completion plus
// same-file symbols. Swap in Pyright/pylsp over LSP for full IntelliSense.
const PY_KEYWORDS = [
  'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break',
  'class', 'continue', 'def', 'del', 'elif', 'else', 'except', 'finally',
  'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal',
  'not', 'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield',
  'match', 'case',
];

const PY_BUILTINS = [
  'abs', 'all', 'any', 'bool', 'bytes', 'callable', 'chr', 'dict', 'dir',
  'enumerate', 'filter', 'float', 'format', 'frozenset', 'getattr', 'hasattr',
  'hash', 'hex', 'id', 'input', 'int', 'isinstance', 'issubclass', 'iter',
  'len', 'list', 'map', 'max', 'min', 'next', 'object', 'open', 'ord', 'pow',
  'print', 'range', 'repr', 'reversed', 'round', 'set', 'setattr', 'sorted',
  'str', 'sum', 'super', 'tuple', 'type', 'vars', 'zip',
];

function symbolKindToMonaco(kind: SymbolKind, monaco: typeof Monaco): Monaco.languages.CompletionItemKind {
  const K = monaco.languages.CompletionItemKind;
  if (kind === 'function') return K.Function;
  if (kind === 'class') return K.Class;
  return K.Variable;
}

function registerDefinitionProvider(monaco: typeof Monaco): Monaco.IDisposable {
  return monaco.languages.registerDefinitionProvider('python', {
    provideDefinition(model, position) {
      const word = model.getWordAtPosition(position);
      if (!word) return null;
      const def = findDefinition(model.getLinesContent(), word.word);
      if (!def) return null;
      // Don't offer a jump to the exact spot the cursor is already on.
      if (def.line === position.lineNumber && Math.abs(def.column - word.startColumn) <= 1) {
        return null;
      }
      return {
        uri: model.uri,
        range: new monaco.Range(def.line, def.column, def.line, def.column + word.word.length),
      };
    },
  });
}

function registerCompletionProvider(monaco: typeof Monaco): Monaco.IDisposable {
  const K = monaco.languages.CompletionItemKind;
  return monaco.languages.registerCompletionItemProvider('python', {
    provideCompletionItems(model, position) {
      const word = model.getWordUntilPosition(position);
      const range = new monaco.Range(
        position.lineNumber,
        word.startColumn,
        position.lineNumber,
        word.endColumn
      );

      const suggestions: Monaco.languages.CompletionItem[] = [];
      const seen = new Set<string>();

      for (const kw of PY_KEYWORDS) {
        seen.add(kw);
        suggestions.push({ label: kw, kind: K.Keyword, insertText: kw, range });
      }
      for (const b of PY_BUILTINS) {
        if (seen.has(b)) continue;
        seen.add(b);
        suggestions.push({ label: b, kind: K.Function, insertText: b, range, detail: 'builtin' });
      }
      // Same-file symbols (functions, classes, variables).
      for (const s of collectSymbols(model.getLinesContent())) {
        if (seen.has(s.name)) continue;
        seen.add(s.name);
        suggestions.push({
          label: s.name,
          kind: symbolKindToMonaco(s.kind, monaco),
          insertText: s.name,
          range,
          detail: s.kind,
        });
      }
      return { suggestions };
    },
  });
}

/** Register all Python editor features. Call once for the app lifetime. */
export function registerPythonLanguageFeatures(monaco: typeof Monaco): Monaco.IDisposable {
  const def = registerDefinitionProvider(monaco);
  const completion = registerCompletionProvider(monaco);
  return {
    dispose() {
      def.dispose();
      completion.dispose();
    },
  };
}
