import { create } from 'zustand';

export interface FileNode {
  name: string;
  path: string;
  type: 'file' | 'directory';
  children?: FileNode[];
}

export interface ChatMessage {
  role: 'human' | 'assistant' | 'system' | 'tool' | 'user';
  name?: string;
  content: string;
  timestamp: string;
  tool_calls?: any[];
  tool_results?: any[];
}

interface AppState {
  // Workspace
  workspacePath: string | null;
  setWorkspacePath: (path: string | null) => void;
  
  // Layout
  terminalOpen: boolean;
  setTerminalOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  terminals: { id: string; name: string }[];
  activeTerminalId: string | null;
  addTerminal: (term: { id: string; name: string }) => void;
  removeTerminal: (id: string) => void;
  setActiveTerminal: (id: string | null) => void;
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  sidebarView: 'explorer' | 'search';
  setSidebarView: (view: 'explorer' | 'search') => void;
  rightPanelOpen: boolean;
  setRightPanelOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  
  // File Explorer
  files: FileNode[];
  setFiles: (files: FileNode[]) => void;
  activeFile: string | null;
  setActiveFile: (path: string | null) => void;
  previewFile: string | null;
  openFiles: string[];
  fileContents: Record<string, string>;
  savedFileContents: Record<string, string>;
  openFile: (path: string, content: string, isPreview?: boolean) => void;
  openDiff: (path: string, original: string, modified: string) => void;
  closeFile: (path: string) => void;
  setFileContent: (path: string, content: string) => void;
  diffFiles: Record<string, { original: string, modified: string }>;
  saveFile: (path: string) => Promise<void>;
  saveAllFiles: () => Promise<void>;
  
  // Search
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  replaceQuery: string;
  setReplaceQuery: (query: string) => void;
  searchResults: any[];
  setSearchResults: (results: any[]) => void;
  
  // Agent Diff Widget
  pendingAgentChanges: Array<{ path: string; content: string; linesAdded: number; linesDeleted: number; threadId?: string }>;
  setPendingAgentChanges: (changes: Array<{ path: string; content: string; linesAdded: number; linesDeleted: number; threadId?: string }>) => void;
  addPendingAgentChange: (change: { path: string; content: string; linesAdded: number; linesDeleted: number; threadId?: string }) => void;
  acceptChange: (path: string) => void;
  rejectChange: (path: string) => void;
  
  // Connection & Health
  backendConnected: boolean;
  setBackendConnected: (connected: boolean) => void;
  ollamaHealthy: boolean;
  setOllamaHealthy: (healthy: boolean) => void;
  activeModel: string;
  currentTokensUsed: number;
  maxContextTokens: number;
  setActiveModel: (model: string) => void;
  setCurrentTokensUsed: (tokens: number) => void;
  setMaxContextTokens: (tokens: number) => void;
  tokensUsed: number;
  addTokensUsed: (amount: number) => void;
  
  // Model Download State
  downloadingModel: string | null;
  setDownloadingModel: (model: string | null) => void;
  downloadProgress: { status: string; completed?: number; total?: number } | null;
  setDownloadProgress: (progress: { status: string; completed?: number; total?: number } | null) => void;
  
  // Agent Workflow
  currentMode: 'workflow' | 'ask';
  setCurrentMode: (mode: 'workflow' | 'ask') => void;
  currentThreadId: string | null;
  setCurrentThreadId: (id: string | null) => void;
  conversations: any[];
  setConversations: (conversations: any[]) => void;
  loadConversations: () => Promise<void>;
  loadConversation: (id: string) => Promise<void>;
  startNewConversation: () => void;
  deleteConversation: (id: string) => Promise<void>;
  agentStatus: string;
  setAgentStatus: (status: string) => void;
  interruptData: any | null;
  setInterruptData: (data: any | null) => void;
  chatMessages: ChatMessage[];
  setChatMessages: (messages: ChatMessage[]) => void;
  addChatMessage: (msg: ChatMessage) => void;
  clearChat: () => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  // Workspace (Persisted)
  workspacePath: localStorage.getItem('werd_workspace_path') || null,
  setWorkspacePath: (path) => {
    if (path) {
      localStorage.setItem('werd_workspace_path', path);
    } else {
      localStorage.removeItem('werd_workspace_path');
    }
    set({ workspacePath: path });
  },
  
  // Layout
  terminalOpen: true,
  setTerminalOpen: (open) => set((state) => ({ terminalOpen: typeof open === 'function' ? open(state.terminalOpen) : open })),
  terminals: [],
  activeTerminalId: null,
  addTerminal: (term) => set((state) => ({ 
    terminals: [...state.terminals, term],
    activeTerminalId: term.id
  })),
  removeTerminal: (id) => set((state) => {
    const newTerms = state.terminals.filter(t => t.id !== id);
    const newActiveId = state.activeTerminalId === id ? (newTerms.length > 0 ? newTerms[newTerms.length - 1].id : null) : state.activeTerminalId;
    return { terminals: newTerms, activeTerminalId: newActiveId };
  }),
  setActiveTerminal: (id) => set({ activeTerminalId: id }),
  sidebarOpen: true,
  setSidebarOpen: (open) => set((state) => ({ sidebarOpen: typeof open === 'function' ? open(state.sidebarOpen) : open })),
  sidebarView: 'explorer',
  setSidebarView: (view) => set({ sidebarView: view }),
  rightPanelOpen: true,
  setRightPanelOpen: (open) => set((state) => ({ rightPanelOpen: typeof open === 'function' ? open(state.rightPanelOpen) : open })),
  
  // Files
  files: [],
  setFiles: (files) => set({ files }),
  activeFile: null,
  setActiveFile: (path) => set({ activeFile: path }),
  previewFile: null,
  openFiles: [],
  fileContents: {},
  savedFileContents: {},
  diffFiles: {},
  openFile: (path, content, isPreview = false) => set((state) => {
    let newOpenFiles = [...state.openFiles];
    let newPreviewFile = state.previewFile;

    if (isPreview) {
      // If there's an existing preview file and it's not the new one, replace it
      if (state.previewFile && state.previewFile !== path) {
        newOpenFiles = newOpenFiles.filter(p => p !== state.previewFile);
      }
      newPreviewFile = path;
      if (!newOpenFiles.includes(path)) newOpenFiles.push(path);
    } else {
      // It's a permanent file. If it was the preview, it's no longer a preview.
      if (state.previewFile === path) {
        newPreviewFile = null;
      }
      if (!newOpenFiles.includes(path)) newOpenFiles.push(path);
    }

    return {
      openFiles: newOpenFiles,
      activeFile: path,
      previewFile: newPreviewFile,
      fileContents: { ...state.fileContents, [path]: state.fileContents[path] !== undefined ? state.fileContents[path] : content },
      savedFileContents: { ...state.savedFileContents, [path]: state.savedFileContents[path] !== undefined ? state.savedFileContents[path] : content }
    };
  }),
  openDiff: (path, original, modified) => set((state) => {
    let newOpenFiles = [...state.openFiles];
    if (!newOpenFiles.includes(path)) newOpenFiles.push(path);
    
    return {
      openFiles: newOpenFiles,
      activeFile: path,
      diffFiles: { ...state.diffFiles, [path]: { original, modified } },
      fileContents: { ...state.fileContents, [path]: modified }
    };
  }),
  closeFile: (path) => set((state) => {
    const newOpenFiles = state.openFiles.filter(p => p !== path);
    const newFileContents = { ...state.fileContents };
    const newSavedFileContents = { ...state.savedFileContents };
    const newDiffFiles = { ...state.diffFiles };
    delete newFileContents[path];
    delete newSavedFileContents[path];
    delete newDiffFiles[path];
    return {
      openFiles: newOpenFiles,
      activeFile: state.activeFile === path ? (newOpenFiles.length > 0 ? newOpenFiles[newOpenFiles.length - 1] : null) : state.activeFile,
      previewFile: state.previewFile === path ? null : state.previewFile,
      fileContents: newFileContents,
      savedFileContents: newSavedFileContents,
      diffFiles: newDiffFiles
    };
  }),
  setFileContent: (path, content) => set((state) => ({
    fileContents: { ...state.fileContents, [path]: content },
    // Editing a file makes it permanent
    previewFile: state.previewFile === path ? null : state.previewFile
  })),
  saveFile: async (path) => {
    const state = useAppStore.getState();
    const content = state.fileContents[path];
    if (content !== undefined && window.electronAPI) {
      const result = await window.electronAPI.saveFile(path, content);
      if (result.success) {
        set((state) => ({
          savedFileContents: { ...state.savedFileContents, [path]: content }
        }));
      }
    }
  },
  saveAllFiles: async () => {
    const state = useAppStore.getState();
    for (const path of state.openFiles) {
      const content = state.fileContents[path];
      const savedContent = state.savedFileContents[path];
      if (content !== savedContent && content !== undefined && window.electronAPI) {
        const result = await window.electronAPI.saveFile(path, content);
        if (result.success) {
          set((state) => ({
            savedFileContents: { ...state.savedFileContents, [path]: content }
          }));
        }
      }
    }
  },
  
  // Search
  searchQuery: '',
  setSearchQuery: (query) => set({ searchQuery: query }),
  replaceQuery: '',
  setReplaceQuery: (query) => set({ replaceQuery: query }),
  searchResults: [],
  setSearchResults: (results) => set({ searchResults: results }),
  
  // Agent Diff Widget
  pendingAgentChanges: [],
  setPendingAgentChanges: (changes) => set({ pendingAgentChanges: changes }),
  addPendingAgentChange: (change) => set((state) => ({ 
    pendingAgentChanges: [...state.pendingAgentChanges.filter(c => c.path !== change.path), change] 
  })),
  acceptChange: (path) => set((state) => {
    // We would actually call IPC to save here, but for now we just clear it from pending
    return {
      pendingAgentChanges: state.pendingAgentChanges.filter(c => c.path !== path)
    };
  }),
  rejectChange: (path) => set((state) => ({
    pendingAgentChanges: state.pendingAgentChanges.filter(c => c.path !== path)
  })),
  
  // Connection
  backendConnected: false,
  setBackendConnected: (connected) => set({ backendConnected: connected }),
  ollamaHealthy: false,
  setOllamaHealthy: (healthy) => set({ ollamaHealthy: healthy }),
  activeModel: 'qwen2.5-coder:7b',
  currentTokensUsed: 0,
  maxContextTokens: 160000,
  setActiveModel: (model) => set({ activeModel: model }),
  setCurrentTokensUsed: (tokens) => set({ currentTokensUsed: tokens }),
  setMaxContextTokens: (tokens) => set({ maxContextTokens: tokens }),
  tokensUsed: 0,
  addTokensUsed: (amount) => set((state) => ({ tokensUsed: state.tokensUsed + amount })),
  
  downloadingModel: null,
  setDownloadingModel: (model) => set({ downloadingModel: model }),
  downloadProgress: null,
  setDownloadProgress: (progress) => set({ downloadProgress: progress }),
  
  // Agents
  currentMode: 'workflow',
  setCurrentMode: (mode) => set({ currentMode: mode }),
  currentThreadId: null,
  setCurrentThreadId: (id) => set({ currentThreadId: id }),
  conversations: [],
  setConversations: (conversations) => set({ conversations }),
  loadConversations: async () => {
    try {
      const res = await fetch('http://localhost:8000/api/v1/conversations');
      const data = await res.json();
      set({ conversations: data.conversations || [] });
    } catch (e) {
      console.error('Failed to load conversations', e);
    }
  },
  loadConversation: async (id) => {
    try {
      const res = await fetch(`http://localhost:8000/api/v1/conversations/${id}/messages`);
      const data = await res.json();
      set({ 
        currentThreadId: id,
        chatMessages: data.messages || [],
        agentStatus: 'idle',
        currentTokensUsed: 0
      });
    } catch (e) {
      console.error('Failed to load conversation messages', e);
    }
  },
  startNewConversation: () => {
    set({ currentThreadId: null, chatMessages: [], agentStatus: 'idle', currentTokensUsed: 0 });
  },
  deleteConversation: async (id) => {
    try {
      await fetch(`http://localhost:8000/api/v1/conversations/${id}`, { method: 'DELETE' });
      set((state) => ({ conversations: state.conversations.filter(c => c.id !== id) }));
      if (get().currentThreadId === id) get().startNewConversation();
    } catch (e) {
      console.error("Failed to delete conversation", e);
    }
  },
  agentStatus: 'idle',
  setAgentStatus: (status) => set({ agentStatus: status }),
  interruptData: null,
  setInterruptData: (data) => set({ interruptData: data }),
  chatMessages: [],
  setChatMessages: (messages) => set({ chatMessages: messages }),
  addChatMessage: (msg) => set((state) => ({ chatMessages: [...state.chatMessages, msg] })),
  clearChat: () => set({ chatMessages: [], currentThreadId: null })
}));
