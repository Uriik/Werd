import { useEffect, useState, useRef } from 'react';
import { useAppStore } from '../../store';
import FileTreeView from '../explorer/FileTreeView';
import type { FileNode } from '../explorer/FileTreeView';

export default function Sidebar() {
  const workspacePath = useAppStore(state => state.workspacePath);
  const setWorkspacePath = useAppStore(state => state.setWorkspacePath);
  const [fileTree, setFileTree] = useState<FileNode | null>(null);
  
  const [isCreating, setIsCreating] = useState<'file' | 'folder' | null>(null);
  const [createName, setCreateName] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const fetchTree = async () => {
    if (workspacePath && window.electronAPI) {
      const result = await window.electronAPI.readDir(workspacePath);
      if (result.success && result.tree) {
        setFileTree(result.tree);
      }
    }
  };

  useEffect(() => {
    fetchTree();
    const handleRefresh = () => fetchTree();
    window.addEventListener('werd:refresh-tree', handleRefresh);
    return () => window.removeEventListener('werd:refresh-tree', handleRefresh);
  }, [workspacePath]);

  useEffect(() => {
    if (isCreating && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isCreating]);

  const handleOpenFolder = async () => {
    if (window.electronAPI) {
      const result = await window.electronAPI.openWorkspace();
      if (result.success && result.path) {
        setWorkspacePath(result.path);
      }
    }
  };
  
  const handleCreateSubmit = async () => {
    if (!workspacePath || !window.electronAPI || !createName.trim()) {
      setIsCreating(null);
      setCreateName('');
      return;
    }
    
    const targetPath = `${workspacePath}/${createName.trim()}`;
    let result;
    
    if (isCreating === 'file') {
      result = await window.electronAPI.createFile(targetPath);
    } else if (isCreating === 'folder') {
      result = await window.electronAPI.createFolder(targetPath);
    }
    
    if (result?.success) {
      fetchTree();
    } else {
      console.error("Failed to create:", result?.error);
    }
    
    setIsCreating(null);
    setCreateName('');
  };

  const handleCreateKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleCreateSubmit();
    } else if (e.key === 'Escape') {
      setIsCreating(null);
      setCreateName('');
    }
  };

  const [contextMenu, setContextMenu] = useState<{ x: number, y: number, node: FileNode } | null>(null);
  
  useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  const handleContextMenuAction = async (action: string, node: FileNode) => {
    if (!window.electronAPI) return;
    
    if (action === 'delete') {
      const confirmed = window.confirm(`Are you sure you want to delete ${node.name}?`);
      if (confirmed) {
        await window.electronAPI.deleteFile(node.path);
        fetchTree();
      }
    } else if (action === 'rename') {
      const newName = window.prompt(`Rename ${node.name} to:`, node.name);
      if (newName && newName !== node.name) {
        const dirPath = node.path.substring(0, node.path.lastIndexOf(/[/\\]/.exec(node.path)?.[0] || '/'));
        const newPath = `${dirPath}/${newName}`;
        await window.electronAPI.renameFile(node.path, newPath);
        fetchTree();
      }
    } else if (action === 'copy') {
      const nameParts = node.name.split('.');
      const ext = nameParts.length > 1 ? `.${nameParts.pop()}` : '';
      const base = nameParts.join('.');
      const dirPath = node.path.substring(0, node.path.lastIndexOf(/[/\\]/.exec(node.path)?.[0] || '/'));
      const newPath = `${dirPath}/${base} copy${ext}`;
      await window.electronAPI.copyFile(node.path, newPath);
      fetchTree();
    } else if (action === 'copy-path') {
      navigator.clipboard.writeText(node.path);
    }
  };

  return (
    <div className="w-64 flex-shrink-0 flex flex-col border-r border-white/5 glass-panel z-10 relative">
      <div className="p-3 border-b border-white/5 font-semibold text-sm flex justify-between items-center text-gray-300">
        <span>EXPLORER</span>
        <div className="flex space-x-2">
          {workspacePath && (
            <>
              <button onClick={() => setIsCreating('file')} title="New File" className="text-gray-500 hover:text-[#9b30d1] transition-colors">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 13h6m-3-3v6m5 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </button>
              <button onClick={() => setIsCreating('folder')} title="New Folder" className="text-gray-500 hover:text-[#9b30d1] transition-colors">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 13h6m-3-3v6m-9 1V7a2 2 0 012-2h4l2 2h4a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
                </svg>
              </button>
              <button onClick={fetchTree} title="Refresh" className="text-gray-500 hover:text-[#9b30d1] transition-colors">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
              </button>
              <button 
                onClick={() => window.dispatchEvent(new CustomEvent('werd:collapse-all'))} 
                title="Collapse Folders" 
                className="text-gray-500 hover:text-[#9b30d1] transition-colors"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                </svg>
              </button>
            </>
          )}
        </div>
      </div>
      
      <div className="flex-1 overflow-y-auto flex flex-col py-2" onContextMenu={(e) => e.preventDefault()}>
        {!workspacePath ? (
          <div className="flex flex-col items-center justify-center h-full text-center p-4">
            <p className="text-xs text-gray-500 mb-4">You have not yet opened a folder.</p>
            <button 
              onClick={handleOpenFolder}
              className="bg-[#8300B7] hover:bg-[#9b30d1] text-white text-xs py-1.5 px-4 rounded transition-colors"
            >
              Open Folder
            </button>
          </div>
        ) : (
          <div className="w-full">
            <div className="text-[10px] font-bold text-gray-500 px-3 py-1 uppercase tracking-wider mb-1">
              {workspacePath.split(/[/\\]/).pop()}
            </div>
            
            {isCreating && (
              <div className="flex items-center py-1 px-2 pl-4 border border-[#8300B7]/50 bg-black/20 mb-1 mx-1 rounded">
                <div className="w-4 h-4 mr-1 flex items-center justify-center text-gray-500">
                  {isCreating === 'folder' ? (
                    <svg className="w-3 h-3 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                    </svg>
                  ) : (
                    <svg className="w-3 h-3 text-[#9b30d1]/50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                    </svg>
                  )}
                </div>
                <input
                  ref={inputRef}
                  type="text"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  onKeyDown={handleCreateKeyDown}
                  onBlur={() => {
                    if (!createName.trim()) {
                      setIsCreating(null);
                    }
                  }}
                  placeholder={isCreating === 'file' ? 'File name' : 'Folder name'}
                  className="bg-transparent text-xs text-white outline-none w-full"
                />
              </div>
            )}

            {fileTree ? (
              <FileTreeView 
                node={fileTree} 
                onContextMenu={(e, node) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setContextMenu({ x: e.clientX, y: e.clientY, node });
                }}
              />
            ) : (
              <div className="px-3 text-xs text-gray-500 animate-pulse">Loading...</div>
            )}
          </div>
        )}
      </div>

      {contextMenu && (
        <div 
          className="fixed bg-[#1e1e1e] border border-white/10 rounded shadow-xl shadow-black/50 py-1 z-[100] text-xs w-48"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          <button 
            className="w-full text-left px-4 py-1.5 hover:bg-[#8300B7] text-gray-300 hover:text-white transition-colors"
            onClick={() => handleContextMenuAction('rename', contextMenu.node)}
          >
            Rename...
          </button>
          <button 
            className="w-full text-left px-4 py-1.5 hover:bg-[#8300B7] text-gray-300 hover:text-white transition-colors"
            onClick={() => handleContextMenuAction('copy', contextMenu.node)}
          >
            Copy
          </button>
          <button 
            className="w-full text-left px-4 py-1.5 hover:bg-[#8300B7] text-gray-300 hover:text-white transition-colors border-b border-white/5"
            onClick={() => handleContextMenuAction('copy-path', contextMenu.node)}
          >
            Copy Path
          </button>
          <button 
            className="w-full text-left px-4 py-1.5 hover:bg-red-500/80 text-red-400 hover:text-white transition-colors"
            onClick={() => handleContextMenuAction('delete', contextMenu.node)}
          >
            Delete
          </button>
        </div>
      )}
    </div>
  );
}
