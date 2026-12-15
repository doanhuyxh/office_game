import { log } from '../log';
import type { Runner } from '../runner';
import { UiServer } from '../ui/server';
import type { Command } from './context';
import { feedLogsToUi, uiPort } from './ui';

/** Sau SIGTERM / SIGINT: chờ ngần này cho các phiên CLI bị huỷ thoát hẳn (SIGTERM rồi 10 giây sau SIGKILL) trước khi kết thúc tiến trình. */
const SHUTDOWN_GRACE_MS = 12_000;

/** Mã thoát khi khởi động lại để áp dụng cấu hình dưới systemd (`Restart=on-failure` chạy lại). */
export const RESTART_EXIT_CODE = 75;

/**
 * `start [--no-model-check] [--no-catchup] [--ui [--port 7420]]`: dịch vụ — bắt bù việc đang giao cho agent, nghe Telegram, chạy việc được giao
 * cho tới khi nhận SIGTERM / SIGINT. `--ui`: thêm giao diện web cục bộ (TEST-296).
 */
export const start: Command = async ({ runner, store, config, flags, configPath }) => {
  const stop = () => {
    log('info', 'dừng runner');
    runner.stop();
    setTimeout(() => process.exit(0), SHUTDOWN_GRACE_MS);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);

  let restarting = false;
  if (flags.ui) {
    const port = uiPort(flags);
    if (!port) {
      console.error(`--port phải là số cổng: ${flags.port}`);
      return 2;
    }
    feedLogsToUi();
    const server = new UiServer(
      { config, store, runner, configPath, mode: 'live' },
      {
        port,
        apply: (when) => {
          restarting = true;
          void restart(runner, when, () => {
            server.stop();
            store.db.close();
            process.off('SIGTERM', stop);
            process.off('SIGINT', stop);
          });
        },
      },
    ).start();
    log('info', `giao diện web: ${server.url}`);
  }
  await runner.start({ modelCheck: flags.modelCheck, catchUp: flags.catchUp });
  // đang khởi động lại để áp dụng cấu hình → `restart` tự kết thúc tiến trình
  if (restarting) await new Promise(() => undefined);
  return 0;
};

/**
 * Áp dụng cấu hình mới = khởi động lại runner. `idle`: ngừng nhận job, chờ các phiên đang chạy xong; `now`: dừng phiên ngay (job về hàng đợi,
 * lần sau chạy tiếp). Dưới systemd → thoát {@link RESTART_EXIT_CODE} cho systemd chạy lại; chạy tay → chạy lại chính lệnh này (cùng terminal)
 * rồi thoát theo tiến trình mới.
 */
async function restart(runner: Runner, when: 'now' | 'idle', release: () => void) {
  runner.paused = true;
  if (when === 'idle') {
    log('info', 'chờ các phiên đang chạy xong để khởi động lại', { running: runner.runningCount });
    while (runner.runningCount > 0) await Bun.sleep(2000);
  }
  runner.stop();
  const deadline = Date.now() + SHUTDOWN_GRACE_MS;
  while (runner.runningCount > 0 && Date.now() < deadline) await Bun.sleep(200);
  release();
  log('info', 'khởi động lại runner để áp dụng cấu hình');
  if (process.env.INVOCATION_ID) process.exit(RESTART_EXIT_CODE);
  // bản build `--compile`: argv[1] là đường dẫn ảo của mã nhúng ($bunfs) — không truyền lại
  const args = process.argv.slice(1);
  if (args[0] && /\$bunfs|~BUN/.test(args[0])) args.shift();
  const child = Bun.spawn([process.execPath, ...args], {
    stdio: ['inherit', 'inherit', 'inherit'],
    env: process.env,
  });
  // Ctrl+C của terminal tới thẳng tiến trình mới (cùng nhóm); tín hiệu gửi riêng tiến trình này thì chuyển tiếp
  const forward = (sig: NodeJS.Signals) => () => child.kill(sig);
  process.on('SIGINT', () => undefined);
  process.on('SIGTERM', forward('SIGTERM'));
  process.exit(await child.exited);
}
