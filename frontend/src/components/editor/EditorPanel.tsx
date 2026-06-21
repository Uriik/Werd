import { useEffect, useState, useRef } from 'react';
import Editor, { DiffEditor } from '@monaco-editor/react';
import { useAppStore } from '../../store';
import AgentDiffWidget from './AgentDiffWidget';
import TerminalInstance from './TerminalInstance';

interface EditorPanelProps {
  terminalOpen: boolean;
  setTerminalOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
}

export default function EditorPanel({ terminalOpen, setTerminalOpen }: EditorPanelProps) {
  const openFiles = useAppStore(state => state.openFiles);
  const activeFile = useAppStore(state => state.activeFile);
  const fileContents = useAppStore(state => state.fileContents);
  const diffFiles = useAppStore(state => state.diffFiles);
  const savedFileContents = useAppStore(state => state.savedFileContents);
  const openFile = useAppStore(state => state.openFile);
  const closeFile = useAppStore(state => state.closeFile);
  const setFileContent = useAppStore(state => state.setFileContent);
  const previewFile = useAppStore(state => state.previewFile);
  const terminals = useAppStore(state => state.terminals);
  const activeTerminalId = useAppStore(state => state.activeTerminalId);
  const addTerminal = useAppStore(state => state.addTerminal);
  const removeTerminal = useAppStore(state => state.removeTerminal);
  const setActiveTerminal = useAppStore(state => state.setActiveTerminal);
  const workspacePath = useAppStore(state => state.workspacePath);
  
  const [activeTab, setActiveTab] = useState<'terminal' | 'problems' | 'output'>('terminal');
  const [fileToClose, setFileToClose] = useState<string | null>(null);
  const [showShellDropdown, setShowShellDropdown] = useState(false);
  const [showTerminalDropdown, setShowTerminalDropdown] = useState(false);
  const [terminalHeight, setTerminalHeight] = useState(224); // default 224px (h-56)
  const hasInitialized = useRef(false);

  // Initialize first terminal if none exist
  useEffect(() => {
    if (!hasInitialized.current && terminals.length === 0 && window.electronAPI) {
      hasInitialized.current = true;
      window.electronAPI.terminalCreate(undefined, workspacePath || undefined).then(res => {
        if (res.success && res.termId) {
          addTerminal({ id: res.termId, name: 'powershell' });
        }
      });
    }
  }, [terminals.length, addTerminal, workspacePath]);

  const handleCreateTerminal = async (shell?: string) => {
    if (window.electronAPI) {
      const res = await window.electronAPI.terminalCreate(shell, workspacePath || undefined);
      if (res.success && res.termId) {
        let termName = 'powershell';
        if (shell) {
          termName = shell.split('\\\\').pop()?.split('/').pop()?.split('.')[0] || 'terminal';
        }
        addTerminal({ id: res.termId, name: termName });
      } else {
        alert('Failed to create terminal: ' + res.error);
      }
    }
    setShowShellDropdown(false);
  };

  const handleKillTerminal = () => {
    if (activeTerminalId) {
      if (window.electronAPI) window.electronAPI.terminalKill(activeTerminalId);
      removeTerminal(activeTerminalId);
    }
  };

  const startTerminalResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = terminalHeight;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaY = startY - moveEvent.clientY;
      const newHeight = Math.max(100, Math.min(startHeight + deltaY, window.innerHeight - 150));
      setTerminalHeight(newHeight);
    };

    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
      // Let xterm know about resize after drag ends
      window.dispatchEvent(new Event('resize'));
    };

    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  return (
    <div className="flex flex-col h-full relative z-0">
      {/* Editor Tabs */}
      {openFiles.length > 0 && (
        <div className="flex bg-[#0a0b0e] border-b border-white/5 overflow-x-auto no-scrollbar">
          {openFiles.map(filePath => {
            const fileName = filePath.split(/[/\\]/).pop() || 'Unknown';
            const isActive = filePath === activeFile;
            const isDirty = fileContents[filePath] !== savedFileContents[filePath];
            
            return (
              <div 
                key={filePath}
                className={`flex items-center group cursor-pointer border-r border-white/5 px-4 py-2 min-w-[120px] max-w-[200px] transition-colors
                  ${isActive ? 'bg-[#1e1e1e] border-t-2 border-t-indigo-500 text-indigo-300' : 'bg-black/20 hover:bg-[#1e1e1e] text-gray-500 hover:text-gray-300 border-t-2 border-t-transparent'}`}
                onClick={() => openFile(filePath, fileContents[filePath] || '')}
              >
                <svg className={`w-3.5 h-3.5 mr-2 ${isActive ? 'text-indigo-400' : 'text-gray-600'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
                <span className={`text-xs truncate flex-1 ${filePath === previewFile ? 'italic' : ''}`}>{fileName}</span>
                <div className="ml-2 w-4 h-4 flex items-center justify-center relative">
                  {/* Dirty Dot */}
                  <div className={`w-2 h-2 rounded-full bg-blue-400 ${isDirty ? 'opacity-100' : 'opacity-0'} group-hover:opacity-0 transition-opacity absolute`} />
                  {/* Close X */}
                  <button 
                    className={`p-0.5 rounded-md hover:bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity absolute ${!isDirty && isActive ? 'opacity-100' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isDirty) {
                        setFileToClose(filePath);
                      } else {
                        closeFile(filePath);
                      }
                    }}
                  >
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Editor Main Content */}
      <div className="flex-1 bg-[#1e1e1e] flex flex-col min-h-0 relative">
        {activeFile ? (
          <div className="flex-1 overflow-hidden relative">
            {diffFiles[activeFile] ? (
              <DiffEditor
                height="100%"
                language={(() => {
                  const ext = activeFile.split('.').pop()?.toLowerCase();
                  const langMap: Record<string, string> = {
                    'ts': 'typescript', 'tsx': 'typescript', 'js': 'javascript', 'jsx': 'javascript',
                    'py': 'python', 'json': 'json', 'md': 'markdown', 'html': 'html', 'htm': 'html',
                    'css': 'css', 'scss': 'scss', 'less': 'less', 'vue': 'html',
                    'yaml': 'yaml', 'yml': 'yaml', 'xml': 'xml', 'sql': 'sql',
                    'sh': 'shell', 'bash': 'shell', 'ps1': 'powershell',
                    'java': 'java', 'c': 'c', 'cpp': 'cpp', 'h': 'cpp',
                    'cs': 'csharp', 'go': 'go', 'rs': 'rust', 'rb': 'ruby',
                    'php': 'php', 'swift': 'swift', 'kt': 'kotlin',
                    'toml': 'ini', 'ini': 'ini', 'env': 'ini',
                    'dockerfile': 'dockerfile', 'makefile': 'makefile',
                    'gitignore': 'ini', 'txt': 'plaintext',
                  };
                  return langMap[ext || ''] || 'plaintext';
                })()}
                theme="vs-dark"
                originalModelPath={`werd://original/${activeFile.replace(/\\/g, '/')}`}
                modifiedModelPath={`werd://modified/${activeFile.replace(/\\/g, '/')}`}
                original={diffFiles[activeFile].original}
                modified={diffFiles[activeFile].modified}
                options={{
                  renderSideBySide: true,
                  minimap: { enabled: false },
                  fontSize: 14,
                  fontFamily: '"JetBrains Mono", "Fira Code", monospace',
                  wordWrap: 'on',
                  padding: { top: 16 },
                  scrollBeyondLastLine: false,
                  readOnly: true,
                }}
              />
            ) : (
              <Editor
                height="100%"
                path={activeFile ? `file:///${activeFile.replace(/\\/g, '/')}` : undefined}
              language={(() => {
                const ext = activeFile.split('.').pop()?.toLowerCase();
                const langMap: Record<string, string> = {
                  'ts': 'typescript', 'tsx': 'typescript', 'js': 'javascript', 'jsx': 'javascript',
                  'py': 'python', 'json': 'json', 'md': 'markdown', 'html': 'html', 'htm': 'html',
                  'css': 'css', 'scss': 'scss', 'less': 'less', 'vue': 'html',
                  'yaml': 'yaml', 'yml': 'yaml', 'xml': 'xml', 'sql': 'sql',
                  'sh': 'shell', 'bash': 'shell', 'ps1': 'powershell',
                  'java': 'java', 'c': 'c', 'cpp': 'cpp', 'h': 'cpp',
                  'cs': 'csharp', 'go': 'go', 'rs': 'rust', 'rb': 'ruby',
                  'php': 'php', 'swift': 'swift', 'kt': 'kotlin',
                  'toml': 'ini', 'ini': 'ini', 'env': 'ini',
                  'dockerfile': 'dockerfile', 'makefile': 'makefile',
                  'gitignore': 'ini', 'txt': 'plaintext',
                };
                return langMap[ext || ''] || 'plaintext';
              })()}
              theme="vs-dark"
              value={fileContents[activeFile] || ''}
              onChange={(value) => setFileContent(activeFile, value || '')}
              options={{
                minimap: { enabled: false },
                fontSize: 14,
                fontFamily: '"JetBrains Mono", "Fira Code", monospace',
                wordWrap: 'on',
                padding: { top: 16 },
                scrollBeyondLastLine: false,
                // Disable false squiggly lines
                quickSuggestions: { other: true, comments: false, strings: false },
                renderValidationDecorations: 'on',
              }}
              onMount={(editor, monaco) => {
                // Disable TypeScript/JavaScript diagnostics that cause false errors
                // when files are opened without full project context
                monaco.languages.typescript?.typescriptDefaults?.setDiagnosticsOptions({
                  noSemanticValidation: true,
                  noSyntaxValidation: false,
                });
                monaco.languages.typescript?.javascriptDefaults?.setDiagnosticsOptions({
                  noSemanticValidation: true,
                  noSyntaxValidation: false,
                });

                // Ctrl+S to save
                editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
                  const currentFile = useAppStore.getState().activeFile;
                  if (currentFile) {
                    useAppStore.getState().saveFile(currentFile);
                  }
                });
              }}
              />
            )}
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-gray-500">
            <div className="w-16 h-16 mb-4 opacity-20">
              <svg fill="currentColor" viewBox="0 0 24 24">
                <path d="M11.646 1.155a1.5 1.5 0 0 1 1.708 0l8.146 5.378A1.5 1.5 0 0 1 22 7.78v8.44a1.5 1.5 0 0 1-.5 1.247l-8.146 5.378a1.5 1.5 0 0 1-1.708 0L3.5 17.467A1.5 1.5 0 0 1 3 16.22V7.78a1.5 1.5 0 0 1 .5-1.247l8.146-5.378zM12 2.723L4.5 7.67v8.66L12 2.723l7.5-4.947V7.67L12 2.723z"/>
              </svg>
            </div>
            <p className="text-sm font-medium tracking-wide">WERD - Local LLM IDE</p>
            <p className="text-xs text-gray-600 mt-2">Select a file from the explorer to start editing</p>
          </div>
        )}
        
        {/* Agent Diff Widget Overlay */}
        <AgentDiffWidget />
      </div>
      
      {/* Integrated Terminal */}
      {terminalOpen && (
        <div 
          className="border-t border-black/60 bg-[#1e1e1e] flex flex-col flex-shrink-0 relative"
          style={{ height: terminalHeight }}
        >
          {/* Drag Handle */}
          <div 
            className="absolute top-0 left-0 right-0 h-1 cursor-row-resize z-50 hover:bg-indigo-500/50 -mt-0.5"
            onMouseDown={startTerminalResize}
          />
          
          <div className="flex justify-between items-center px-4 pt-2 border-b border-white/5 relative">
            <div className="flex text-[11px] uppercase tracking-widest text-gray-400 space-x-6">
              <button 
                className={`pb-2 ${activeTab === 'problems' ? 'text-gray-200 border-b border-indigo-500' : 'hover:text-gray-200'}`}
                onClick={() => setActiveTab('problems')}
              >
                PROBLEMS
              </button>
              <button 
                className={`pb-2 ${activeTab === 'output' ? 'text-gray-200 border-b border-indigo-500' : 'hover:text-gray-200'}`}
                onClick={() => setActiveTab('output')}
              >
                OUTPUT
              </button>
              <button 
                className={`pb-2 ${activeTab === 'terminal' ? 'text-gray-200 border-b border-indigo-500' : 'hover:text-gray-200'}`}
                onClick={() => setActiveTab('terminal')}
              >
                TERMINAL
              </button>
            </div>
            
            <div className="flex items-center space-x-1 pb-2">
              {/* Terminal Toolbar (only show when terminal tab is active) */}
              {activeTab === 'terminal' && (
                <div className="flex items-center text-gray-400 mr-4">
                  {/* Terminal Selector Dropdown */}
                  <div className="relative">
                    <button 
                      onClick={() => setShowTerminalDropdown(!showTerminalDropdown)}
                      className="flex items-center space-x-1 hover:bg-white/10 px-2 py-0.5 rounded text-xs transition-colors"
                    >
                      <span>1: {terminals.find(t => t.id === activeTerminalId)?.name || 'terminal'}</span>
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                    </button>
                    {showTerminalDropdown && (
                      <div className="absolute right-0 top-full mt-1 w-48 bg-[#252526] border border-white/10 rounded shadow-lg py-1 z-50 text-xs">
                        {terminals.map((term, idx) => (
                          <div 
                            key={term.id}
                            className={`px-3 py-1.5 cursor-pointer hover:bg-indigo-500/30 flex items-center justify-between
                              ${term.id === activeTerminalId ? 'text-indigo-400' : 'text-gray-300'}`}
                            onClick={() => {
                              setActiveTerminal(term.id);
                              setShowTerminalDropdown(false);
                            }}
                          >
                            <span>{idx + 1}: {term.name}</span>
                            {term.id === activeTerminalId && <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  
                  <div className="w-px h-4 bg-white/10 mx-2"></div>

                  {/* Split Button: + and Shell selector */}
                  <div className="flex items-center">
                    <button 
                      onClick={() => handleCreateTerminal()}
                      className="hover:bg-white/10 p-1 rounded-l transition-colors"
                      title="New Terminal"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                    </button>
                    <div className="relative">
                      <button 
                        onClick={() => setShowShellDropdown(!showShellDropdown)}
                        className="hover:bg-white/10 p-1 rounded-r transition-colors"
                      >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                      </button>
                      {showShellDropdown && (
                        <div className="absolute right-0 top-full mt-1 w-36 bg-[#252526] border border-white/10 rounded shadow-lg py-1 z-50 text-xs">
                          <div className="px-3 py-1 text-gray-500 font-semibold text-[10px] uppercase">Select Default Profile</div>
                          <div className="px-3 py-1.5 cursor-pointer hover:bg-white/10 text-gray-300" onClick={() => handleCreateTerminal('powershell.exe')}>Windows PowerShell</div>
                          <div className="px-3 py-1.5 cursor-pointer hover:bg-white/10 text-gray-300" onClick={() => handleCreateTerminal('cmd.exe')}>Command Prompt</div>
                          <div className="px-3 py-1.5 cursor-pointer hover:bg-white/10 text-gray-300" onClick={() => handleCreateTerminal('wsl.exe')}>WSL (Linux)</div>
                          <div className="px-3 py-1.5 cursor-pointer hover:bg-white/10 text-gray-300" onClick={() => handleCreateTerminal('C:\\\\Program Files\\\\Git\\\\bin\\\\bash.exe')}>Git Bash</div>
                        </div>
                      )}
                    </div>
                  </div>
                  
                  <button 
                    onClick={handleKillTerminal}
                    className="hover:bg-red-500/20 hover:text-red-400 p-1 ml-1 rounded transition-colors"
                    title="Kill Terminal"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                  </button>
                </div>
              )}
              
              <button onClick={() => setTerminalOpen(false)} className="text-gray-500 hover:text-white p-1 rounded hover:bg-white/10 transition-colors">✕</button>
            </div>
          </div>
          
          <div className="flex-1 p-2 overflow-hidden relative">
            {activeTab === 'terminal' && terminals.map(term => (
              <TerminalInstance 
                key={term.id} 
                id={term.id} 
                isActive={activeTerminalId === term.id} 
              />
            ))}
            {activeTab === 'output' && (
              <div className="font-mono text-xs text-gray-300 p-2">Backend logs would appear here...</div>
            )}
            {activeTab === 'problems' && (
              <div className="font-mono text-xs text-gray-500 p-2 italic">No problems detected.</div>
            )}
          </div>
        </div>
      )}

      {/* Unsaved Changes Modal */}
      {fileToClose && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-[#1e1e1e] border border-white/10 rounded-lg p-6 shadow-2xl w-96 flex flex-col items-center text-center">
            <div className="w-12 h-12 rounded-full bg-yellow-500/20 text-yellow-500 flex items-center justify-center mb-4">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-white mb-2">Unsaved Changes</h3>
            <p className="text-sm text-gray-400 mb-6">
              Do you want to save the changes you made to <strong>{fileToClose.split(/[/\\]/).pop()}</strong>? <br/>Your changes will be lost if you don't save them.
            </p>
            <div className="flex space-x-3 w-full">
              <button 
                className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded text-sm font-medium transition-colors"
                onClick={() => {
                  useAppStore.getState().saveFile(fileToClose);
                  closeFile(fileToClose);
                  setFileToClose(null);
                }}
              >
                Save
              </button>
              <button 
                className="flex-1 py-2 bg-white/10 hover:bg-white/20 text-white rounded text-sm font-medium transition-colors"
                onClick={() => {
                  closeFile(fileToClose);
                  setFileToClose(null);
                }}
              >
                Don't Save
              </button>
              <button 
                className="flex-1 py-2 border border-white/20 hover:bg-white/5 text-gray-300 rounded text-sm font-medium transition-colors"
                onClick={() => setFileToClose(null)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
