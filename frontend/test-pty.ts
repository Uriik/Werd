import * as pty from 'node-pty';

console.log("Spawning PTY...");
const ptyProcess = pty.spawn('powershell.exe', [], {
  name: 'xterm-color',
  cols: 80,
  rows: 30,
  cwd: process.cwd(),
  env: process.env as any,
  useConpty: false
});

console.log("Spawned with PID:", ptyProcess.pid);

ptyProcess.onData((data) => {
  console.log("DATA RECEIVED:", JSON.stringify(data));
});

setTimeout(() => {
  console.log("Writing ENTER...");
  ptyProcess.write('\r');
}, 2000);

setTimeout(() => {
  console.log("Exiting...");
  ptyProcess.kill();
  process.exit(0);
}, 4000);
