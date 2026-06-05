import { useEffect, useState } from 'react';
import TerminalView from './TerminalView';

interface Props {
  /** Whether the Terminal dock tab is currently visible. */
  active: boolean;
}

let counter = 0;
function newId(): string {
  return `term-${Date.now()}-${++counter}`;
}

/**
 * Manages multiple terminal sessions: a small tab strip with "+" to open a new
 * terminal and "x" to close one. Each session keeps its own xterm/PTY alive
 * while mounted, so switching sessions preserves scrollback.
 */
export default function TerminalDock({ active }: Props) {
  const [sessions, setSessions] = useState<string[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  // Lazily open the first terminal the first time the dock is revealed.
  useEffect(() => {
    if (active && sessions.length === 0) {
      const id = newId();
      setSessions([id]);
      setActiveId(id);
    }
  }, [active, sessions.length]);

  const addSession = () => {
    const id = newId();
    setSessions((prev) => [...prev, id]);
    setActiveId(id);
  };

  const closeSession = (id: string) => {
    const idx = sessions.indexOf(id);
    const next = sessions.filter((s) => s !== id);
    setSessions(next);
    setActiveId((cur) =>
      cur !== id ? cur : next.length ? next[Math.min(idx, next.length - 1)] : null
    );
    // TerminalView's unmount kills the underlying PTY.
  };

  return (
    <div className="terminal-dock">
      <div className="terminal-tabs">
        {sessions.map((id, i) => (
          <div
            key={id}
            className={`terminal-tab ${id === activeId ? 'active' : ''}`}
            onClick={() => setActiveId(id)}
            title={`Terminal ${i + 1}`}
          >
            <span>Terminal {i + 1}</span>
            <button
              className="terminal-tab-close"
              title="Close terminal"
              onClick={(e) => {
                e.stopPropagation();
                closeSession(id);
              }}
            >
              ×
            </button>
          </div>
        ))}
        <button className="terminal-add" title="New Terminal" onClick={addSession}>
          ＋
        </button>
      </div>

      <div className="terminal-body">
        {sessions.map((id) => (
          <div key={id} className={`terminal-slot ${id === activeId ? '' : 'hidden'}`}>
            <TerminalView id={id} visible={active && id === activeId} />
          </div>
        ))}
        {sessions.length === 0 && (
          <div className="terminal-empty">No terminal open. Click ＋ to start one.</div>
        )}
      </div>
    </div>
  );
}
