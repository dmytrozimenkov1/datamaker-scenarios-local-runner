import { useEffect, useRef } from 'react';
import type { RunStatus } from '../../shared/ipc';

export interface OutputLine {
  stream: 'stdout' | 'stderr';
  text: string;
}

interface Props {
  lines: OutputLine[];
  status: RunStatus | null;
}

function statusLabel(s: RunStatus | null): { text: string; cls: string } {
  if (!s) return { text: 'idle', cls: 'status-idle' };
  switch (s.kind) {
    case 'running': return { text: 'running', cls: 'status-running' };
    case 'done': return { text: 'done', cls: 'status-done' };
    case 'failed': return { text: 'failed', cls: 'status-failed' };
    case 'stopped': return { text: 'stopped', cls: 'status-stopped' };
  }
}

export default function OutputPane({ lines, status }: Props) {
  const bodyRef = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);

  const label = statusLabel(status);
  return (
    <div className="output">
      <div className="output-head">
        <span className={`status-chip ${label.cls}`}>{label.text}</span>
        {status?.exitCode !== undefined && status?.exitCode !== null && (
          <span>exit code: {status.exitCode}</span>
        )}
        {status?.durationMs !== undefined && (
          <span>{(status.durationMs / 1000).toFixed(2)}s</span>
        )}
      </div>
      <pre className="output-body" ref={bodyRef}>
        {lines.length === 0
          ? '— Run a script to see output here —'
          : lines.map((l, i) => (
              <span key={i} className={l.stream === 'stderr' ? 'err' : undefined}>
                {l.text}
              </span>
            ))}
      </pre>
    </div>
  );
}
