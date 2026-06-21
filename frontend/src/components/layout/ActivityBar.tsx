import { useAppStore } from '../../store';

export default function ActivityBar() {
  const sidebarOpen = useAppStore(state => state.sidebarOpen);
  const setSidebarOpen = useAppStore(state => state.setSidebarOpen);
  const sidebarView = useAppStore(state => state.sidebarView);
  const setSidebarView = useAppStore(state => state.setSidebarView);

  const handleIconClick = (view: 'explorer' | 'search') => {
    if (sidebarOpen && sidebarView === view) {
      setSidebarOpen(false);
    } else {
      setSidebarOpen(true);
      setSidebarView(view);
    }
  };

  return (
    <div className="w-12 flex-shrink-0 flex flex-col items-center py-2 bg-[#0a0a0c] border-r border-[#8300B7]/10 z-20">
      <button 
        className={`p-3 rounded-xl mb-2 transition-all relative group
          ${sidebarOpen && sidebarView === 'explorer' ? 'text-[#9b30d1]' : 'text-gray-500 hover:text-gray-300'}`}
        onClick={() => handleIconClick('explorer')}
        title="Explorer (Ctrl+Shift+E)"
      >
        {sidebarOpen && sidebarView === 'explorer' && (
          <div className="absolute left-0 top-1/4 bottom-1/4 w-0.5 bg-[#8300B7] rounded-r-full shadow-[0_0_8px_rgba(131,0,183,0.8)]" />
        )}
        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7v8a2 2 0 002 2h6M8 7V5a2 2 0 012-2h4.586a1 1 0 01.707.293l4.414 4.414a1 1 0 01.293.707V15a2 2 0 01-2 2h-2M8 7H6a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2v-2" />
        </svg>
      </button>

      <button 
        className={`p-3 rounded-xl transition-all relative group
          ${sidebarOpen && sidebarView === 'search' ? 'text-[#9b30d1]' : 'text-gray-500 hover:text-gray-300'}`}
        onClick={() => handleIconClick('search')}
        title="Search (Ctrl+Shift+F)"
      >
        {sidebarOpen && sidebarView === 'search' && (
          <div className="absolute left-0 top-1/4 bottom-1/4 w-0.5 bg-[#8300B7] rounded-r-full shadow-[0_0_8px_rgba(131,0,183,0.8)]" />
        )}
        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
      </button>
    </div>
  );
}
