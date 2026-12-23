import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(import.meta.dir, '..');
const WAIVER = 'fetch-when-open-ok:';
const WAIVED = new RegExp(`${WAIVER}\\s*\\S`);
const OVERLAY = /(?:return|=>)\s*\(?\s*<(Dialog|Sheet|AlertDialog)\s[^>]*?\bopen=\{/g;
const ALWAYS_OPEN = /(?:return|=>)\s*\(?\s*<(?:Dialog|Sheet|AlertDialog)\s+open[\s>]/;
const EARLY_NULL = /\bif\s*\(([^)]*)\)\s*return null/g;
const QUERY_CALL = /\b(useQuery|useInfiniteQuery|useSuspenseQuery|useQueries)\(/;
const PRELOADED = new Set(['useMe', 'useMyProfile']);
const IGNORED_IDENTS = new Set(['true', 'false', 'null', 'undefined', 'length']);

const lineOf = (source: string, index: number) => source.slice(0, index).split('\n').length;

function walk(dir: string, ext: RegExp, acc: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, ext, acc);
    else if (ext.test(p)) acc.push(p);
  }
  return acc;
}

function balanced(source: string, openIndex: number, open: string, close: string): string {
  let depth = 0;
  for (let i = openIndex; i < source.length; i++) {
    if (source[i] === open) depth++;
    else if (source[i] === close && --depth === 0) return source.slice(openIndex + 1, i);
  }
  return source.slice(openIndex + 1);
}

function topLevelBlocks(source: string): { name: string; start: number; body: string }[] {
  const re = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\s+(\w+)|const\s+(\w+)\s*=)/gm;
  const heads: { name: string; start: number }[] = [];
  for (let m = re.exec(source); m; m = re.exec(source)) heads.push({ name: m[1] ?? m[2], start: m.index });
  return heads.map((h, i) => ({ ...h, body: source.slice(h.start, heads[i + 1]?.start ?? source.length) }));
}

export function collectQueryHooks(sources: string[]): Set<string> {
  const blocks = sources.flatMap((s) => topLevelBlocks(s)).filter((b) => /^use[A-Z]/.test(b.name));
  const hooks = new Set(blocks.filter((b) => !PRELOADED.has(b.name) && QUERY_CALL.test(b.body)).map((b) => b.name));
  for (let grew = true; grew;) {
    grew = false;
    for (const b of blocks) {
      if (hooks.has(b.name) || PRELOADED.has(b.name)) continue;
      if ([...b.body.matchAll(/\b(use[A-Z]\w*)\(/g)].some((m) => m[1] !== b.name && hooks.has(m[1]))) {
        hooks.add(b.name);
        grew = true;
      }
    }
  }
  return hooks;
}

const identifiers = (expr: string) =>
  new Set([...expr.matchAll(/[A-Za-z_$][\w$]*/g)].map((m) => m[0]).filter((x) => !IGNORED_IDENTS.has(x)));

export function findViolations(source: string, queryHooks: Set<string>): string[] {
  const out: string[] = [];
  const lines = source.split('\n');
  for (const block of topLevelBlocks(source)) {
    const gates = new Set<string>();
    for (const m of block.body.matchAll(OVERLAY)) {
      const expr = balanced(block.body, m.index + m[0].length - 1, '{', '}');
      for (const id of identifiers(expr)) gates.add(id);
    }
    if (ALWAYS_OPEN.test(block.body))
      for (const m of block.body.matchAll(EARLY_NULL)) for (const id of identifiers(m[1])) gates.add(id);
    if (!gates.size) continue;
    for (const m of block.body.matchAll(/\b(use[A-Z]\w*)\(/g)) {
      const hook = m[1];
      if (hook === block.name) continue;
      if (hook !== 'useQuery' && hook !== 'useInfiniteQuery' && !queryHooks.has(hook)) continue;
      const args = balanced(block.body, m.index + m[0].length - 1, '(', ')');
      if (/\benabled\b/.test(args) || [...identifiers(args)].some((id) => gates.has(id))) continue;
      const line = lineOf(source, block.start + m.index);
      if (WAIVED.test(lines[line - 2] ?? '') || WAIVED.test(lines[line - 1] ?? '')) continue;
      out.push(`dòng ${line}: ${block.name} gọi ${hook}() không phụ thuộc trạng thái mở (${[...gates].join(', ')}) — truyền điều kiện mở vào tham số enabled của hook (vd useEmployees({}, open)), hoặc chuyển phần tải dữ liệu vào component con chỉ gắn khi mở; cố ý tải sẵn thì thêm dòng // ${WAIVER} <lý do> ngay trên lời gọi`);
    }
  }
  return out;
}

if (import.meta.main) {
  const src = join(root, 'src');
  const all = walk(src, /\.tsx?$/);
  const queryHooks = collectQueryHooks(all.map((f) => readFileSync(f, 'utf8')));
  const args = process.argv.slice(2);
  const files = (args.length ? args.map((a) => join(process.cwd(), a)) : all.filter((f) => f.endsWith('.tsx')))
    .filter((f) => !f.includes(join('components', 'common')));
  let bad = 0;
  for (const f of files) {
    for (const v of findViolations(readFileSync(f, 'utf8'), queryHooks)) {
      console.error(`${relative(root, f)}: ${v}`);
      bad++;
    }
  }
  if (bad) {
    console.error(`\n${bad} hộp thoại / khung bên tải dữ liệu khi đang đóng (.claude/rules/frontend.md — chỉ tải khi mở).`);
    process.exit(1);
  }
}
