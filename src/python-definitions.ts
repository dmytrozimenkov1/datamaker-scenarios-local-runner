import type * as Monaco from 'monaco-editor';

// Lightweight, same-file "Go to Definition" for Python.
//
// Monaco's Python support is syntax-only (a Monarch tokenizer), so there's no
// real symbol resolution. This provider scans the current file for the most
// likely definition of the clicked identifier — `def`, `class`, plain/typed
// assignments, `for` targets, `with ... as`, and import aliases. It is a
// heuristic (no scope/flow analysis, no cross-file), but covers the common
// "jump to where this was defined" case. For full accuracy a Python language
// server (Pyright/pylsp over LSP) would be the next step.

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface Candidate {
  line: number; // 1-based
  column: number; // 1-based
  rank: number; // lower = stronger definition
}

function findDefinition(lines: string[], word: string): Candidate | null {
  const w = escapeRe(word);
  const patterns: { re: RegExp; rank: number }[] = [
    { re: new RegExp(`^\\s*(?:async\\s+)?def\\s+(${w})\\b`), rank: 0 }, // function
    { re: new RegExp(`^\\s*class\\s+(${w})\\b`), rank: 0 }, // class
    { re: new RegExp(`^\\s*(${w})\\s*(?::[^=\\n]+)?=(?!=)`), rank: 1 }, // x = / x: T =
    { re: new RegExp(`\\bfor\\s+(?:[^\\n]*,\\s*)?(${w})\\b`), rank: 2 }, // for x in / for a, x in
    { re: new RegExp(`\\bas\\s+(${w})\\b`), rank: 2 }, // with ... as x / except ... as x
    { re: new RegExp(`\\bimport\\s+(?:[^\\n]*\\bas\\s+)?(${w})\\b`), rank: 2 }, // import x / import y as x
  ];

  let best: Candidate | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Skip obvious comment lines.
    if (/^\s*#/.test(line)) continue;
    for (const { re, rank } of patterns) {
      const m = re.exec(line);
      if (m && m[1] !== undefined) {
        // Column = where the captured identifier starts.
        const idx = line.indexOf(word, m.index);
        const column = (idx >= 0 ? idx : 0) + 1;
        const cand: Candidate = { line: i + 1, column, rank };
        if (!best || cand.rank < best.rank) {
          best = cand;
          if (rank === 0) return best; // can't beat a def/class
        }
      }
    }
  }
  return best;
}

export function registerPythonDefinition(monaco: typeof Monaco): Monaco.IDisposable {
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
        range: new monaco.Range(
          def.line,
          def.column,
          def.line,
          def.column + word.word.length
        ),
      };
    },
  });
}
