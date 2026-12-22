import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd()
let input = {}
try { input = JSON.parse(readFileSync(0, 'utf8')) } catch { process.exit(0) }
const file = input?.tool_input?.file_path
if (!file || !file.endsWith('.md') || !existsSync(file)) process.exit(0)
const rel = path.relative(root, path.resolve(root, file)).split(path.sep).join('/')
if (rel.startsWith('..') || rel.includes('node_modules/')) process.exit(0)

const r = spawnSync('bunx', ['markdownlint-cli2@0.24.2', `:${rel}`], { cwd: root, encoding: 'utf8', timeout: 25000 })
if (r.error || r.status === 0) process.exit(0)
const errors = `${r.stdout}\n${r.stderr}`.split('\n').filter((l) => l.includes(' error MD'))
if (!errors.length) process.exit(0)
process.stderr.write(
  `${rel} chưa đúng markdownlint:\n${errors.join('\n')}\n` +
    'Sửa theo luật (hoặc `bunx markdownlint-cli2@0.24.2 --fix ":' + rel + '"` rồi đọc lại diff — trong bảng, `|` nằm trong code span phải viết `\\|`).\n',
)
process.exit(2)
