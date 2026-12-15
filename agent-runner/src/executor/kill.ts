import { spawn } from 'node:child_process';

/**
 * Dừng phiên CLI cùng mọi tiến trình con. Linux / macOS: gửi tín hiệu cho cả process group (phiên chạy `detached`). Windows không có process
 * group kiểu POSIX (`process.kill(-pid)` luôn lỗi) → `taskkill /T /F`: dừng cả cây ngay, vì tiến trình console không nhận yêu cầu thoát nhẹ.
 */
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
  } catch {
    /* đã thoát */
  }
}

function runQuiet(cmd: string, args: string[]) {
  // Tiến trình đã thoát → taskkill trả mã khác 0, bỏ qua
  spawn(cmd, args, { stdio: 'ignore', windowsHide: true }).on('error', () => undefined);
}
