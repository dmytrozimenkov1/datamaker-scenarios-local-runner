import { useEffect, useRef, useState } from 'react';
import type { BootstrapProgress, BootstrapPhase } from '../../shared/ipc';

const PHASE_ORDER: BootstrapPhase[] = [
  'checking',
  'creating-workspace',
  'creating-venv',
  'installing-sdk',
  'verifying',
  'ready',
];

function pct(phase: BootstrapPhase): number {
  if (phase === 'error') return 100;
  const i = PHASE_ORDER.indexOf(phase);
  return i < 0 ? 0 : Math.round(((i + 1) / PHASE_ORDER.length) * 100);
}

interface Props {
  onClose: () => void;
  onReady: () => void;
}

export default function BootstrapModal({ onClose, onReady }: Props) {
  const [progress, setProgress] = useState<BootstrapProgress>({
    phase: 'checking',
    message: 'Starting setup…',
    done: false,
  });
  const [log, setLog] = useState<string[]>([]);
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const off = window.api.bootstrap.onProgress((p) => {
      setProgress(p);
      if (p.log) setLog((prev) => [...prev.slice(-400), p.log!]);
      if (p.phase === 'ready') onReady();
    });
    window.api.bootstrap.start();
    return off;
  }, [onReady]);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [log]);

  const isError = progress.phase === 'error';
  const isReady = progress.phase === 'ready';

  return (
    <div className="modal-backdrop">
      <div className="modal">
        <h2>Setting up the Python environment</h2>
        <p>
          First run creates a self-contained virtual environment and installs the
          Datamaker SDK from bundled wheels. This can take a minute.
        </p>

        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${pct(progress.phase)}%` }} />
        </div>
        <div className={`phase-line ${isError ? 'err-text' : ''}`}>
          {isError ? `Error: ${progress.error}` : progress.message}
        </div>

        {log.length > 0 && (
          <div className="log-box" ref={logRef}>
            {log.join('\n')}
          </div>
        )}

        <div className="modal-actions">
          {(isError || isReady) && (
            <button className={isReady ? 'primary' : ''} onClick={onClose}>
              {isReady ? 'Start coding' : 'Close'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
