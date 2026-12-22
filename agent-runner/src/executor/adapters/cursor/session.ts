import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { jsonObject, type McpServer, readJsonObject } from '../shared';

export const cursorMcpFile = (home: string) => join(home, '.cursor', 'mcp.json');

export const cursorPermissionsFile = (cwd: string) => join(cwd, '.cursor', 'cli.json');

/* Cursor CLI tạo `cli-config.json` trong HOME ở lần chạy đầu → chưa có thì chắc chắn chưa đăng nhập. */
export const cursorEverRan = (home: string) => existsSync(join(home, '.cursor', 'cli-config.json'));

export function cursorHasSession(home: string, _cwd: string, sessionId: string): boolean {
  if (!/^[A-Za-z0-9-]+$/.test(sessionId)) return false;
  const chats = join(home, '.cursor', 'chats');
  try {
    return readdirSync(chats).some((workspace) => existsSync(join(chats, workspace, sessionId)));
  } catch {
    return false;
  }
}

/* Cursor CLI không có cờ truyền file MCP; Cursor thay `${env:BIẾN}` trong `headers` theo env lúc chạy (đã thử). */
export function writeCursorMcp(home: string, servers: McpServer[]): string[] {
  const file = cursorMcpFile(home);
  const current = readJsonObject(file);
  const mcpServers = jsonObject(current.mcpServers);
  for (const s of servers)
    mcpServers[s.name] = {
      url: s.url,
      ...(s.bearerEnv ? { headers: { Authorization: `Bearer \${env:${s.bearerEnv}}` } } : {}),
    };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ ...current, mcpServers }, null, 2)}\n`, { mode: 0o600 });
  return servers.map((s) => s.name);
}

export const mcpOnlyPermissions = (servers: string[]) =>
  `${JSON.stringify({ permissions: { allow: servers.map((name) => `Mcp(${name}:*)`), deny: ['Shell(*)', 'Write(**)', 'Read(**)'] } }, null, 2)}\n`;

export function syncCursorPermissions(cwd: string, servers: string[], restricted: boolean) {
  const file = cursorPermissionsFile(cwd);
  const ours = mcpOnlyPermissions(servers);
  if (restricted) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, ours);
    return;
  }
  try {
    if (readFileSync(file, 'utf8') === ours) rmSync(file, { force: true });
  } catch {}
}
