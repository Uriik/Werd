import { app, BrowserWindow, ipcMain, dialog, Menu } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import * as pty from 'node-pty';
import { spawn, ChildProcess } from 'child_process';

// Check environment
const isDev = process.env.NODE_ENV === 'development';
const VITE_DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL;

let mainWindow: BrowserWindow | null = null;
let backendProcess: ChildProcess | null = null;

function startBackend() {
  if (!isDev) {
    const backendPath = path.join(process.resourcesPath, 'backend', 'backend.exe');
    console.log("Starting backend:", backendPath);
    try {
      backendProcess = spawn(backendPath, [], { detached: false, windowsHide: true });
      backendProcess.stdout?.on('data', (data) => console.log(`[Backend]: ${data}`));
      backendProcess.stderr?.on('data', (data) => console.error(`[Backend Err]: ${data}`));
      backendProcess.on('close', (code) => console.log(`[Backend] exited with code ${code}`));
    } catch(e) {
      console.error("Failed to start backend", e);
    }
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    titleBarStyle: 'hiddenInset', // Frameless with native window controls
    webPreferences: {
      contextIsolation: true,     // MANDATORY for security
      nodeIntegration: false,     // MANDATORY for security
      preload: path.join(__dirname, 'preload.js'),
      sandbox: true,
      spellcheck: false           // Disable spellcheck - code editors don't need it
    }
  });

  if (isDev && VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(VITE_DEV_SERVER_URL);
    // DevTools removed: mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    // Kill any active terminals to prevent memory leaks/orphaned processes
    for (const [id, termData] of activeTerminals.entries()) {
      try {
        termData.pty.kill();
      } catch (e) {
        console.error(`Failed to kill terminal process ${id}`, e);
      }
    }
    activeTerminals.clear();
    mainWindow = null;
    
    // Kill python backend
    if (backendProcess) {
      try {
        backendProcess.kill();
      } catch (e) {}
    }
  });
}

app.whenReady().then(() => {
  // Disable the default native Windows menu bar
  Menu.setApplicationMenu(null);
  startBackend();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// ─── IPC Handlers for secure file system access ────────────────────────────────



ipcMain.handle('read-file', async (event, filePath: string) => {
  try {
    const content = await fs.promises.readFile(filePath, 'utf-8');
    return { success: true, content };
  } catch (error) {
    return { success: false, error: String(error) };
  }
});

ipcMain.handle('save-file', async (event, filePath: string, content: string) => {
  try {
    await fs.promises.writeFile(filePath, content, 'utf-8');
    return { success: true };
  } catch (error) {
    return { success: false, error: String(error) };
  }
});

ipcMain.handle('create-file', async (event, filePath: string) => {
  try {
    await fs.promises.writeFile(filePath, '', 'utf-8');
    return { success: true };
  } catch (error) {
    return { success: false, error: String(error) };
  }
});

ipcMain.handle('create-folder', async (event, folderPath: string) => {
  try {
    await fs.promises.mkdir(folderPath, { recursive: true });
    return { success: true };
  } catch (error) {
    return { success: false, error: String(error) };
  }
});

ipcMain.handle('delete-file', async (event, filePath: string) => {
  try {
    const stats = await fs.promises.stat(filePath);
    if (stats.isDirectory()) {
      await fs.promises.rm(filePath, { recursive: true, force: true });
    } else {
      await fs.promises.unlink(filePath);
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: String(error) };
  }
});

ipcMain.handle('rename-file', async (event, oldPath: string, newPath: string) => {
  try {
    await fs.promises.rename(oldPath, newPath);
    return { success: true };
  } catch (error) {
    return { success: false, error: String(error) };
  }
});

ipcMain.handle('copy-file', async (event, srcPath: string, destPath: string) => {
  try {
    const stats = await fs.promises.stat(srcPath);
    if (stats.isDirectory()) {
      await fs.promises.cp(srcPath, destPath, { recursive: true });
    } else {
      await fs.promises.copyFile(srcPath, destPath);
    }
    return { success: true };
  } catch (error) {
    return { success: false, error: String(error) };
  }
});

ipcMain.handle('open-new-window', async () => {
  createWindow();
  return { success: true };
});

ipcMain.handle('read-dir', async (event, dirPath: string) => {
  try {
    const buildTree = async (currentPath: string): Promise<any> => {
      const stats = await fs.promises.stat(currentPath);
      const name = path.basename(currentPath);
      
      if (stats.isDirectory()) {
        if (name === 'node_modules' || name === '.git') {
          return { name, path: currentPath, type: 'directory', children: [] };
        }
        const entries = await fs.promises.readdir(currentPath);
        const children = await Promise.all(entries.map(e => buildTree(path.join(currentPath, e))));
        
        // Sort: directories first, then files alphabetically
        children.sort((a, b) => {
          if (a.type === b.type) return a.name.localeCompare(b.name);
          return a.type === 'directory' ? -1 : 1;
        });
        
        return { name, path: currentPath, type: 'directory', children };
      }
      return { name, path: currentPath, type: 'file' };
    };

    const tree = await buildTree(dirPath);
    return { success: true, tree };
  } catch (error) {
    return { success: false, error: String(error) };
  }
});

ipcMain.handle('open-workspace', async (event) => {
  if (!mainWindow) return { success: false, error: "No window" };
  
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory']
  });
  
  if (result.canceled) {
    return { success: false, canceled: true };
  }
  
  return { success: true, path: result.filePaths[0] };
});

ipcMain.handle('select-folder', async (event) => {
  if (!mainWindow) return { success: false, error: "No window" };
  
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    title: 'Select Obsidian Vault Folder'
  });
  
  if (result.canceled) {
    return { success: false, canceled: true };
  }
  
  return { success: true, path: result.filePaths[0] };
});

ipcMain.handle('search-files', async (event, dirPath: string, query: string) => {
  if (!query) return { success: true, results: [] };
  const queryLower = query.toLowerCase();
  const results: any[] = [];

  const searchInDir = async (currentPath: string) => {
    try {
      const stats = await fs.promises.stat(currentPath);
      if (stats.isDirectory()) {
        const name = path.basename(currentPath);
        if (name === 'node_modules' || name === '.git' || name === 'dist' || name === '.next') return;
        const entries = await fs.promises.readdir(currentPath);
        await Promise.all(entries.map(e => searchInDir(path.join(currentPath, e))));
      } else if (stats.isFile()) {
        // Skip large or binary files by checking extension or size if needed
        // For simplicity, we just read and catch error if it's binary
        const content = await fs.promises.readFile(currentPath, 'utf-8');
        const lines = content.split('\n');
        const matches: any[] = [];
        
        lines.forEach((line, idx) => {
          const lineLower = line.toLowerCase();
          let matchIdx = lineLower.indexOf(queryLower);
          if (matchIdx !== -1) {
            const matchIndices: [number, number][] = [];
            let startIndex = 0;
            while ((matchIdx = lineLower.indexOf(queryLower, startIndex)) > -1) {
              matchIndices.push([matchIdx, matchIdx + query.length]);
              startIndex = matchIdx + query.length;
            }
            matches.push({
              line: idx + 1,
              text: line,
              matchIndices
            });
          }
        });
        
        if (matches.length > 0) {
          results.push({
            path: currentPath,
            name: path.basename(currentPath),
            matches
          });
        }
      }
    } catch (e) {
      // Ignore files that can't be read (like binaries)
    }
  };

  await searchInDir(dirPath);
  return { success: true, results };
});

ipcMain.handle('replace-in-files', async (event, filePath: string, search: string, replace: string) => {
  try {
    const content = await fs.promises.readFile(filePath, 'utf-8');
    // Simple case-insensitive global replace
    const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    const newContent = content.replace(regex, replace);
    await fs.promises.writeFile(filePath, newContent, 'utf-8');
    return { success: true };
  } catch (error) {
    return { success: false, error: String(error) };
  }
});

// ─── Child Process Terminal Setup ────────────────────────────────

// Keep track of active terminals to avoid orphans
const activeTerminals = new Map<string, { pty: pty.IPty, queue: string, history: string }>();

// Advanced Shell Detection
function getDefaultShell(): string {
  let shell = 'cmd.exe'; // ultimate fallback
  if (os.platform() === 'win32') {
    shell = 'powershell.exe';
  } else {
    shell = 'bash';
  }
  return shell;
}

ipcMain.handle('terminal.create', (event, requestedShell?: string, requestedCwd?: string) => {
  const shell = requestedShell || getDefaultShell();
  const termId = Math.random().toString(36).substring(7); // simple random id
  
  try {
    const ptyProcess = pty.spawn(shell, [], {
      name: 'xterm-color',
      cols: 80,
      rows: 30,
      cwd: requestedCwd || process.env.USERPROFILE || process.env.HOME || process.cwd(),
      env: process.env as any,
      useConpty: true
    });

    activeTerminals.set(termId, { pty: ptyProcess, queue: '', history: '' });

    ptyProcess.onData((data) => {
      const termData = activeTerminals.get(termId);
      if (termData) {
        termData.queue += data;
        termData.history += data;
        // Cap history at 100kb
        if (termData.history.length > 100000) {
          termData.history = termData.history.slice(-100000);
        }
      }
    });

    ptyProcess.onExit(() => {
      activeTerminals.delete(termId);
    });

    return { success: true, termId };
  } catch (error) {
    return { success: false, error: String(error) };
  }
});

ipcMain.handle('terminal.write', (event, id: string, data: string) => {
  const termData = activeTerminals.get(id);
  if (termData) {
    termData.pty.write(data);
    return { success: true };
  }
  return { success: false, error: 'Terminal not found' };
});

ipcMain.handle('terminal.resize', (event, id: string, cols: number, rows: number) => {
  const termData = activeTerminals.get(id);
  if (termData) {
    try {
      termData.pty.resize(cols, rows);
      return { success: true };
    } catch (e) {
      return { success: false, error: String(e) };
    }
  }
  return { success: false, error: 'Terminal not found' };
});

ipcMain.handle('terminal.kill', (event, termId: string) => {
  const termData = activeTerminals.get(termId);
  if (termData) {
    try {
      termData.pty.kill();
    } catch (e) {
      console.error('Error killing terminal:', e);
    }
    activeTerminals.delete(termId);
  }
});

ipcMain.handle('terminal.getBuffer', (event, termId: string) => {
  const termData = activeTerminals.get(termId);
  if (termData) {
    return { success: true, buffer: termData.history };
  }
  return { success: false, error: 'Terminal not found' };
});

// 16ms buffer for incoming terminal data to prevent IPC UI lagging
setInterval(() => {
  if (mainWindow) {
    for (const [termId, termData] of activeTerminals.entries()) {
      if (termData.queue) {
        mainWindow.webContents.send('terminal.incomingData', termId, termData.queue);
        termData.queue = ''; // clear queue after sending
      }
    }
  }
}, 16); // ~60fps

ipcMain.on('terminal.write', (event, termId: string, data: string) => {
  const termData = activeTerminals.get(termId);
  if (termData) {
    termData.pty.write(data);
  }
});

ipcMain.on('terminal.resize', (event, termId: string, cols: number, rows: number) => {
  const termData = activeTerminals.get(termId);
  if (termData) {
    try {
      if (cols > 0 && rows > 0) {
        termData.pty.resize(cols, rows);
      }
    } catch (e) {
      console.error(`Failed to resize terminal ${termId}`, e);
    }
  }
});
