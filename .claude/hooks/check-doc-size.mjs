// Tài liệu cho agent (AGENTS.md, CLAUDE.md, .claude/{architecture,business,rules,agents,skills,commands}/**/*.md) tối đa 8 KB.
//  - File mới / đang dưới ngưỡng mà vượt 8 KB → báo để tách theo domain con.
//  - File đã quá cỡ từ trước (ghi trong doc-size-baseline.json) → chỉ báo khi to hơn mốc đã ghi.
//    Tách xong một file → xoá dòng của nó khỏi baseline (mốc chỉ được giảm, không được tăng).
//
// Hai cách chạy:
//  - Hook PostToolUse (stdin JSON của Claude Code): kiểm file vừa sửa; vi phạm → exit 2 (phản hồi cho Claude, không chặn).
//  - `node .claude/hooks/check-doc-size.mjs --all` (dùng trong /verify): quét mọi tài liệu; vi phạm → in danh sách, exit 1;
//    kèm nhắc file đã dưới 8 KB mà vẫn còn trong baseline.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

const MAX_BYTES = 8 * 1024
const root = process.env.CLAUDE_PROJECT_DIR || process.cwd()
const toRel = (file) => path.relative(root, path.resolve(root, file)).split(path.sep).join('/')

const isAgentDoc = (rel) =>
  rel === 'AGENTS.md' ||
  rel === 'CLAUDE.md' ||
  (rel.endsWith('.md') && /^\.claude\/(architecture|business|rules|agents|skills|commands)\//.test(rel))

function loadBaseline() {
  try { return JSON.parse(readFileSync(path.join(root, '.claude/hooks/doc-size-baseline.json'), 'utf8')) } catch { return {} }
}

/** Trả câu báo lỗi nếu file vi phạm, ngược lại null. */
function check(rel, size, baseline) {
  if (size <= MAX_BYTES) return null
  const allowed = baseline[rel]
  if (allowed !== undefined && size <= allowed) return null
  return allowed !== undefined
    ? `${rel} đã quá cỡ từ trước (mốc ${allowed} byte) và vừa phình lên ${size} byte (+${size - allowed}).`
    : `${rel} dài ${(size / 1024).toFixed(1)} KB, vượt giới hạn 8 KB.`
}

const HOW =
  'Tách theo domain con: chuyển phần chi tiết sang file mới cùng thư mục (vd. foo.md → foo-<phần>.md), ' +
  'thêm dòng vào mục lục (.claude/architecture/README.md hoặc file mảng .claude/business/index-*.md), sửa liên kết tới phần đã dời. ' +
  'Tách xong dưới 8 KB thì xoá dòng của file khỏi .claude/hooks/doc-size-baseline.json.'

function walk(dir, out) {
  if (!existsSync(dir)) return out
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}

if (process.argv.includes('--all')) {
  const baseline = loadBaseline()
  const files = ['AGENTS.md', 'CLAUDE.md', ...['architecture', 'business', 'rules', 'agents', 'skills', 'commands'].map((d) => `.claude/${d}`).flatMap((d) => walk(path.join(root, d), []))]
    .map(toRel)
    .filter((rel) => isAgentDoc(rel) && existsSync(path.join(root, rel)))
  const errors = files.map((rel) => check(rel, statSync(path.join(root, rel)).size, baseline)).filter(Boolean)
  const stale = Object.keys(baseline).filter((rel) => !existsSync(path.join(root, rel)) || statSync(path.join(root, rel)).size <= MAX_BYTES)
  for (const rel of stale) console.log(`Nhắc: ${rel} đã dưới 8 KB hoặc không còn — xoá dòng khỏi doc-size-baseline.json.`)
  if (errors.length) {
    console.error(`${errors.join('\n')}\n${HOW}`)
    process.exit(1)
  }
  console.log(`Tài liệu agent: ${files.length} file, không file nào vượt 8 KB / mốc (còn ${Object.keys(baseline).length} file quá cỡ cũ trong baseline).`)
  process.exit(0)
}

let input = {}
try { input = JSON.parse(readFileSync(0, 'utf8')) } catch { process.exit(0) }
const file = input?.tool_input?.file_path
if (!file || !existsSync(file)) process.exit(0)
const rel = toRel(file)
if (!isAgentDoc(rel)) process.exit(0)
const error = check(rel, statSync(file).size, loadBaseline())
if (!error) process.exit(0)
process.stderr.write(`${error} ${HOW}\n`)
process.exit(2)
