import { useEffect, useRef, useState } from 'react';
import type { FileNode } from '../../shared/ipc';

interface Props {
  tree: FileNode | null;
  activePath: string | null;
  onOpen: (path: string) => void;
  onRenamed: (oldPath: string, newPath: string) => void;
  onDeleted: (path: string) => void;
  /** Refetch the tree; resolves once the new tree is in state. */
  refresh: () => Promise<void>;
}

interface MenuState {
  x: number;
  y: number;
  node: FileNode;
}

function baseName(p: string): string {
  return p.split(/[\\/]/).pop() || p;
}
function parentDir(p: string): string {
  return p.replace(/[\\/][^\\/]*$/, '');
}

export default function FileTree({ tree, activePath, onOpen, onRenamed, onDeleted, refresh }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [editingPath, setEditingPath] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const editRef = useRef<HTMLInputElement>(null);

  // Expand the root level by default whenever a tree first arrives.
  useEffect(() => {
    if (tree && expanded.size === 0) setExpanded(new Set([tree.path]));
  }, [tree]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (editingPath && editRef.current) {
      editRef.current.focus();
      editRef.current.select();
    }
  }, [editingPath]);

  // Close the context menu on any outside interaction.
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('contextmenu', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('contextmenu', close);
    };
  }, [menu]);

  const toggle = (p: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(p) ? next.delete(p) : next.add(p);
      return next;
    });

  const beginRename = (path: string) => {
    setEditingPath(path);
    setEditValue(baseName(path));
  };

  const commitRename = async (node: FileNode) => {
    const name = editValue.trim();
    setEditingPath(null);
    if (!name || name === node.name) return;
    const res = await window.api.fs.rename(node.path, name);
    if (!res.ok) {
      // eslint-disable-next-line no-alert
      alert(`Rename failed: ${res.error}`);
      return;
    }
    await refresh();
    if (res.path) onRenamed(node.path, res.path);
  };

  const newFile = async (dir: string) => {
    setExpanded((prev) => new Set(prev).add(dir));
    const res = await window.api.fs.createFile(dir, 'untitled.py');
    if (!res.ok || !res.path) {
      if (res.error) alert(`Create failed: ${res.error}`); // eslint-disable-line no-alert
      return;
    }
    await refresh();
    onOpen(res.path);
    beginRename(res.path);
  };

  const newFolder = async (dir: string) => {
    setExpanded((prev) => new Set(prev).add(dir));
    const res = await window.api.fs.createDir(dir, 'new-folder');
    if (!res.ok || !res.path) {
      if (res.error) alert(`Create failed: ${res.error}`); // eslint-disable-line no-alert
      return;
    }
    await refresh();
    beginRename(res.path);
  };

  const remove = async (node: FileNode) => {
    // eslint-disable-next-line no-alert
    if (!confirm(`Delete "${node.name}"? This cannot be undone.`)) return;
    const res = await window.api.fs.delete(node.path);
    if (!res.ok) {
      alert(`Delete failed: ${res.error}`); // eslint-disable-line no-alert
      return;
    }
    await refresh();
    onDeleted(node.path);
  };

  const rootDir = tree?.path ?? '';

  const renderNode = (node: FileNode, depth: number) => {
    const isDir = node.type === 'dir';
    const isOpen = expanded.has(node.path);
    const editing = editingPath === node.path;
    const rowStyle = { paddingLeft: 8 + depth * 12 };

    return (
      <div key={node.path}>
        <div
          className={`tree-row ${node.path === activePath ? 'active' : ''}`}
          style={rowStyle}
          onClick={() => (isDir ? toggle(node.path) : onOpen(node.path))}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setMenu({ x: e.clientX, y: e.clientY, node });
          }}
        >
          <span className="tree-twisty">{isDir ? (isOpen ? '▾' : '▸') : ''}</span>
          <span className={`tree-icon ${isDir ? 'dir' : 'file'}`} />
          {editing ? (
            <input
              ref={editRef}
              className="tree-edit"
              value={editValue}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => setEditValue(e.target.value)}
              onBlur={() => commitRename(node)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename(node);
                else if (e.key === 'Escape') setEditingPath(null);
              }}
            />
          ) : (
            <span className="tree-name">{node.name}</span>
          )}
        </div>
        {isDir && isOpen && node.children?.map((c) => renderNode(c, depth + 1))}
      </div>
    );
  };

  return (
    <div className="explorer">
      <div className="explorer-head">
        <span className="explorer-title">{tree ? tree.name.toUpperCase() : 'EXPLORER'}</span>
        <span className="explorer-actions">
          <button title="New File" onClick={() => rootDir && newFile(rootDir)}>＋</button>
          <button title="New Folder" onClick={() => rootDir && newFolder(rootDir)}>⊞</button>
          <button title="Refresh" onClick={() => refresh()}>⟳</button>
        </span>
      </div>
      <div className="explorer-body">
        {tree?.children && tree.children.length > 0 ? (
          tree.children.map((c) => renderNode(c, 0))
        ) : (
          <div className="explorer-empty">No files yet</div>
        )}
      </div>

      {menu && (
        <ul className="context-menu" style={{ left: menu.x, top: menu.y }}>
          {menu.node.type === 'dir' && (
            <>
              <li onClick={() => newFile(menu.node.path)}>New File</li>
              <li onClick={() => newFolder(menu.node.path)}>New Folder</li>
              <li className="sep" />
            </>
          )}
          {menu.node.type === 'file' && (
            <>
              <li onClick={() => onOpen(menu.node.path)}>Open</li>
              <li onClick={() => newFile(parentDir(menu.node.path))}>New File Here</li>
              <li className="sep" />
            </>
          )}
          <li onClick={() => beginRename(menu.node.path)}>Rename</li>
          <li className="danger" onClick={() => remove(menu.node)}>Delete</li>
        </ul>
      )}
    </div>
  );
}
