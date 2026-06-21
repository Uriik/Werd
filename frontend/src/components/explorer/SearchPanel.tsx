import { useState, useEffect } from 'react';
import { useAppStore } from '../../store';

export default function SearchPanel() {
  const workspacePath = useAppStore(state => state.workspacePath);
  const searchQuery = useAppStore(state => state.searchQuery);
  const setSearchQuery = useAppStore(state => state.setSearchQuery);
  const replaceQuery = useAppStore(state => state.replaceQuery);
  const setReplaceQuery = useAppStore(state => state.setReplaceQuery);
  const searchResults = useAppStore(state => state.searchResults);
  const setSearchResults = useAppStore(state => state.setSearchResults);
  const openFile = useAppStore(state => state.openFile);

  const [isSearching, setIsSearching] = useState(false);

  const performSearch = async (query: string) => {
    if (!workspacePath || !window.electronAPI) return;
    if (!query.trim()) {
      setSearchResults([]);
      return;
    }
    
    setIsSearching(true);
    const result = await window.electronAPI.searchFiles(workspacePath, query);
    if (result.success && result.results) {
      setSearchResults(result.results);
    }
    setIsSearching(false);
  };

  // Debounced search on query change
  useEffect(() => {
    const timer = setTimeout(() => {
      performSearch(searchQuery);
    }, 500);
    return () => clearTimeout(timer);
  }, [searchQuery, workspacePath]);

  const handleReplaceAll = async () => {
    if (!workspacePath || !window.electronAPI || !searchQuery) return;
    
    const confirm = window.confirm(`Are you sure you want to replace '${searchQuery}' with '${replaceQuery}' in ${searchResults.length} files?`);
    if (!confirm) return;

    let successCount = 0;
    for (const result of searchResults) {
      const res = await window.electronAPI.replaceInFiles(result.path, searchQuery, replaceQuery);
      if (res.success) successCount++;
    }
    
    if (successCount > 0) {
      performSearch(searchQuery); // Refresh results
    }
  };

  const handleReplaceSingle = async (e: React.MouseEvent, path: string) => {
    e.stopPropagation();
    if (!window.electronAPI || !searchQuery) return;
    const res = await window.electronAPI.replaceInFiles(path, searchQuery, replaceQuery);
    if (res.success) {
      performSearch(searchQuery); // Refresh results
    }
  };

  const handleResultClick = async (path: string) => {
    if (window.electronAPI) {
      const result = await window.electronAPI.readFile(path);
      if (result.success) {
        openFile(path, result.content || '', true); // Open as preview
      }
    }
  };

  // Helper to highlight matches safely
  const renderHighlightedText = (text: string, query: string) => {
    if (!query) return text;
    const parts = text.split(new RegExp(`(${query})`, 'gi'));
    return (
      <span className="truncate">
        {parts.map((part, i) => 
          part.toLowerCase() === query.toLowerCase() ? 
            <span key={i} className="bg-orange-500/40 text-white rounded px-0.5">{part}</span> : 
            part
        )}
      </span>
    );
  };

  return (
    <div className="w-64 flex-shrink-0 flex flex-col border-r border-white/5 glass-panel z-10">
      <div className="p-3 border-b border-white/5 font-semibold text-sm flex justify-between items-center text-gray-300 uppercase tracking-wider">
        <span>Search</span>
      </div>
      
      <div className="p-3 border-b border-white/5 flex flex-col space-y-2">
        {/* Search Input */}
        <div className="relative flex items-center">
          <input 
            type="text" 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search" 
            className="w-full bg-black/30 border border-white/10 rounded px-2 py-1 text-xs text-gray-200 outline-none focus:border-indigo-500/50"
          />
        </div>

        {/* Replace Input */}
        <div className="relative flex items-center">
          <input 
            type="text" 
            value={replaceQuery}
            onChange={(e) => setReplaceQuery(e.target.value)}
            placeholder="Replace" 
            className="w-full bg-black/30 border border-white/10 rounded px-2 py-1 text-xs text-gray-200 outline-none focus:border-indigo-500/50 pr-8"
          />
          <button 
            onClick={handleReplaceAll}
            disabled={!searchQuery || searchResults.length === 0}
            className="absolute right-1 p-1 text-gray-500 hover:text-indigo-400 disabled:opacity-30 disabled:hover:text-gray-500 transition-colors"
            title="Replace All"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
            </svg>
          </button>
        </div>
      </div>
      
      <div className="flex-1 overflow-y-auto flex flex-col py-2">
        {!workspacePath ? (
          <div className="flex flex-col items-center justify-center h-full text-center p-4">
            <p className="text-xs text-gray-500">Open a folder to search.</p>
          </div>
        ) : isSearching ? (
          <div className="px-4 text-xs text-gray-500 animate-pulse">Searching...</div>
        ) : searchResults.length > 0 ? (
          <div className="flex flex-col">
            <div className="px-3 py-1 mb-1 text-[10px] font-bold text-gray-500 uppercase tracking-wider">
              {searchResults.length} files found
            </div>
            {searchResults.map((res, fileIdx) => (
              <div key={fileIdx} className="mb-2">
                <div 
                  className="flex justify-between items-center px-3 py-1 bg-white/5 hover:bg-white/10 cursor-pointer group"
                  onClick={() => handleResultClick(res.path)}
                >
                  <div className="flex items-center truncate">
                    <svg className="w-3.5 h-3.5 mr-1.5 text-gray-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    <span className="text-xs text-gray-300 font-medium truncate">{res.name}</span>
                  </div>
                  <button 
                    onClick={(e) => handleReplaceSingle(e, res.path)}
                    className="opacity-0 group-hover:opacity-100 p-0.5 text-gray-500 hover:text-indigo-400 transition-opacity"
                    title="Replace in file"
                  >
                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
                    </svg>
                  </button>
                </div>
                {res.matches.map((m: any, mIdx: number) => (
                  <div 
                    key={mIdx} 
                    className="flex px-3 py-0.5 hover:bg-white/5 cursor-pointer text-xs"
                    onClick={() => handleResultClick(res.path)}
                  >
                    <span className="text-gray-600 font-mono w-8 text-right flex-shrink-0 mr-2">{m.line}</span>
                    <span className="text-gray-400 truncate font-mono flex-1">
                      {renderHighlightedText(m.text.trim(), searchQuery)}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        ) : searchQuery ? (
          <div className="px-4 text-xs text-gray-500">No results found.</div>
        ) : null}
      </div>
    </div>
  );
}
