/* Registry `new-york-v4` của shadcn viết sẵn `import { cn } from "cn"`; CLI không đổi sang alias dự án và tự cài gói npm rác `cn`. */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');
const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('Cách dùng: bun run ui:add <component...> [--overwrite]');
  process.exit(1);
}

const run = (cmd: string[]) => {
  const r = Bun.spawnSync(cmd, { cwd: root, stdin: 'inherit', stdout: 'inherit', stderr: 'inherit' });
  if (r.exitCode !== 0) process.exit(r.exitCode ?? 1);
};

run(['bunx', '--bun', 'shadcn@latest', 'add', ...args, '--yes']);

const config = JSON.parse(readFileSync(join(root, 'components.json'), 'utf8'));
const uiDir = join(root, 'src', (config.aliases.ui as string).replace(/^@\//, ''));
const utilsAlias: string = config.aliases.utils;
let fixed = 0;
for (const file of readdirSync(uiDir).filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'))) {
  const path = join(uiDir, file);
  const src = readFileSync(path, 'utf8');
  const out = src.replace(/from (["'])cn\1/g, `from "${utilsAlias}"`);
  if (out !== src) {
    writeFileSync(path, out);
    fixed++;
  }
}
if (fixed) console.log(`✔ Đã sửa import cn → "${utilsAlias}" trong ${fixed} file`);

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
if (pkg.dependencies?.cn) {
  run(['bun', 'remove', 'cn']);
  console.log('✔ Đã gỡ gói npm "cn" (CLI cài nhầm)');
}
