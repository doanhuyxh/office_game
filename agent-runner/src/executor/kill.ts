import { spawn } from 'node:child_process';

export function killTree(
  pid: number,
  signal: 'SIGTERM' | 'SIGKILL',
  platform: NodeJS.Platform = process.platform,
  run: (cmd: string, args: string[]) => void = runQuiet,
) {
  if (platform === 'win32') {
    run('taskkill', ['/PID', String(pid), '/T', '/F']);
    return;
  }
  try {
    process.kill(-pid, signal);
  } catch {}
}

function runQuiet(cmd: string, args: string[]) {
  spawn(cmd, args, { stdio: 'ignore', windowsHide: true }).on('error', () => undefined);
}
