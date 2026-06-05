import { useEffect, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';

/**
 * xterm.js view wired to the main-process PTY. The PTY is started inside the
 * workspace venv (PATH prepended) so `python`/`pip` resolve to the venv and
 * installs land there only.
 */
export default function TerminalPane({ active }: { active: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const startedRef = useRef(false);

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

    term.onData((d) => window.api.terminal.write(d));

    const offData = window.api.terminal.onData((data) => term.write(data));
    const offExit = window.api.terminal.onExit(() => {
      term.write('\r\n\x1b[33m[process exited — restart the app to get a new shell]\x1b[0m\r\n');
    });

    window.api.terminal.start({ cols: term.cols, rows: term.rows }).then((res) => {
      if (!res.ok) {
        term.write(`\r\n\x1b[31mFailed to start terminal: ${res.error}\x1b[0m\r\n`);
      }
      startedRef.current = true;
    });

    const onResize = () => {
      try {
        fit.fit();
        window.api.terminal.resize(term.cols, term.rows);
      } catch { /* ignore */ }
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      offData();
      offExit();
      term.dispose();
      termRef.current = null;
    };
  }, []);

  // Refit when the terminal tab becomes visible (it can't size while hidden).
  useEffect(() => {
    if (active && fitRef.current && termRef.current) {
      requestAnimationFrame(() => {
        try {
          fitRef.current!.fit();
          window.api.terminal.resize(termRef.current!.cols, termRef.current!.rows);
        } catch { /* ignore */ }
      });
    }
  }, [active]);

  return <div className="terminal-pane" ref={hostRef} />;
}
