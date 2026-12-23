import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(import.meta.dir, '..');

const lineOf = (source: string, index: number) => source.slice(0, index).split('\n').length;

export function scrollAreasWithoutRelative(source: string): string[] {
  const out: string[] = [];
  const re = /(["'`])((?:(?!\1)[^\\\n])*)\1/g;
  for (let m = re.exec(source); m; m = re.exec(source)) {
    const tokens = m[2].split(/\s+/);
    if (tokens.some((t) => /^([\w-]+:)*overflow-y-auto$/.test(t)) && !tokens.includes('relative'))
      out.push(`dòng ${lineOf(source, m.index)}: vùng cuộn overflow-y-auto thiếu relative — phần tử absolute bên trong (input ẩn của Checkbox) tính vị trí theo khung modal và làm khung cuộn`);
  }
  return out;
}

export function findViolations(source: string): string[] {
  if (source.includes('modal-scroll-ok:')) return scrollAreasWithoutRelative(source);
  const out: string[] = [];
  if (source.includes('<DialogFooter') && !source.includes('<DialogBody'))
    out.push('có DialogFooter nhưng thiếu DialogBody (bọc nội dung giữa header và footer)');
  if (source.includes('<SheetHeader') && !source.includes('<SheetBody'))
    out.push('có SheetHeader nhưng thiếu SheetBody (bọc nội dung sau header)');
  const re = /<(DialogContent|SheetContent)\b[^>]*?className="([^"]*)"/g;
  for (let m = re.exec(source); m; m = re.exec(source)) {
    if (/(^|\s)overflow-y-auto(\s|$)/.test(m[2]))
      out.push(`dòng ${lineOf(source, m.index)}: bỏ overflow-y-auto trên ${m[1]} — để vùng cuộn ở ${m[1] === 'DialogContent' ? 'DialogBody' : 'SheetBody'}`);
  }
  return out;
}

function walk(dir: string, acc: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, acc);
    else if (p.endsWith('.tsx')) acc.push(p);
  }
  return acc;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const files = (args.length ? args.map((a) => join(process.cwd(), a)) : walk(join(root, 'src')))
    .filter((f) => !f.includes(`${join('components', 'common')}`));
  let bad = 0;
  for (const f of files) {
    for (const v of findViolations(readFileSync(f, 'utf8'))) {
      console.error(`${relative(root, f)}: ${v}`);
      bad++;
    }
  }
  if (bad) {
    console.error(`\n${bad} lỗi modal: header + footer cố định, nội dung cuộn trong DialogBody / SheetBody (.claude/architecture/frontend-ui-modal-theme.md).`);
    process.exit(1);
  }
}
