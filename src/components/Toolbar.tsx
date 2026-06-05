
interface Props {
  fileName: string;
  dirty: boolean;
  isRunning: boolean;
  envReady: boolean;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onRun: () => void;
  onStop: () => void;
  onSetup: () => void;
}

export default function Toolbar(props: Props) {
  const { fileName, dirty, isRunning, envReady } = props;
  return (
    <div className="toolbar">
      <button onClick={props.onNew}>New</button>
      <button onClick={props.onOpen}>Open</button>
      <button onClick={props.onSave} disabled={!dirty}>Save</button>
      <span style={{ width: 8 }} />
      {isRunning ? (
        <button className="danger" onClick={props.onStop}>Stop</button>
      ) : (
        <button className="primary" onClick={props.onRun} disabled={!envReady}>
          Run
        </button>
      )}
      <span className="file-name">
        {fileName}
        {dirty && <span className="dirty"> ●</span>}
      </span>
      <span className="spacer" />
      {!envReady && (
        <button onClick={props.onSetup}>Set up environment</button>
      )}
    </div>
  );
}
