export interface ElectronAPI {
  readFile: (filePath: string) => Promise<{ success: boolean; content?: string; error?: string }>;
  saveFile: (filePath: string, content: string) => Promise<{ success: boolean; error?: string }>;
  readDir: (dirPath: string) => Promise<{ success: boolean; tree?: any; error?: string }>;
  createFile: (filePath: string) => Promise<{ success: boolean; error?: string }>;
  createFolder: (folderPath: string) => Promise<{ success: boolean; error?: string }>;
  deleteFile: (filePath: string) => Promise<{ success: boolean; error?: string }>;
  renameFile: (oldPath: string, newPath: string) => Promise<{ success: boolean; error?: string }>;
  copyFile: (srcPath: string, destPath: string) => Promise<{ success: boolean; error?: string }>;
  openWorkspace: () => Promise<{ success: boolean; path?: string; canceled?: boolean; error?: string }>;
  selectFolder: () => Promise<{ success: boolean; path?: string; canceled?: boolean; error?: string }>;
  openNewWindow: () => Promise<{ success: boolean }>;
  searchFiles: (dirPath: string, query: string) => Promise<{ success: boolean; results?: any[]; error?: string }>;
  replaceInFiles: (filePath: string, search: string, replace: string) => Promise<{ success: boolean; error?: string }>;
  terminalCreate: (shell?: string, cwd?: string) => Promise<{ success: boolean; termId?: string; error?: string }>;
  terminalKill: (termId: string) => Promise<void>;
  terminalGetBuffer: (termId: string) => Promise<{ success: boolean; buffer?: string; error?: string }>;
  terminalWrite: (termId: string, data: string) => Promise<{ success: boolean; error?: string }>;
  terminalResize: (termId: string, cols: number, rows: number) => Promise<{ success: boolean; error?: string }>;
  onTerminalData: (callback: (termId: string, data: string) => void) => void;
  platform: string;
}

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}
