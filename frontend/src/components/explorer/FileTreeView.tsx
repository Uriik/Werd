import { useState, useEffect } from 'react';
import { useAppStore } from '../../store';
import { VscFile, VscMarkdown, VscJson } from 'react-icons/vsc';
import { SiTypescript, SiJavascript, SiPython, SiReact, SiVuedotjs, SiHtml5, SiCss } from 'react-icons/si';

function FileIcon({ name }: { name: string }) {
  const ext = name.split('.').pop()?.toLowerCase();
  
  if (name === 'package.json' || name === 'tsconfig.json') return <VscJson className="w-3.5 h-3.5 text-yellow-400" />;
  
  switch (ext) {
    case 'ts': return <SiTypescript className="w-3 h-3 text-blue-500" />;
    case 'tsx': return <SiReact className="w-3 h-3 text-blue-400" />;
    case 'js': return <SiJavascript className="w-3 h-3 text-yellow-300" />;
    case 'jsx': return <SiReact className="w-3 h-3 text-blue-400" />;
    case 'py': return <SiPython className="w-3 h-3 text-blue-400" />;
    case 'vue': return <SiVuedotjs className="w-3 h-3 text-green-500" />;
    case 'html': return <SiHtml5 className="w-3 h-3 text-orange-500" />;
    case 'css': return <SiCss className="w-3 h-3 text-blue-400" />;
    case 'json': return <VscJson className="w-3.5 h-3.5 text-yellow-400" />;
    case 'md': return <VscMarkdown className="w-3.5 h-3.5 text-blue-300" />;
    default: return <VscFile className="w-3.5 h-3.5 text-gray-400" />;
  }
}

export interface FileNode {
  name: string;
  path: string;
  type: 'file' | 'directory';
  children?: FileNode[];
}

interface FileTreeViewProps {
  node: FileNode;
  level?: number;
  onContextMenu?: (e: React.MouseEvent, node: FileNode) => void;
}

export default function FileTreeView({ node, level = 0, onContextMenu }: FileTreeViewProps) {
  const isDirectory = node.type === 'directory';
  
  const [isOpen, setIsOpen] = useState(() => {
    if (level === 0) return true;
    if (isDirectory) {
      return localStorage.getItem(`werd_expanded_${node.path}`) === 'true';
    }
    return false;
  });
  
  // Collapse event listener
  useEffect(() => {
    const handleCollapseAll = () => {
      if (level !== 0 && isDirectory) {
        setIsOpen(false);
        localStorage.removeItem(`werd_expanded_${node.path}`);
      }
    };
    window.addEventListener('werd:collapse-all', handleCollapseAll);
    return () => window.removeEventListener('werd:collapse-all', handleCollapseAll);
  }, [level, isDirectory, node.path]);
  
  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isDirectory) {
      const nextState = !isOpen;
      setIsOpen(nextState);
      if (nextState) {
        localStorage.setItem(`werd_expanded_${node.path}`, 'true');
      } else {
        localStorage.removeItem(`werd_expanded_${node.path}`);
      }
    }
  };
  
  const handleFileClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isDirectory && window.electronAPI) {
      const result = await window.electronAPI.readFile(node.path);
      if (result.success) {
        // Single click opens as preview (isPreview = true)
        useAppStore.getState().openFile(node.path, result.content || '', true);
      }
    }
  };

  const handleFileDoubleClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isDirectory && window.electronAPI) {
      const result = await window.electronAPI.readFile(node.path);
      if (result.success) {
        // Double click opens as permanent (isPreview = false)
        useAppStore.getState().openFile(node.path, result.content || '', false);
      }
    }
  };

  return (
    <div className="select-none">
      <div 
        className={`flex items-center py-1 px-2 cursor-pointer hover:bg-white/5 transition-colors ${level === 0 ? 'hidden' : ''}`}
        style={{ paddingLeft: `${level * 12}px` }}
        onClick={isDirectory ? handleToggle : handleFileClick}
        onDoubleClick={isDirectory ? undefined : handleFileDoubleClick}
        onContextMenu={(e) => onContextMenu?.(e, node)}
      >
        {/* Indentation indicator icon */}
        <div className="w-4 h-4 mr-1 flex items-center justify-center text-gray-500">
          {isDirectory ? (
            <svg 
              className={`w-3 h-3 transition-transform ${isOpen ? 'rotate-90' : ''}`} 
              fill="none" viewBox="0 0 24 24" stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          ) : (
            <FileIcon name={node.name} />
          )}
        </div>
        
        <span className={`text-xs truncate ${isDirectory ? 'text-gray-300 font-medium' : 'text-gray-400'}`}>
          {node.name}
        </span>
      </div>
      
      {/* Children rendering */}
      {isDirectory && (isOpen || level === 0) && node.children && (
        <div>
          {node.children.map((child, idx) => (
            <FileTreeView key={`${child.path}-${idx}`} node={child} level={level + 1} onContextMenu={onContextMenu} />
          ))}
        </div>
      )}
    </div>
  );
}
