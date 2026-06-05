import { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';

interface Props {
  /** Session id matching the main-process PTY. */
  id: string;
  /** Whether this view is the visible/active terminal (drives refit). */
  visible: boolean;
}

/**
 * A single xterm.js view bound to one main-process PTY session (by id). The PTY
 * runs inside the workspace venv. Disposing the view kills its PTY.
 */
export default function TerminalView({ id, visible }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);

  useEffect(() => {
    if (!hostRef.current || termRef.current) return;
    const term = new Terminal({
      fontFamily: 'Consolas, "SFMono-Regular", monospace',
      fontSize: 12.5,
      theme: { background: '#1e1e1e', foreground: '#d4d4d4' },
      cursorBlink: true,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(hostRef.current);
    fit.fit();
    termRef.current = term;
    fitRef.current = fit;

    term.onData((d) => window.api.terminal.write(id, d));

    const offData = window.api.terminal.onData((p) => {
      if (p.id === id) term.write(p.data);
    });
    const offExit = window.api.terminal.onExit((p) => {
      if (p.id === id) {
        term.write('\r\n\x1b[33m[process exited]\x1b[0m\r\n');
      }
    });

    window.api.terminal.start({ id, cols: term.cols, rows: term.rows }).then((res) => {
      if (!res.ok) term.write(`\r\n\x1b[31mFailed to start terminal: ${res.error}\x1b[0m\r\n`);
    });

    const onResize = () => {
      try {
        fit.fit();
        window.api.terminal.resize(id, term.cols, term.rows);
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      offData();
      offExit();
      window.api.terminal.kill(id); // closing the view ends the session
      term.dispose();
      termRef.current = null;
    };
  }, [id]);

  // Refit when this view becomes visible (xterm can't size while display:none).
  useEffect(() => {
    if (!visible || !fitRef.current || !termRef.current) return;
    requestAnimationFrame(() => {
      try {
        fitRef.current!.fit();
        window.api.terminal.resize(id, termRef.current!.cols, termRef.current!.rows);
        termRef.current!.focus();
      } catch {
        /* ignore */
      }
    });
  }, [visible, id]);

  return <div className="terminal-view" ref={hostRef} />;
}
