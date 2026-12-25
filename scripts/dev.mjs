import { spawn } from 'node:child_process';
import path from 'node:path';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const procs = [
  spawn(npmCmd, ['--prefix', 'server', 'run', 'dev'], {
    stdio: 'inherit',
    cwd: process.cwd(),
    shell: isWin,
  }),
  spawn(npmCmd, ['--prefix', 'client', 'run', 'dev'], {
    stdio: 'inherit',
    cwd: process.cwd(),
    shell: isWin,
  }),
];

function shutdown() {
  for (const p of procs) {
    if (!p.killed) p.kill('SIGTERM');
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
