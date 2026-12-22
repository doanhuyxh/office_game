import { log } from '../log';
import type { Runner } from '../runner';
import { UiServer } from '../ui/server';
import type { Command } from './context';
import { feedLogsToUi, uiPort } from './ui';

const SHUTDOWN_GRACE_MS = 12_000;

export const RESTART_EXIT_CODE = 75;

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
            store.close();
            process.off('SIGTERM', stop);
            process.off('SIGINT', stop);
          });
        },
      },
    ).start();
    log('info', `giao diện web: ${server.url}`);
  }
  await runner.start({ modelCheck: flags.modelCheck, catchUp: flags.catchUp });
  if (restarting) await new Promise(() => undefined);
  return 0;
};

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
  const args = process.argv.slice(1);
  if (args[0] && /\$bunfs|~BUN/.test(args[0])) args.shift();
  const child = Bun.spawn([process.execPath, ...args], {
    stdio: ['inherit', 'inherit', 'inherit'],
    env: process.env,
  });
  const forward = (sig: NodeJS.Signals) => () => child.kill(sig);
  process.on('SIGINT', () => undefined);
  process.on('SIGTERM', forward('SIGTERM'));
  process.exit(await child.exited);
}
