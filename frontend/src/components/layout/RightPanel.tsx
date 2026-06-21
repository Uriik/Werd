import { useState, useEffect } from 'react';
import { useAppStore } from '../../store';
import ReactMarkdown from 'react-markdown';

import CustomSelect from '../common/CustomSelect';

interface RightPanelProps {
  onClose: () => void;
}

export default function RightPanel({ onClose }: RightPanelProps) {
  const [activeTab, setActiveTab] = useState<'spec' | 'chat'>('chat');
  const [panelWidth, setPanelWidth] = useState(320); // Default width
  const [showHistoryDropdown, setShowHistoryDropdown] = useState(false);
  
  const conversations = useAppStore(state => state.conversations);
  const loadConversations = useAppStore(state => state.loadConversations);
  const loadConversation = useAppStore(state => state.loadConversation);
  const startNewConversation = useAppStore(state => state.startNewConversation);
  const deleteConversation = useAppStore(state => state.deleteConversation);
  const currentThreadId = useAppStore(state => state.currentThreadId);
  
  useEffect(() => {
    loadConversations();
  }, [loadConversations]);
  
  // Agent Chat State
  const [chatInput, setChatInput] = useState('');
  const [targetAgent, setTargetAgent] = useState('Ask');
  const [showContextPopover, setShowContextPopover] = useState(false);
  
  // Spec Workflow State
  const [taskType, setTaskType] = useState('feature');
  const [targetLanguage, setTargetLanguage] = useState('Python');
  const [maxIterations, setMaxIterations] = useState('1');
  const [specInput, setSpecInput] = useState('');
  
  // Vault State
  const [vaultPath, setVaultPath] = useState('');
  const [vaultSkillsCount, setVaultSkillsCount] = useState(0);
  const [vaultSyncing, setVaultSyncing] = useState(false);
  
  const agentStatus = useAppStore(state => state.agentStatus);
  const chatMessages = useAppStore(state => state.chatMessages);
  const currentTokensUsed = useAppStore(state => state.currentTokensUsed);
  const maxContextTokens = useAppStore(state => state.maxContextTokens);
  
  // Calculate dynamic token usage including current input
  const estimatedInputTokens = Math.ceil(chatInput.length / 4);
  const displayTokens = currentTokensUsed + estimatedInputTokens;
  
  const tokenPercentage = Math.round((displayTokens / maxContextTokens) * 100);
  
  const isRunning = agentStatus !== 'idle' && !agentStatus.endsWith('completed') && !agentStatus.includes('error') && !agentStatus.includes('workflow_complete') && !agentStatus.includes('waiting_for_user');

  const handleSendMessage = async () => {
    if (!chatInput.trim() || isRunning) return;
    const messageContent = chatInput;
    setChatInput('');
    
    // Add human message immediately
    useAppStore.getState().addChatMessage({
      role: 'human',
      content: messageContent,
      timestamp: new Date().toISOString()
    });
    
    // Set loading state
    useAppStore.getState().setAgentStatus('thinking');
    
    try {
      const activeModel = useAppStore.getState().activeModel;
      const response = await fetch('http://localhost:8000/api/v1/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: messageContent,
          target_agent: targetAgent,
          model: activeModel,
          conversation_id: currentThreadId,
          workspace_path: useAppStore.getState().workspacePath || undefined
        })
      });
      
      const data = await response.json();
      
      if (response.ok) {
        if (data.conversation_id && data.conversation_id !== currentThreadId) {
          useAppStore.getState().setCurrentThreadId(data.conversation_id);
          useAppStore.getState().loadConversations();
        }
        
        useAppStore.getState().addChatMessage({
          role: 'assistant',
          name: data.target_agent,
          content: `${data.response}\n\n[Response time: ${data.time_ms}ms]`,
          timestamp: new Date().toISOString(),
          tool_calls: data.tool_calls || [],
          tool_results: data.tool_results || []
        });
        
        if (data.tokens_used) {
          const prev = useAppStore.getState().currentTokensUsed;
          useAppStore.getState().setCurrentTokensUsed(prev + data.tokens_used);
        }
      } else {
        throw new Error(data.detail || 'Failed to get response');
      }
    } catch (e: any) {
      useAppStore.getState().addChatMessage({
        role: 'system',
        name: 'System Error',
        content: `Error: ${e.message}`,
        timestamp: new Date().toISOString()
      });
    } finally {
      useAppStore.getState().setAgentStatus('idle');
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = panelWidth;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      // Calculate delta. Dragging left increases width, dragging right decreases width
      const deltaX = startX - moveEvent.clientX;
      const newWidth = Math.max(250, Math.min(800, startWidth + deltaX));
      setPanelWidth(newWidth);
    };

    const handleMouseUp = () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  return (
    <div 
      className="flex-shrink-0 flex flex-col border-l border-white/5 glass-panel z-10 relative"
      style={{ width: `${panelWidth}px` }}
    >
      {/* Resizer Handle */}
      <div 
        className="absolute top-0 bottom-0 left-0 w-1 cursor-col-resize hover:bg-[#8300B7]/50 z-50 transition-colors"
        onMouseDown={handleMouseDown}
      />
      
      <div className="flex border-b border-white/5">
        <button 
          className={`flex-1 py-3 text-xs font-semibold tracking-wider transition-colors ${activeTab === 'spec' ? 'text-[#9b30d1] border-b-2 border-[#8300B7]' : 'text-gray-500 hover:text-gray-300'}`}
          onClick={() => setActiveTab('spec')}
        >
          SPEC & SKILLS
        </button>
        <button 
          className={`flex-1 py-3 text-xs font-semibold tracking-wider transition-colors ${activeTab === 'chat' ? 'text-[#9b30d1] border-b-2 border-[#8300B7]' : 'text-gray-500 hover:text-gray-300'}`}
          onClick={() => setActiveTab('chat')}
        >
          AGENT CHAT
        </button>
        <div className="flex relative items-center border-l border-white/5">
          <button 
            onClick={() => startNewConversation()}
            className="px-3 text-gray-400 hover:text-[#9b30d1] border-r border-white/5"
            title="New Chat"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
          
          <button 
            onClick={() => setShowHistoryDropdown(!showHistoryDropdown)}
            className={`px-3 ${showHistoryDropdown ? 'text-[#9b30d1] bg-white/5' : 'text-gray-400 hover:text-[#9b30d1]'} transition-colors`}
            title="Chat History"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </button>
          
          {showHistoryDropdown && (
            <div className="absolute top-full right-0 mt-1 w-72 bg-[#1e1e1e] border border-white/10 rounded-lg shadow-xl shadow-black/50 z-50 overflow-hidden">
              <div className="p-2 border-b border-white/5 bg-black/20">
                <span className="text-xs font-semibold text-gray-300 px-2">Chat History</span>
              </div>
              <div className="max-h-64 overflow-y-auto">
                {conversations.length === 0 ? (
                  <div className="p-4 text-center text-xs text-gray-500">No recent conversations</div>
                ) : (
                  conversations.map((conv) => (
                    <div 
                      key={conv.id}
                      onClick={() => {
                        loadConversation(conv.id);
                        setShowHistoryDropdown(false);
                        if (conv.is_workflow) setActiveTab('chat');
                      }}
                      className={`group flex items-center justify-between p-3 cursor-pointer hover:bg-white/5 transition-colors border-b border-white/5 last:border-0 ${currentThreadId === conv.id ? 'bg-[#8300B7]/10' : ''}`}
                    >
                      <div className="flex items-center space-x-3 overflow-hidden">
                        {conv.is_workflow ? (
                          <svg className="w-3.5 h-3.5 text-[#9b30d1] flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" /></svg>
                        ) : (
                          <svg className="w-3.5 h-3.5 text-gray-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
                        )}
                        <span className="text-xs text-gray-300 truncate">{conv.title}</span>
                      </div>
                      <button 
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteConversation(conv.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 text-gray-500 hover:text-red-400 transition-colors"
                      >
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
        <button 
          onClick={onClose}
          className="px-3 text-gray-500 hover:text-gray-300 border-l border-white/5"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      
      {/* Spec & Skills Tab */}
      {activeTab === 'spec' && (
        <div className="flex-1 overflow-y-auto p-4 flex flex-col space-y-4">
          <div className="space-y-3">
            <CustomSelect 
              label="TASK TYPE"
              value={taskType}
              onChange={setTaskType}
              options={[
                { label: 'Feature Implementation', value: 'feature' },
                { label: 'Refactoring', value: 'refactoring' },
                { label: 'Bug Fix', value: 'bugfix' }
              ]}
            />
            <div className="flex space-x-3">
              <div className="flex-1">
                <CustomSelect 
                  label="TARGET LANGUAGE"
                  value={targetLanguage}
                  onChange={setTargetLanguage}
                  options={[
                    { label: 'Python', value: 'Python' },
                    { label: 'Java', value: 'Java' },
                    { label: 'TypeScript', value: 'TypeScript' },
                    { label: 'Go', value: 'Go' }
                  ]}
                />
              </div>
              <div className="flex-1">
                <CustomSelect 
                  label="MAX ITERATIONS"
                  value={maxIterations}
                  onChange={setMaxIterations}
                  options={[
                    { label: '1 Iteration', value: '1' },
                    { label: '2 Iterations', value: '2' },
                    { label: '3 Iterations', value: '3' },
                    { label: '5 Iterations', value: '5' }
                  ]}
                />
              </div>
            </div>
          </div>
          
          <div className="flex-1 flex flex-col">
            <label className="block text-xs font-semibold text-gray-400 mb-1">SPECIFICATION (DEMANDA)</label>
            <textarea 
              className="flex-1 w-full bg-black/20 border border-white/10 rounded p-2 text-sm text-gray-200 outline-none focus:border-[#8300B7]/50 resize-none font-mono"
              placeholder="Describe what you want the agents to build..."
              value={specInput}
              onChange={(e) => setSpecInput(e.target.value)}
            ></textarea>
          </div>
          
          <div>
            <label className="block text-xs font-semibold text-gray-400 mb-1">OBSIDIAN VAULT</label>
            <div className="flex items-center space-x-2">
              <input 
                type="text"
                className="flex-1 bg-black/20 border border-white/10 rounded px-2 py-1.5 text-xs text-gray-300 outline-none focus:border-[#8300B7]/50 font-mono truncate"
                placeholder="Select your Obsidian vault folder..."
                value={vaultPath}
                readOnly
              />
              <button 
                className="px-2 py-1.5 bg-[#8300B7]/20 text-[#c084fc] rounded border border-[#8300B7]/30 hover:bg-[#8300B7]/30 text-xs flex-shrink-0"
                onClick={async () => {
                  if (window.electronAPI?.selectFolder) {
                    const result = await window.electronAPI.selectFolder();
                    if (result.success && result.path) {
                      setVaultPath(result.path);
                      setVaultSyncing(true);
                      try {
                        const res = await fetch('http://localhost:8000/api/v1/vault/set-path', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ path: result.path })
                        });
                        const data = await res.json();
                        setVaultSkillsCount(data.skills_discovered || 0);
                      } catch (e) {
                        console.error('Failed to set vault path:', e);
                      } finally {
                        setVaultSyncing(false);
                      }
                    }
                  }
                }}
              >
                📂
              </button>
            </div>
            {vaultPath && (
              <div className="mt-1 text-[10px] text-gray-500">
                {vaultSyncing ? (
                  <span className="text-yellow-400">Syncing skills...</span>
                ) : (
                  <span>{vaultSkillsCount} skills loaded</span>
                )}
              </div>
            )}
          </div>
          
          <div>
            <label className="block text-xs font-semibold text-gray-400 mb-1">LOADED SKILLS</label>
            <div className="flex flex-wrap gap-1">
              <span className="text-[10px] bg-[#8300B7]/20 text-[#c084fc] px-2 py-1 rounded-full border border-[#8300B7]/30">FastAPI Templates</span>
              <span className="text-[10px] bg-[#8300B7]/20 text-[#c084fc] px-2 py-1 rounded-full border border-[#8300B7]/30">Langgraph Human In The Loop</span>
              <button className="text-[10px] bg-white/5 text-gray-400 px-2 py-1 rounded-full border border-white/10 hover:bg-white/10">+</button>
            </div>
          </div>
          
          <button 
            disabled={isRunning || !specInput.trim()}
            onClick={async () => {
              if (isRunning || !specInput.trim()) return;
              useAppStore.getState().setAgentStatus('thinking');
              try {
                const res = await fetch('http://localhost:8000/api/v1/workflows', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    spec: specInput,
                    task_type: taskType,
                    target_language: targetLanguage,
                    max_iterations: parseInt(maxIterations),
                    workspace_path: useAppStore.getState().workspacePath || undefined
                  })
                });
                const data = await res.json();
                if (data.thread_id && data.thread_id !== currentThreadId) {
                  useAppStore.getState().setCurrentThreadId(data.thread_id);
                  useAppStore.getState().loadConversations();
                }
                
                // Switch to chat tab to see the agent working - REMOVED per user request
                // setActiveTab('chat');
              } catch (e) {
                console.error(e);
              }
            }}
            className={`w-full py-2 rounded font-medium text-sm transition-colors flex items-center justify-center space-x-2 
              ${(isRunning || !specInput.trim()) ? 'bg-[#8300B7]/50 text-white/50 cursor-not-allowed' : 'bg-[#8300B7] hover:bg-[#8300B7] text-white shadow-[0_0_15px_rgba(131,0,183,0.3)]'}`}
          >
            {isRunning && (
              <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
            )}
            <span>{isRunning ? 'Running Workflow...' : 'Run Workflow'}</span>
          </button>
        </div>
      )}
      
      {/* Agent Chat Tab */}
      {activeTab === 'chat' && (
        <div className="flex flex-col absolute top-[45px] bottom-0 left-0 right-0">
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {chatMessages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-gray-500 text-sm">
                No active session. Type below to start.
              </div>
            ) : (
              chatMessages.map((msg, idx) => {
                const isError = msg.role === 'system' && msg.content?.toLowerCase?.().includes('error');
                const isUser = msg.role === 'human' || msg.role === 'user';
                return (
                  <div key={idx} className={`w-full flex ${isUser ? 'justify-end' : 'justify-start'} mb-4`}>
                    <div className={`flex flex-col max-w-[85%] ${isUser ? 'items-end' : 'items-start'}`}>
                      {!isUser && (
                        <div className="flex items-center space-x-2 mb-1 pl-1">
                          {msg.role === 'tool' ? (
                            <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                          ) : (
                            <div className="w-5 h-5 rounded bg-blue-600 flex items-center justify-center text-white text-[10px] font-bold">W</div>
                          )}
                          <span className="text-xs font-semibold text-gray-300">{msg.name || (msg.role === 'assistant' ? 'WERD' : msg.role)}</span>
                        </div>
                      )}
                      
                      <div className={`p-3 text-[13px] ${
                        isUser
                          ? 'bg-[#8300B7]/80 text-white rounded-2xl rounded-tr-sm shadow-md' 
                          : msg.role === 'tool'
                            ? 'text-gray-400 pl-7'
                            : isError 
                              ? 'text-red-400 pl-7' 
                              : 'text-gray-200 pl-7 leading-relaxed'
                      }`}>
                        {msg.content && (
                          isUser ? (
                            <div className="whitespace-pre-wrap">{msg.content}</div>
                          ) : (
                            <div className="prose prose-invert prose-sm max-w-none">
                              <ReactMarkdown>{typeof msg.content === 'object' ? JSON.stringify(msg.content) : msg.content}</ReactMarkdown>
                            </div>
                          )
                        )}
                      </div>
                    {Array.isArray(msg.tool_calls) && msg.tool_calls.map((tc: any, tcIdx: number) => {
                      let parsedArgs: any = {};
                      try {
                        parsedArgs = typeof tc.function?.arguments === 'string' 
                          ? JSON.parse(tc.function.arguments) 
                          : (tc.function?.arguments || {});
                      } catch (e) {}
                      
                      const fname = tc.function?.name;
                      let label = <span>Used <span className="text-purple-400">{fname}</span></span>;
                      let icon = <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>;

                      if (fname === 'propose_file_edit') {
                        const filename = parsedArgs.filepath ? parsedArgs.filepath.split(/[/\\]/).pop() : 'file';
                        label = <span className="text-gray-300">Edited <span className="text-blue-400 font-medium">{filename}</span></span>;
                        icon = <svg className="w-4 h-4 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" /></svg>;
                      } else if (fname === 'run_terminal_command') {
                        label = <span className="text-gray-300">Ran <span className="text-gray-400 font-mono text-xs">{parsedArgs.command}</span></span>;
                        icon = <svg className="w-4 h-4 text-orange-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>;
                      } else if (fname === 'view_file') {
                        const vFilename = parsedArgs.filepath ? parsedArgs.filepath.split(/[/\\]/).pop() : 'file';
                        label = <span className="text-gray-300">Analyzed <span className="text-emerald-400 font-medium">{vFilename}</span></span>;
                        icon = <svg className="w-4 h-4 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>;
                      } else if (fname === 'list_dir') {
                        const lFilename = parsedArgs.dirpath ? parsedArgs.dirpath.split(/[/\\]/).pop() : 'directory';
                        label = <span className="text-gray-300">Explored <span className="text-yellow-400 font-medium">{lFilename}</span></span>;
                        icon = <svg className="w-4 h-4 text-yellow-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" /></svg>;
                      }

                      return (
                        <div key={tcIdx} className="flex items-center space-x-2 py-1.5 px-2 ml-7 bg-transparent text-sm hover:bg-white/5 rounded-md transition-colors">
                          {icon}
                          {label}
                        </div>
                      );
                    })}
                    
                    {Array.isArray(msg.tool_results) && msg.tool_results.length > 0 && (
                      <div className="text-xs text-gray-500 italic px-2 ml-7">
                        Tool execution finished.
                      </div>
                    )}
                    
                    </div>
                  </div>
                );
              })
            )}
          </div>
          
          <div className="flex-shrink-0 bg-[#0a0b0e] border-t border-white/5 p-3">
            <div className="mb-2 flex items-center justify-between text-xs text-gray-400">
              <span className="flex items-center space-x-1.5">
                <div className={`w-1.5 h-1.5 rounded-full ${isRunning ? 'bg-[#8300B7] animate-pulse' : agentStatus === 'error' ? 'bg-red-500' : 'bg-green-500'}`}></div>
                <span className="capitalize">{agentStatus.replace('-', ' ')}</span>
                {isRunning && <span className="text-[10px] text-[#9b30d1] animate-pulse font-mono ml-1">processing...</span>}
              </span>
            </div>

            {useAppStore.getState().interruptData ? (
              <div className="bg-[#1e1e1e] border border-[#8300B7]/50 rounded-lg p-3 mt-2 shadow-lg relative overflow-hidden">
                <div className="absolute top-0 left-0 w-1 h-full bg-[#8300B7]"></div>
                <h4 className="text-xs font-semibold text-white mb-1 pl-2">Action Required</h4>
                <p className="text-[10px] text-gray-400 mb-3 pl-2">
                  {useAppStore.getState().interruptData?.action || 'Please review the generated files.'}
                </p>
                
                {useAppStore.getState().interruptData?.files_changed?.length > 0 && (
                  <div className="mb-3 pl-2">
                    <div className="text-[10px] text-gray-500 uppercase font-semibold mb-1">Modified Files:</div>
                    <ul className="text-[10px] text-blue-400 space-y-0.5">
                      {useAppStore.getState().interruptData.files_changed.map((f: string, i: number) => (
                        <li key={i} className="truncate">{f}</li>
                      ))}
                    </ul>
                  </div>
                )}
                
                <div className="pl-2">
                  <textarea 
                    className="w-full bg-black/40 border border-white/10 rounded p-2 text-xs text-white placeholder-gray-500 outline-none focus:border-[#8300B7]/50 transition-colors mb-2 resize-none"
                    placeholder="Optional feedback..."
                    rows={2}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                  />
                  <div className="flex space-x-2">
                    <button 
                      onClick={() => {
                        const tid = useAppStore.getState().currentThreadId;
                        if (tid) fetch(`http://localhost:8000/api/v1/workflows/${tid}/resume?status=approved&feedback=${encodeURIComponent(chatInput)}`, { method: 'POST' });
                        useAppStore.getState().setInterruptData(null);
                        setChatInput('');
                      }}
                      className="flex-1 py-1.5 bg-green-600/80 hover:bg-green-500 text-white text-xs font-medium rounded transition-colors"
                    >
                      Approve
                    </button>
                    <button 
                      onClick={() => {
                        const tid = useAppStore.getState().currentThreadId;
                        if (tid) fetch(`http://localhost:8000/api/v1/workflows/${tid}/resume?status=rejected&feedback=${encodeURIComponent(chatInput)}`, { method: 'POST' });
                        useAppStore.getState().setInterruptData(null);
                        setChatInput('');
                      }}
                      className="flex-1 py-1.5 bg-red-600/80 hover:bg-red-500 text-white text-xs font-medium rounded transition-colors"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-black/30 border border-white/10 rounded-lg focus-within:border-[#8300B7]/50 transition-colors">
                <div className="flex items-center px-2 py-1.5 border-b border-white/5">
                  <span className="text-[10px] text-gray-500 uppercase font-semibold mr-2">Target:</span>
                  <div className="w-24">
                    <CustomSelect
                      variant="ghost"
                      value={targetAgent}
                      onChange={setTargetAgent}
                      options={[
                        { label: 'Agent', value: 'Agent' },
                        { label: 'Ask', value: 'Ask' },
                        { label: 'Plan', value: 'Plan' }
                      ]}
                    />
                  </div>
                </div>
                <textarea 
                  className="w-full bg-transparent p-2 text-sm text-gray-200 outline-none resize-none"
                  placeholder={targetAgent === 'Ask' ? "Ask a question..." : targetAgent === 'Plan' ? "Describe what to plan..." : "Describe what to build..."}
                  rows={2}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                />
                <div className="flex items-center justify-between px-2 pb-2">
                  <span className="text-[10px] text-gray-500 hidden md:inline">Tip: Try the <span className="text-[#9b30d1]">Plan Agent</span> to research before implementing.</span>
                  
                  <div className="flex items-center space-x-2">
                    <div className="relative">
                      <button 
                        onClick={() => setShowContextPopover(!showContextPopover)}
                        className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-black/40 border border-white/5 text-[10px] text-gray-400 hover:text-gray-200 transition-colors"
                      >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                        <span>{(displayTokens / 1000).toFixed(1)}K / {(maxContextTokens / 1000).toFixed(0)}K</span>
                      </button>
                      
                      {showContextPopover && (
                        <div className="absolute bottom-full right-0 mb-2 w-64 bg-[#1e1e1e] border border-white/10 rounded-lg shadow-xl shadow-black/50 p-3 z-50">
                          <div className="flex justify-between items-center mb-2">
                            <span className="text-xs font-semibold text-gray-300">Context Window</span>
                            <span className="text-xs text-gray-400">{tokenPercentage}%</span>
                          </div>
                          <div className="text-[10px] text-gray-500 mb-2">{(displayTokens / 1000).toFixed(1)}K / {(maxContextTokens / 1000).toFixed(0)}K tokens</div>
                          
                          <div className="w-full h-1.5 bg-black/50 rounded-full overflow-hidden mb-3">
                            <div 
                              className="h-full bg-[#8300B7] rounded-full" 
                              style={{ width: `${Math.min(100, tokenPercentage)}%` }}
                            />
                          </div>
                          
                          <button className="w-full py-1.5 text-xs text-gray-300 bg-white/5 hover:bg-white/10 border border-white/10 rounded transition-colors">
                            Compact Conversation
                          </button>
                        </div>
                      )}
                    </div>

                    <button 
                      onClick={handleSendMessage}
                      className="p-1 text-gray-400 hover:text-[#9b30d1] transition-colors disabled:opacity-50"
                      disabled={!chatInput.trim() || isRunning}
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
