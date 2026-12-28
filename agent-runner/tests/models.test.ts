import { expect, test } from 'bun:test';
import { chmodSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { parseAgyModels } from '../src/executor/adapters/antigravity';
import { parseCodexModels } from '../src/executor/adapters/codex';
import { parseCursorModels } from '../src/executor/adapters/cursor';
import { failureLine, listModels } from '../src/executor/models';

test('codex: chỉ model hiển thị, theo priority', () => {
  const raw = JSON.stringify({
    models: [
      { slug: 'b', display_name: 'B', visibility: 'list', priority: 2 },
      { slug: 'x', visibility: 'hide', priority: 0 },
      { slug: 'a', visibility: 'list', priority: 1 },
    ],
  });
  expect(parseCodexModels(raw)).toEqual([
    { id: 'a', label: undefined },
    { id: 'b', label: 'B' },
  ]);
  expect(parseCodexModels('lỗi')).toEqual([]);
});

test('cursor: đọc danh sách sau tiêu đề, bỏ mã màu và đánh dấu', () => {
  const out =
    '\u001b[2mAvailable models\u001b[0m\n\nauto - Auto (default)\n\u001b[36mgpt-6.2\u001b[0m - GPT 6.2 (current, default)\n\nTip: use --model <id> to switch.';
  expect(parseCursorModels(out)).toEqual([
    { id: 'auto', label: 'Auto' },
    { id: 'gpt-6.2', label: 'GPT 6.2' },
  ]);
  expect(parseCursorModels('You are not authenticated.\n\nAvailable models:\n  * default (default)')).toEqual([
    { id: 'default', label: undefined },
  ]);
});

test('antigravity: mỗi dòng id<tab>tên', () => {
  expect(parseAgyModels('Fetching available models...\ngemini-x-high\tGemini X (High)')).toEqual([
    { id: 'gemini-x-high', label: 'Gemini X (High)' },
  ]);
});

test('claude có danh sách sẵn; custom và bin sai báo lỗi', async () => {
  expect((await listModels('claude', '', {})).models.map((m) => m.id)).toContain('sonnet');
  expect((await listModels('custom', '/bin/sh', {})).error).toContain('không liệt kê được');
  expect((await listModels('codex', 'codex', {})).error).toContain('không thấy file chạy');
});

test.skipIf(process.platform === 'win32')('chạy CLI thật theo bin', async () => {
  const bin = `${mkdtempSync(`${tmpdir()}/models-`)}/agy`;
  await Bun.write(bin, '#!/bin/sh\n[ "$1" = models ] && printf "m1\\tModel 1\\n"\n');
  chmodSync(bin, 0o755);
  expect(await listModels('antigravity', bin, {})).toEqual({ models: [{ id: 'm1', label: 'Model 1' }] });
});

test('lỗi CLI: lấy dòng lỗi thay vì dòng tiến trình', () => {
  expect(failureLine('Fetching available models...\nError: Eligibility check failed\nhttps://x.test/?t=1')).toBe(
    'Error: Eligibility check failed',
  );
});
