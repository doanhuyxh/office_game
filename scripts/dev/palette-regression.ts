// Hồi quy bảng màu (TEST-355): biến CSS của bảng hệ thống + bộ màu cũ (thiếu thông số chế độ tối) phải y hệt bản gốc,
// thông số mới đổi đúng phần tối, file giao diện v1 / v2, bộ lọc của public/theme-init.js. Không cần DB / server:
//   bun scripts/dev/palette-regression.ts            (BASE_REF=<commit> để đổi bản gốc đem so)
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as now from '../../frontend/src/utils/theme-palette';

const BASE_REF = process.env.BASE_REF ?? 'b4be86be';
const dir = mkdtempSync(join(tmpdir(), 'palette-base-'));
for (const name of ['theme-palette.ts', 'color.ts']) {
  const git = Bun.spawnSync(['git', 'show', `${BASE_REF}:frontend/src/utils/${name}`]);
  if (git.exitCode !== 0) throw new Error(git.stderr.toString());
  writeFileSync(join(dir, name), git.stdout);
}
const before = await import(pathToFileURL(join(dir, 'theme-palette.ts')).href);

let pass = 0, fail = 0;
const ok = (name: string, cond: boolean, extra?: unknown) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? '✔' : '✘'} ${name}${!cond && extra !== undefined ? ' → ' + JSON.stringify(extra).slice(0, 400) : ''}`);
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

type OldSeeds = { primary: string; surface: string; tint: number; radius: number };
const identical = (old: OldSeeds) => {
  const seeds = now.parseSeeds(old)!;
  return same(now.derivePalette(seeds), before.derivePalette(old)) && same(now.checkPalette(seeds), before.checkPalette(old));
};

for (const p of before.PALETTE_PRESETS as { id: string; seeds: OldSeeds }[]) {
  const current = now.findPreset(p.id)!.seeds;
  ok(`bảng hệ thống «${p.id}» y hệt bản gốc`, identical(p.seeds) && same(now.derivePalette(current), before.derivePalette(p.seeds)));
}

const olds: OldSeeds[] = [];
for (const primary of ['#000000', '#ffffff', '#7e22ce', '#facc15', '#0f766e', '#be185d'])
  for (const surface of ['#7e22ce', '#3f3f46', '#15803d'])
    for (let tint = 0; tint <= now.TINT_MAX; tint++) olds.push({ primary, surface, tint, radius: 0.625 });
const changed = olds.filter((s) => !identical(s));
ok(`${olds.length} bộ màu cũ (thiếu thông số mới) y hệt bản gốc`, changed.length === 0, changed.slice(0, 3));

const purple = now.parseSeeds({ primary: '#7e22ce', surface: '#7e22ce', tint: 0, radius: 0.625 })!;
const base = now.derivePalette(purple);
const deep = now.derivePalette({ ...purple, darkDepth: now.DARK_DEPTH_MAX, darkButton: 'solid' });
ok('thông số mới không đổi chế độ sáng', same(deep.light, base.light));
ok('gần đen: nền / thẻ theo tham chiếu', deep.dark['--background'].startsWith('oklch(0.145 ') && deep.dark['--card'].startsWith('oklch(0.205 '), [deep.dark['--background'], deep.dark['--card']]);
ok('giữ màu đậm: nút tối dùng màu sáng-mode, chữ trắng', deep.dark['--primary'] === base.light['--primary'] && deep.dark['--primary-foreground'].startsWith('oklch(1 '));
ok('giữ màu đậm: viền focus vẫn là màu làm sáng', deep.dark['--ring'] === base.dark['--ring']);

const light = (v: string) => Number(v.slice('oklch('.length).split(' ')[0]);
for (let d = 0; d <= now.DARK_DEPTH_MAX; d++) {
  const v = now.derivePalette({ ...purple, tint: now.TINT_MAX, darkDepth: d }).dark;
  const layers = ['--sidebar', '--background', '--card', '--popover', '--muted', '--border', '--input'].map((k) => light(v[k]));
  ok(`bậc ${d} «${now.DARK_DEPTH_LABELS[d]}»: các lớp không đảo thứ tự`, layers.every((l, i) => i === 0 || l >= layers[i - 1]), layers);
}

const yellow = now.parseSeeds({ primary: '#facc15', surface: '#facc15', tint: 0, radius: 0.5 })!;
ok('giữ màu đậm với màu nhạt: chữ gần đen', light(now.derivePalette({ ...yellow, darkButton: 'solid' }).dark['--primary-foreground']) < 0.3);
ok('cảnh báo link tính theo kiểu nút + độ đậm', now.checkPalette({ ...purple, darkDepth: 3, darkButton: 'solid' }).link < 3 && now.checkPalette({ ...purple, darkDepth: 3 }).link >= 3, [now.checkPalette({ ...purple, darkDepth: 3, darkButton: 'solid' }), now.checkPalette({ ...purple, darkDepth: 3 })]);

const v1 = now.parseThemeFile(JSON.stringify({ officehubTheme: 1, name: 'Cũ', seeds: olds[0] }));
ok('file v1 nhập được, thông số mới lấy mặc định', v1.seeds.darkDepth === 0 && v1.seeds.darkButton === 'auto', v1);
const file = now.toThemeFile('Tím đậm', { ...purple, darkDepth: 2, darkButton: 'solid' });
const v2 = now.parseThemeFile(file);
ok('file v2 xuất rồi nhập giữ thông số', JSON.parse(file).officehubTheme === 2 && v2.seeds.darkDepth === 2 && v2.seeds.darkButton === 'solid', v2);
ok('kiểu nút lạ bị từ chối', now.parseSeeds({ ...purple, darkButton: 'url(x)' }) === null);
ok('độ đậm ngoài thang được kẹp', now.parseSeeds({ ...purple, darkDepth: 99 })!.darkDepth === now.DARK_DEPTH_MAX);

const filter = readFileSync(join(import.meta.dir, '../../frontend/public/theme-init.js'), 'utf8').match(/\/(\^\[a-z0-9 [^\n]*?\$)\/\.test\(v\)/)![1];
const rejected = Object.entries(deep.dark).filter(([, v]) => !new RegExp(filter).test(v));
ok('theme-init.js nhận mọi biến sinh ra', rejected.length === 0, rejected);

rmSync(dir, { recursive: true, force: true });
console.log(`\n${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
