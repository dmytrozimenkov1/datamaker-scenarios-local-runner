import { useRef, useState } from 'react';

export interface TabItem {
  key: string;
  name: string;
  dirty: boolean;
}

interface Props {
  tabs: TabItem[];
  activeKey: string | null;
  onSelect: (key: string) => void;
  onClose: (key: string) => void;
  onReorder: (fromKey: string, toKey: string) => void;
}

export default function Tabs({ tabs, activeKey, onSelect, onClose, onReorder }: Props) {
  const dragKey = useRef<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);

  if (tabs.length === 0) return null;

  return (
    <div className="tabbar" role="tablist">
      {tabs.map((t) => (
        <div
          key={t.key}
          className={`tab ${t.key === activeKey ? 'active' : ''} ${t.key === overKey ? 'drop-target' : ''}`}
          role="tab"
          aria-selected={t.key === activeKey}
          draggable
          onDragStart={(e) => {
            dragKey.current = t.key;
            e.dataTransfer.effectAllowed = 'move';
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (dragKey.current && dragKey.current !== t.key) setOverKey(t.key);
          }}
          onDragLeave={() => setOverKey((k) => (k === t.key ? null : k))}
          onDrop={(e) => {
            e.preventDefault();
            const from = dragKey.current;
            dragKey.current = null;
            setOverKey(null);
            if (from && from !== t.key) onReorder(from, t.key);
          }}
          onDragEnd={() => {
            dragKey.current = null;
            setOverKey(null);
          }}
          onMouseDown={(e) => {
            // Middle-click closes, like browsers/IDEs.
            if (e.button === 1) {
              e.preventDefault();
              onClose(t.key);
            } else if (e.button === 0) {
              onSelect(t.key);
            }
          }}
          title={t.name}
        >
          <span className="tab-name">{t.name}</span>
          <button
            className="tab-close"
            title="Close"
            onMouseDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              onClose(t.key);
            }}
          >
            {t.dirty ? '●' : '×'}
          </button>
        </div>
      ))}
    </div>
  );
}
