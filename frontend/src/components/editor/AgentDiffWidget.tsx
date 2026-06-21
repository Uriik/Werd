import { useState } from 'react';
import { useAppStore } from '../../store';

export default function AgentDiffWidget() {
  const pendingChanges = useAppStore(state => state.pendingAgentChanges);
  const acceptChange = useAppStore(state => state.acceptChange);
  const rejectChange = useAppStore(state => state.rejectChange);
  
  const [expanded, setExpanded] = useState(false);

  if (pendingChanges.length === 0) return null;

  return (
    <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 bg-[#1e1e1e] border border-white/10 rounded-lg shadow-2xl flex flex-col min-w-[500px] overflow-hidden z-50">
      <div 
        className="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-white/5 transition-colors"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-center space-x-2">
          <svg className={`w-4 h-4 text-gray-400 transition-transform ${expanded ? 'rotate-90' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
          <div className="flex items-center space-x-2 text-xs">
            <span className="text-gray-300 font-medium">{pendingChanges.length} File{pendingChanges.length > 1 ? 's' : ''} With Changes</span>
          </div>
        </div>
        
        <div className="flex items-center space-x-2">
          <button 
            className="text-xs text-gray-400 hover:text-white px-2 py-1 rounded transition-colors"
            onClick={async (e) => {
              e.stopPropagation();
              for (const c of pendingChanges) {
                rejectChange(c.path);
                if (c.threadId) {
                  try {
                    await fetch(`http://localhost:8000/api/v1/workflows/${c.threadId}/resume?status=rejected`, { method: 'POST' });
                  } catch (err) { console.error(err); }
                }
              }
            }}
          >
            Reject all
          </button>
          <button 
            className="text-xs bg-blue-600 hover:bg-blue-500 text-white px-3 py-1 rounded transition-colors shadow-lg"
            onClick={async (e) => {
              e.stopPropagation();
              for (const c of pendingChanges) {
                if (window.electronAPI) {
                  await window.electronAPI.saveFile(c.path, c.content);
                  window.dispatchEvent(new CustomEvent('werd:refresh-tree'));
                }
                acceptChange(c.path);
                if (c.threadId) {
                  try {
                    await fetch(`http://localhost:8000/api/v1/workflows/${c.threadId}/resume?status=approved`, { method: 'POST' });
                  } catch (err) { console.error(err); }
                }
              }
            }}
          >
            Accept all
          </button>
        </div>
      </div>

      {expanded && (
        <div className="flex flex-col max-h-64 overflow-y-auto border-t border-white/5 bg-[#1a1a1a]">
          {pendingChanges.map((change, idx) => (
            <div 
              key={idx} 
              className="flex items-center justify-between px-4 py-2 hover:bg-white/5 group border-b border-white/5 last:border-0 cursor-pointer"
              onClick={async (e) => {
                e.stopPropagation();
                if (window.electronAPI) {
                  const result = await window.electronAPI.readFile(change.path);
                  const original = result.success && result.content ? result.content : '';
                  useAppStore.getState().openDiff(change.path, original, change.content);
                }
              }}
            >
              <div className="flex items-center space-x-3 text-xs">
                <svg className="w-4 h-4 text-orange-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <div className="flex space-x-2">
                  <span className="text-green-400 font-mono">+{change.linesAdded}</span>
                  <span className="text-red-400 font-mono">-{change.linesDeleted}</span>
                </div>
                <span className="text-gray-200">{change.path.split(/[/\\]/).pop()}</span>
                <span className="text-gray-600 truncate max-w-[200px]">{change.path}</span>
              </div>
              <div className="hidden group-hover:flex items-center space-x-1">
                <button 
                  className="p-1 text-gray-400 hover:text-white rounded"
                  onClick={async () => {
                    rejectChange(change.path);
                    if (change.threadId) {
                      try {
                        await fetch(`http://localhost:8000/api/v1/workflows/${change.threadId}/resume?status=rejected`, { method: 'POST' });
                      } catch (err) { console.error(err); }
                    }
                  }}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
                <button 
                  className="p-1 text-gray-400 hover:text-blue-400 rounded"
                  onClick={async () => {
                    if (window.electronAPI) {
                      await window.electronAPI.saveFile(change.path, change.content);
                      window.dispatchEvent(new CustomEvent('werd:refresh-tree'));
                    }
                    acceptChange(change.path);
                    if (change.threadId) {
                      try {
                        await fetch(`http://localhost:8000/api/v1/workflows/${change.threadId}/resume?status=approved`, { method: 'POST' });
                      } catch (err) { console.error(err); }
                    }
                  }}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
