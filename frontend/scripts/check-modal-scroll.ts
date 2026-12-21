/**
 * Chặn tái phạm: modal cố định header + footer, chỉ phần nội dung cuộn (DialogBody / SheetBody — components/common).
 * Báo lỗi khi file .tsx (ngoài components/common):
 *   - có `<DialogFooter` mà không có `<DialogBody` (nội dung dài đẩy footer khỏi màn hình);
 *   - có `<SheetHeader` mà không có `<SheetBody` (header cuộn mất theo nội dung);
 *   - đặt `overflow-y-auto` lên `<DialogContent` / `<SheetContent` (cả khung cuộn, header / footer trôi theo).
 * Ngoại lệ có chủ đích (khung tự chia vùng cuộn riêng): thêm comment `modal-scroll-ok: <lý do>` trong file.
 * Chạy trong `bun run build` — xem .claude/architecture/frontend-ui-modal-theme.md.
 *   bun scripts/check-modal-scroll.ts            # quét src/
 *   bun scripts/check-modal-scroll.ts <file…>    # quét file chỉ định
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(import.meta.dir, '..');

export function findViolations(source: string): string[] {
  if (source.includes('modal-scroll-ok:')) return [];
  const out: string[] = [];
  if (source.includes('<DialogFooter') && !source.includes('<DialogBody'))
    out.push('có DialogFooter nhưng thiếu DialogBody (bọc nội dung giữa header và footer)');
  if (source.includes('<SheetHeader') && !source.includes('<SheetBody'))
    out.push('có SheetHeader nhưng thiếu SheetBody (bọc nội dung sau header)');
  const re = /<(DialogContent|SheetContent)\b[^>]*?className="([^"]*)"/g;
  for (let m = re.exec(source); m; m = re.exec(source)) {
    if (/(^|\s)overflow-y-auto(\s|$)/.test(m[2]))
      out.push(`dòng ${source.slice(0, m.index).split('\n').length}: bỏ overflow-y-auto trên ${m[1]} — để vùng cuộn ở ${m[1] === 'DialogContent' ? 'DialogBody' : 'SheetBody'}`);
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
