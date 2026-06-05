// Heuristic Python symbol scanning shared by the definition and completion
// providers. No scope/flow analysis and no cross-file resolution — just a
// best-effort scan of the current file. A real language server (Pyright/pylsp)
// would replace this for full accuracy.

export type SymbolKind = 'function' | 'class' | 'variable';

export interface SymbolDef {
  name: string;
  kind: SymbolKind;
  line: number; // 1-based
  column: number; // 1-based (start of the identifier)
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Column (1-based) where `name` starts in `line`, searching from `from`. */
function columnOf(line: string, name: string, from = 0): number {
  const idx = line.indexOf(name, from);
  return (idx >= 0 ? idx : 0) + 1;
}

/**
 * Find the single most likely definition line for `word` in the file.
 * Strong definitions (def/class) win over assignments/loop targets.
 */
export function findDefinition(lines: string[], word: string): { line: number; column: number } | null {
  const w = escapeRe(word);
  const patterns: { re: RegExp; rank: number }[] = [
    { re: new RegExp(`^\\s*(?:async\\s+)?def\\s+(${w})\\b`), rank: 0 },
    { re: new RegExp(`^\\s*class\\s+(${w})\\b`), rank: 0 },
    { re: new RegExp(`^\\s*(${w})\\s*(?::[^=\\n]+)?=(?!=)`), rank: 1 },
    { re: new RegExp(`\\bfor\\s+(?:[^\\n]*,\\s*)?(${w})\\b`), rank: 2 },
    { re: new RegExp(`\\bas\\s+(${w})\\b`), rank: 2 },
    { re: new RegExp(`\\bimport\\s+(?:[^\\n]*\\bas\\s+)?(${w})\\b`), rank: 2 },
  ];

  let best: { line: number; column: number; rank: number } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*#/.test(line)) continue;
    for (const { re, rank } of patterns) {
      const m = re.exec(line);
      if (m && m[1] !== undefined) {
        const cand = { line: i + 1, column: columnOf(line, word, m.index), rank };
        if (!best || cand.rank < best.rank) {
          best = cand;
          if (rank === 0) return { line: best.line, column: best.column };
        }
      }
    }
  }
  return best ? { line: best.line, column: best.column } : null;
}

const DEF_RE = /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/;
const CLASS_RE = /^\s*class\s+([A-Za-z_]\w*)/;
const ASSIGN_RE = /^\s*([A-Za-z_]\w*)\s*(?::[^=\n]+)?=(?!=)/;

/** Collect distinct top-level-ish symbols for completion (first occurrence wins). */
export function collectSymbols(lines: string[]): SymbolDef[] {
  const out: SymbolDef[] = [];
  const seen = new Set<string>();
  const push = (name: string, kind: SymbolKind, lineIdx: number, line: string) => {
    if (seen.has(name)) return;
    seen.add(name);
    out.push({ name, kind, line: lineIdx + 1, column: columnOf(line, name) });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*#/.test(line)) continue;
    let m: RegExpExecArray | null;
    if ((m = DEF_RE.exec(line))) push(m[1], 'function', i, line);
    else if ((m = CLASS_RE.exec(line))) push(m[1], 'class', i, line);
    else if ((m = ASSIGN_RE.exec(line))) push(m[1], 'variable', i, line);
  }
  return out;
}
