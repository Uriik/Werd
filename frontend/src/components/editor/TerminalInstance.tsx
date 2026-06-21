import { useEffect, useRef } from 'react';
import { Terminal } from 'xterm';
import { FitAddon } from 'xterm-addon-fit';
import 'xterm/css/xterm.css';

interface TerminalInstanceProps {
  id: string;
  isActive: boolean;
}

export default function TerminalInstance({ id, isActive }: TerminalInstanceProps) {
  const terminalRef = useRef<HTMLDivElement>(null);
  const fitAddon = useRef<FitAddon | null>(null);
  const termInstance = useRef<Terminal | null>(null);

  useEffect(() => {
    if (terminalRef.current && !termInstance.current) {
      const term = new Terminal({
        theme: {
          background: '#1e1e1e',
          foreground: '#ffffff',
          cursor: '#ffffff',
          selectionBackground: 'rgba(255, 255, 255, 0.3)',
        },
        fontFamily: '"JetBrains Mono", "Fira Code", monospace',
        fontSize: 12,
      });

      fitAddon.current = new FitAddon();
      term.loadAddon(fitAddon.current);

      term.open(terminalRef.current);
      term.onResize((size) => {
        window.electronAPI.terminalResize(id, size.cols, size.rows);
      });

      term.attachCustomKeyEventHandler((e) => {
        // Ctrl+C to copy
        if (e.ctrlKey && e.code === 'KeyC' && e.type === 'keydown' && term.hasSelection()) {
          navigator.clipboard.writeText(term.getSelection());
          term.clearSelection();
          return false; // prevent sending Ctrl+C to shell if we just copied text
        }
        // Ctrl+V to paste
        if (e.ctrlKey && e.code === 'KeyV' && e.type === 'keydown') {
          navigator.clipboard.readText().then(text => {
            window.electronAPI.terminalWrite(id, text);
          });
          return false;
        }
        return true;
      });

      terminalRef.current.addEventListener('contextmenu', async (e) => {
        e.preventDefault();
        if (term.hasSelection()) {
          await navigator.clipboard.writeText(term.getSelection());
          term.clearSelection();
        } else {
          try {
            const text = await navigator.clipboard.readText();
            if (text) {
              window.electronAPI.terminalWrite(id, text);
            }
          } catch (err) {
            console.error('Failed to read clipboard', err);
          }
        }
      });

      termInstance.current = term;

      // Connect to node-pty via IPC
      if (window.electronAPI && window.electronAPI.onTerminalData) {

        window.electronAPI.onTerminalData((termId: string, data: string) => {
          if (termId === id) {
            term.write(data);
          }
        });

        // Fetch initial buffer
        window.electronAPI.terminalGetBuffer(id).then(res => {
          // If component unmounted while fetching, do nothing
          if (termInstance.current !== term) return;

          let testStr = '\x1b[33m--- XTERM MOUNTED ---\x1b[0m\r\n';
          if (res.success && res.buffer) {
            term.write(testStr + res.buffer);
          } else {
            term.write(testStr + 'No buffer data received.\r\n');
          }
        }).catch(() => {
        });

        term.onData((data) => {
          window.electronAPI.terminalWrite(id, data);
        });

        const handleResize = () => {
          if (termInstance.current?.element?.clientWidth && termInstance.current?.element?.clientHeight) {
            fitAddon.current?.fit();
            window.electronAPI.terminalResize(id, term.cols, term.rows);
          }
        };

        window.addEventListener('resize', handleResize);

        // Initial fit needs a small delay to ensure DOM is fully painted
        setTimeout(() => {
          handleResize();
        }, 50);

        return () => {
          window.removeEventListener('resize', handleResize);
          term.dispose();
          if (termInstance.current === term) {
            termInstance.current = null;
          }
        };
      } else {
        term.writeln('\x1b[31mTerminal IPC not available.\x1b[0m');
      }
    }
  }, [id]);

  // If we become active, fit again just in case the container size changed while hidden
  useEffect(() => {
    if (isActive && fitAddon.current) {
      setTimeout(() => {
        fitAddon.current?.fit();
        if (termInstance.current) {
          window.electronAPI?.terminalResize(id, termInstance.current.cols, termInstance.current.rows);
        }
      }, 50);
    }
  }, [id]);

  return (
    <div className="absolute inset-0" style={{ display: isActive ? 'block' : 'none' }}>

      <div
        ref={terminalRef}
        className="absolute inset-0 pl-2 pt-1"
      />
    </div>
  );
}
