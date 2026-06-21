import { useState, useRef, useEffect } from 'react';
import { useAppStore } from '../../store';

export default function TopBar() {
  const activeFile = useAppStore(state => state.activeFile);
  const saveFile = useAppStore(state => state.saveFile);
  const saveAllFiles = useAppStore(state => state.saveAllFiles);
  const [showHealth, setShowHealth] = useState(false);
  const [showModels, setShowModels] = useState(false);
  const [modelInput, setModelInput] = useState('');
  
  // Health Status
  const [ollamaStatus, setOllamaStatus] = useState('Checking...');
  const [ragStatus, setRagStatus] = useState('Checking...');
  
  // Menu State
  const [activeMenu, setActiveMenu] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const backendConnected = useAppStore(state => state.backendConnected);
  const activeModel = useAppStore(state => state.activeModel);
  const tokensUsed = useAppStore(state => state.tokensUsed);
  const downloadingModel = useAppStore(state => state.downloadingModel);
  const setDownloadingModel = useAppStore(state => state.setDownloadingModel);
  const downloadProgress = useAppStore(state => state.downloadProgress);
  
  const setSidebarOpen = useAppStore(state => state.setSidebarOpen);
  const rightPanelOpen = useAppStore(state => state.rightPanelOpen);
  const setRightPanelOpen = useAppStore(state => state.setRightPanelOpen);
  const terminalOpen = useAppStore(state => state.terminalOpen);
  const setTerminalOpen = useAppStore(state => state.setTerminalOpen);
  const setWorkspacePath = useAppStore(state => state.setWorkspacePath);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setActiveMenu(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    let mounted = true;
    const fetchHealth = async () => {
      try {
        const res = await fetch('http://localhost:8000/api/health');
        if (!res.ok) throw new Error('Network response was not ok');
        const data = await res.json();
        if (mounted) {
          const ollamaHealth = typeof data.services?.ollama === 'string' ? data.services.ollama : data.services?.ollama?.status || 'Offline';
          setOllamaStatus(ollamaHealth === 'online' || ollamaHealth === 'healthy' ? 'Online' : 'Offline');
          setRagStatus(data.services?.rag_engine === 'online' ? 'Online' : 'Offline');
        }
      } catch (e) {
        if (mounted) {
          setOllamaStatus('Offline');
          setRagStatus('Offline');
        }
      }
    };
    
    // Initial fetch
    fetchHealth();
    
    // Poll every 10 seconds
    const intervalId = setInterval(fetchHealth, 10000);
    return () => {
      mounted = false;
      clearInterval(intervalId);
    };
  }, []);

  const handlePullModel = async () => {
    if (!modelInput.trim() || downloadingModel) return;
    try {
      setDownloadingModel(modelInput);
      await fetch('http://localhost:8000/api/v1/models/pull', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: modelInput })
      });
      setModelInput('');
    } catch (e) {
      console.error(e);
      setDownloadingModel(null);
    }
  };

  const handleMenuClick = (menu: string) => {
    setActiveMenu(activeMenu === menu ? null : menu);
  };

  const handleOpenFolder = async () => {
    setActiveMenu(null);
    if (window.electronAPI) {
      const result = await window.electronAPI.openWorkspace();
      if (result.success && result.path) {
        const openNew = window.confirm("Do you want to open this folder in a NEW window?\n\nClick 'OK' for New Window, or 'Cancel' to open in the current window.");
        if (openNew) {
          await window.electronAPI.openNewWindow();
          // After opening the window, we would ideally pass the path to it. 
          // Since our backend only supports 1 global workspace path right now, 
          // we'll just set the workspace path here anyway, so the new window sees it.
          setWorkspacePath(result.path);
        } else {
          setWorkspacePath(result.path);
        }
      }
    }
  };

  return (
    <div className="absolute top-0 left-0 right-0 h-8 drag-region flex items-center justify-between px-3 z-50 glass-panel border-b border-white/5">
      <div className="flex items-center">
        <div className="flex items-center space-x-2 text-xs font-semibold text-gray-300 mr-6">
          <span className="w-3 h-3 rounded-full bg-red-500/80 no-drag-region cursor-pointer hover:bg-red-500"></span>
          <span className="w-3 h-3 rounded-full bg-yellow-500/80 no-drag-region cursor-pointer hover:bg-yellow-500"></span>
          <span className="w-3 h-3 rounded-full bg-green-500/80 no-drag-region cursor-pointer hover:bg-green-500"></span>
        </div>
        
        {/* Custom HTML Menu */}
        <div className="flex items-center text-[13px] text-gray-400 no-drag-region" ref={menuRef}>
          <div className="relative">
            <button 
              className={`px-2 py-1 rounded hover:text-gray-200 transition-colors ${activeMenu === 'File' ? 'bg-white/10 text-gray-200' : ''}`}
              onClick={() => handleMenuClick('File')}
            >
              File
            </button>
            {activeMenu === 'File' && (
              <div className="absolute top-full left-0 mt-1 w-48 bg-[#1e1e1e] border border-white/10 rounded-md shadow-2xl py-1 z-50">
                <button className="w-full text-left px-4 py-1.5 hover:bg-indigo-500/20 hover:text-indigo-300 transition-colors" onClick={handleOpenFolder}>Open Folder...</button>
                <div className="h-px bg-white/5 my-1"></div>
                <button 
                  className={`w-full text-left px-4 py-1.5 ${activeFile ? 'hover:bg-indigo-500/20 hover:text-indigo-300' : 'opacity-50 cursor-not-allowed'} transition-colors`}
                  disabled={!activeFile}
                  onClick={() => { activeFile && saveFile(activeFile); setActiveMenu(null); }}
                >
                  Save <span className="float-right opacity-50 text-[10px] mt-0.5">Ctrl+S</span>
                </button>
                <button 
                  className="w-full text-left px-4 py-1.5 hover:bg-indigo-500/20 hover:text-indigo-300 transition-colors"
                  onClick={() => { saveAllFiles(); setActiveMenu(null); }}
                >
                  Save All
                </button>
                <div className="h-px bg-white/5 my-1"></div>
                <button className="w-full text-left px-4 py-1.5 hover:bg-red-500/20 hover:text-red-400 transition-colors" onClick={() => window.close()}>Exit</button>
              </div>
            )}
          </div>
          
          <div className="relative">
            <button 
              className={`px-2 py-1 rounded hover:text-gray-200 transition-colors ${activeMenu === 'Edit' ? 'bg-white/10 text-gray-200' : ''}`}
              onClick={() => handleMenuClick('Edit')}
            >
              Edit
            </button>
            {activeMenu === 'Edit' && (
              <div className="absolute top-full left-0 mt-1 w-48 bg-[#1e1e1e] border border-white/10 rounded-md shadow-2xl py-1 z-50">
                <button className="w-full text-left px-4 py-1.5 hover:bg-indigo-500/20 hover:text-indigo-300 transition-colors">Undo</button>
                <button className="w-full text-left px-4 py-1.5 hover:bg-indigo-500/20 hover:text-indigo-300 transition-colors">Redo</button>
              </div>
            )}
          </div>
          
          <div className="relative">
            <button 
              className={`px-2 py-1 rounded hover:text-gray-200 transition-colors ${activeMenu === 'View' ? 'bg-white/10 text-gray-200' : ''}`}
              onClick={() => handleMenuClick('View')}
            >
              View
            </button>
            {activeMenu === 'View' && (
              <div className="absolute top-full left-0 mt-1 w-48 bg-[#1e1e1e] border border-white/10 rounded-md shadow-2xl py-1 z-50">
                <button className="w-full text-left px-4 py-1.5 hover:bg-indigo-500/20 hover:text-indigo-300 transition-colors" onClick={() => { setSidebarOpen(p => !p); setActiveMenu(null); }}>Toggle Sidebar</button>
                <button className="w-full text-left px-4 py-1.5 hover:bg-indigo-500/20 hover:text-indigo-300 transition-colors" onClick={() => { setRightPanelOpen(p => !p); setActiveMenu(null); }}>Toggle Right Panel</button>
                <button className="w-full text-left px-4 py-1.5 hover:bg-indigo-500/20 hover:text-indigo-300 transition-colors" onClick={() => { setTerminalOpen(p => !p); setActiveMenu(null); }}>Toggle Terminal</button>
              </div>
            )}
          </div>
        </div>
      </div>
      
      <div className="text-xs font-mono text-gray-400 opacity-80 pointer-events-none absolute left-1/2 -translate-x-1/2">
        WERD - Local LLM IDE
      </div>
      
      <div className="flex items-center space-x-3 text-xs no-drag-region relative">
        {/* Terminal Quick Toggle */}
        <button 
          onClick={() => setTerminalOpen(p => !p)}
          className={`flex items-center justify-center w-6 h-6 rounded border transition-colors ${terminalOpen ? 'bg-white/10 text-white border-white/20' : 'bg-transparent text-gray-500 border-transparent hover:text-gray-300 hover:bg-white/5'}`}
          title="Toggle Terminal"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        </button>

        {/* Chat / RightPanel Quick Toggle */}
        <button 
          onClick={() => setRightPanelOpen(p => !p)}
          className={`flex items-center justify-center w-6 h-6 rounded border transition-colors ${!rightPanelOpen ? 'bg-[#8300B7]/20 text-[#c084fc] border-[#8300B7]/30 hover:bg-[#8300B7]/30 animate-pulse' : 'bg-white/10 text-white border-white/20'}`}
          title="Reabrir Chat"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
          </svg>
        </button>

        {/* Backend Status (Clickable for Health Dashboard) */}
        <button 
          onClick={() => { setShowHealth(!showHealth); setShowModels(false); }}
          className={`flex items-center space-x-1 px-2 py-0.5 rounded-full border transition-colors ${backendConnected ? 'bg-green-500/10 text-green-400 border-green-500/20 hover:bg-green-500/20' : 'bg-red-500/10 text-red-400 border-red-500/20 hover:bg-red-500/20'}`}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${backendConnected ? 'bg-green-400 animate-pulse' : 'bg-red-400'}`}></span>
          <span>{backendConnected ? 'Connected' : 'Offline'}</span>
        </button>
        
        {/* Model Status (Clickable for Downloader) */}
        <button 
          onClick={() => { setShowModels(!showModels); setShowHealth(false); }}
          className="flex items-center space-x-1 px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 hover:bg-indigo-500/20 transition-colors"
        >
          {downloadingModel ? (
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse"></span>
          ) : null}
          <span>{downloadingModel ? `Pulling ${downloadingModel}...` : activeModel}</span>
        </button>
        
        {/* Model Downloader Dropdown */}
        {showModels && (
          <div className="absolute top-full right-0 mt-2 w-72 bg-[#1e1e1e] border border-white/10 rounded-lg shadow-2xl p-4 z-50 glass-panel">
            <h3 className="text-gray-300 font-semibold mb-3 border-b border-white/5 pb-2">Model Manager</h3>
            
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-gray-400 mb-1">PULL NEW MODEL</label>
                <div className="flex space-x-2">
                  <input 
                    type="text" 
                    value={modelInput}
                    onChange={(e) => setModelInput(e.target.value)}
                    placeholder="e.g. qwen2.5-coder:7b"
                    className="flex-1 bg-black/20 border border-white/10 rounded px-2 text-sm text-gray-200 outline-none focus:border-indigo-500/50 font-mono"
                    disabled={!!downloadingModel}
                  />
                  <button 
                    onClick={handlePullModel}
                    disabled={!!downloadingModel || !modelInput.trim()}
                    className={`px-3 py-1 rounded text-xs font-semibold transition-colors
                      ${(!!downloadingModel || !modelInput.trim()) ? 'bg-indigo-600/50 text-white/50 cursor-not-allowed' : 'bg-indigo-600 hover:bg-indigo-500 text-white'}`}
                  >
                    Pull
                  </button>
                </div>
              </div>

              {downloadingModel && (
                <div className="mt-3 p-2 bg-black/30 rounded border border-white/5">
                  <div className="flex justify-between text-[10px] text-gray-400 mb-1">
                    <span className="truncate">{downloadProgress?.status || 'Connecting to Ollama...'}</span>
                    {downloadProgress?.total ? (
                      <span>{Math.round((downloadProgress.completed || 0) / downloadProgress.total * 100)}%</span>
                    ) : null}
                  </div>
                  {downloadProgress?.total ? (
                    <div className="w-full bg-white/5 rounded-full h-1.5">
                      <div 
                        className="bg-indigo-500 h-1.5 rounded-full transition-all duration-300"
                        style={{ width: `${Math.round((downloadProgress.completed || 0) / downloadProgress.total * 100)}%` }}
                      ></div>
                    </div>
                  ) : (
                    <div className="w-full bg-white/5 rounded-full h-1.5 overflow-hidden">
                      <div className="bg-indigo-500 h-1.5 w-1/2 rounded-full animate-[pulse_1.5s_ease-in-out_infinite] translate-x-1/2"></div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
        
        {/* Health Dashboard Dropdown */}
        {showHealth && (
          <div className="absolute top-full right-0 mt-2 w-64 bg-[#1e1e1e] border border-white/10 rounded-lg shadow-2xl p-4 z-50 glass-panel">
            <h3 className="text-gray-300 font-semibold mb-3 border-b border-white/5 pb-2">System Health</h3>
            
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-gray-400">FastAPI Backend</span>
                <span className={backendConnected ? 'text-green-400' : 'text-red-400'}>{backendConnected ? 'Online' : 'Offline'}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-gray-400">Ollama API</span>
                <span className={ollamaStatus === 'Online' ? 'text-green-400' : ollamaStatus === 'Offline' ? 'text-red-400' : 'text-yellow-400'}>
                  {ollamaStatus}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-gray-400">RAG Engine</span>
                <span className={ragStatus === 'Online' ? 'text-green-400' : ragStatus === 'Offline' ? 'text-red-400' : 'text-yellow-400'}>
                  {ragStatus}
                </span>
              </div>
              
              <div className="mt-4 pt-3 border-t border-white/5">
                <h4 className="text-gray-400 text-[10px] uppercase tracking-wider mb-2">Token Economy (Session)</h4>
                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Tokens Generated</span>
                  <span className="text-indigo-400 font-mono">
                    {new Intl.NumberFormat('en-US').format(tokensUsed)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
