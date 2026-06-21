import { useEffect } from 'react';
import TopBar from './components/layout/TopBar';
import Sidebar from './components/layout/Sidebar';
import ActivityBar from './components/layout/ActivityBar';
import SearchPanel from './components/explorer/SearchPanel';
import RightPanel from './components/layout/RightPanel';
import EditorPanel from './components/editor/EditorPanel';
import { useSocketIntegration } from './hooks/useSocketIntegration';
import { useAppStore } from './store';

export default function App() {
  const rightPanelOpen = useAppStore(state => state.rightPanelOpen);
  const setRightPanelOpen = useAppStore(state => state.setRightPanelOpen);
  const sidebarOpen = useAppStore(state => state.sidebarOpen);
  const setSidebarOpen = useAppStore(state => state.setSidebarOpen);
  const sidebarView = useAppStore(state => state.sidebarView);
  const terminalOpen = useAppStore(state => state.terminalOpen);
  const setTerminalOpen = useAppStore(state => state.setTerminalOpen);
  
  // Initialize Socket.IO connection
  useSocketIntegration();

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl/Cmd + B: Toggle Sidebar
      if ((e.ctrlKey || e.metaKey) && e.key === 'b') {
        e.preventDefault();
        setSidebarOpen(prev => !prev);
      }
      // Ctrl/Cmd + ` (backtick): Toggle Terminal
      if ((e.ctrlKey || e.metaKey) && e.key === '`') {
        e.preventDefault();
        setTerminalOpen(prev => !prev);
      }
      // Ctrl/Cmd + . : Toggle Right Panel
      if ((e.ctrlKey || e.metaKey) && e.key === '.') {
        e.preventDefault();
        setRightPanelOpen(prev => !prev);
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div className="flex flex-col h-screen overflow-hidden text-gray-100 selection:bg-[#8300B7]/30">
      <TopBar />
      
      <div className="flex flex-1 overflow-hidden pt-8 /* space for frameless topbar */">
        <ActivityBar />
        
        {sidebarOpen && (
          sidebarView === 'explorer' ? <Sidebar /> : <SearchPanel />
        )}
        
        <main className="flex-1 flex flex-col min-w-0 bg-[#0a0b0e] relative">
          <EditorPanel terminalOpen={terminalOpen} setTerminalOpen={setTerminalOpen} />
        </main>

        {rightPanelOpen && (
          <RightPanel onClose={() => setRightPanelOpen(false)} />
        )}
      </div>
    </div>
  );
}
