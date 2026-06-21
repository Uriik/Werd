import { contextBridge, ipcRenderer } from 'electron';

// Expose safe APIs to the React renderer process
contextBridge.exposeInMainWorld('electronAPI', {
  // File operations
  readFile: (filePath: string) => ipcRenderer.invoke('read-file', filePath),
  saveFile: (filePath: string, content: string) => ipcRenderer.invoke('save-file', filePath, content),
  readDir: (dirPath: string) => ipcRenderer.invoke('read-dir', dirPath),
  createFile: (filePath: string) => ipcRenderer.invoke('create-file', filePath),
  createFolder: (folderPath: string) => ipcRenderer.invoke('create-folder', folderPath),
  deleteFile: (filePath: string) => ipcRenderer.invoke('delete-file', filePath),
  renameFile: (oldPath: string, newPath: string) => ipcRenderer.invoke('rename-file', oldPath, newPath),
  copyFile: (srcPath: string, destPath: string) => ipcRenderer.invoke('copy-file', srcPath, destPath),
  
  // Dialogs
  openWorkspace: () => ipcRenderer.invoke('open-workspace'),
  selectFolder: () => ipcRenderer.invoke('select-folder'),
  openNewWindow: () => ipcRenderer.invoke('open-new-window'),
  
  // Search
  searchFiles: (dirPath: string, query: string) => ipcRenderer.invoke('search-files', dirPath, query),
  replaceInFiles: (filePath: string, search: string, replace: string) => ipcRenderer.invoke('replace-in-files', filePath, search, replace),
  
  // Terminal
  terminalCreate: (shell?: string, cwd?: string) => ipcRenderer.invoke('terminal.create', shell, cwd),
  terminalKill: (termId: string) => ipcRenderer.invoke('terminal.kill', termId),
  terminalGetBuffer: (termId: string) => ipcRenderer.invoke('terminal.getBuffer', termId),
  terminalWrite: (termId: string, data: string) => ipcRenderer.invoke('terminal.write', termId, data),
  terminalResize: (termId: string, cols: number, rows: number) => ipcRenderer.invoke('terminal.resize', termId, cols, rows),
  onTerminalData: (callback: (termId: string, data: string) => void) => {
    ipcRenderer.on('terminal.incomingData', (_event, termId, data) => callback(termId, data));
  },
  
  // OS info for native feeling
  platform: process.platform,
});
