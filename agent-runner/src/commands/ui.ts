import { join } from 'node:path';
import { loadConfig } from '../config';
import { live } from '../core/live';
import { addLogSink, log } from '../log';
import { Runner } from '../runner';
import { Store } from '../store';
import { DEFAULT_UI_PORT, UiServer } from '../ui/server';
import type { CliFlags, Command } from './context';

export function uiPort(flags: CliFlags): number | undefined {
  const port = flags.port === undefined ? DEFAULT_UI_PORT : Number(flags.port);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : undefined;
}

let sinkAdded = false;
export function feedLogsToUi() {
  if (sinkAdded) return;
  sinkAdded = true;
  addLogSink((level, msg, fields) => live.log(level, msg, fields));
}

export const ui: Command = async ({ config, store, runner, flags, configPath }) => {
  const port = uiPort(flags);
  if (!port) {
    console.error(`--port phải là số cổng: ${flags.port}`);
    return 2;
  }
  feedLogsToUi();
  let current = { config, store, runner };
  const reload = () => {
    const next = loadConfig(configPath).config;
    current.store.close();
    const nextStore = new Store(join(next.dataDir, 'runner.db'));
    current = { config: next, store: nextStore, runner: new Runner(next, nextStore) };
    log('info', 'đã đọc lại cấu hình', { config: configPath });
    return { ...current, configPath, mode: 'config' as const };
  };
  const server = new UiServer({ config, store, runner, configPath, mode: 'config' }, { port, reload }).start();
  log('info', `giao diện web (chỉ cấu hình — runner tắt): ${server.url}`);
  await new Promise<void>((done) => {
    process.on('SIGINT', done);
    process.on('SIGTERM', done);
  });
  server.stop();
  return 0;
};
