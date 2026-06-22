import { useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { useAppStore } from '../store';

const BACKEND_URL = 'http://localhost:8000';

export function useSocketIntegration() {
  const workflowSocket = useRef<Socket | null>(null);
  const explorerSocket = useRef<Socket | null>(null);
  const chatSocket = useRef<Socket | null>(null);
  
  const setBackendConnected = useAppStore(state => state.setBackendConnected);
  const addChatMessage = useAppStore(state => state.addChatMessage);
  const setAgentStatus = useAppStore(state => state.setAgentStatus);
  const setDownloadProgress = useAppStore(state => state.setDownloadProgress);
  const setDownloadingModel = useAppStore(state => state.setDownloadingModel);
  const addPendingAgentChange = useAppStore(state => state.addPendingAgentChange);

  useEffect(() => {
    // 1. Workflow Namespace
    workflowSocket.current = io(`${BACKEND_URL}/workflow`, {
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
      reconnectionDelayMax: 5000,
    });
    
    workflowSocket.current.on('connect', () => setBackendConnected(true));
    workflowSocket.current.on('disconnect', () => setBackendConnected(false));
    
    // 2. Chat Namespace
    chatSocket.current = io(`${BACKEND_URL}/chat`);
    
    chatSocket.current.on('connect', () => console.log('Chat socket connected'));
    
    // Listen for agent status updates dynamically based on backend schema
    chatSocket.current.onAny((event: string, ...args: any[]) => {
      if (event.startsWith('agent:')) {
        const parts = event.split(':');
        const agentName = parts[1];
        const status = parts[2];
        const payload = args[0] || {};
        
        setAgentStatus(`${agentName} - ${status}`);
        
        if (status === 'waiting_for_user' && payload.interrupt_data) {
          useAppStore.getState().setInterruptData(payload.interrupt_data);
        } else if (status !== 'waiting_for_user') {
          useAppStore.getState().setInterruptData(null);
        }
        
        // Convert milestone into a system chat message
        if (status === 'milestone') {
          addChatMessage({
            role: 'system',
            name: agentName,
            content: payload.milestone || 'Processing...',
            timestamp: new Date().toISOString()
          });
        }
      }
    });

    chatSocket.current.on('model_progress', (data: any) => {
      setDownloadProgress(data);
      if (data.status === 'success') {
        setTimeout(() => {
          setDownloadingModel(null);
          setDownloadProgress(null);
        }, 2000);
      }
    });

    chatSocket.current.on('agent_chat_message', (msg: any) => {
      addChatMessage({
        role: msg.role || 'assistant',
        name: msg.name,
        content: msg.content,
        timestamp: new Date().toISOString(),
        tool_calls: msg.tool_calls,
        tool_results: msg.tool_results
      });
      
      if (msg.tokens_used) {
        const prev = useAppStore.getState().currentTokensUsed;
        useAppStore.getState().setCurrentTokensUsed(prev + msg.tokens_used);
      }
    });

    chatSocket.current.on('agent_diff_proposal', (data: any) => {
      console.log('Received agent diff proposal:', data);
      addPendingAgentChange({
        path: data.filepath,
        content: data.content,
        linesAdded: data.stats?.lines_added || 0,
        linesDeleted: data.stats?.lines_deleted || 0,
        threadId: data.thread_id
      });
    });

    // 3. Explorer Namespace
    explorerSocket.current = io(`${BACKEND_URL}/explorer`);
    explorerSocket.current.on('file_event', (data: any) => {
      console.log('File system event:', data);
      window.dispatchEvent(new CustomEvent('werd:refresh-tree'));
    });

    return () => {
      workflowSocket.current?.disconnect();
      chatSocket.current?.disconnect();
      explorerSocket.current?.disconnect();
    };
  }, []);

  return {
    workflowSocket: workflowSocket.current,
    chatSocket: chatSocket.current,
    explorerSocket: explorerSocket.current
  };
}
