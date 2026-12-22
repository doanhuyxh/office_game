import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { bridgeCommand } from '../../../hub/mcp-bridge';
import { jsonObject, type McpServer, readJsonObject } from '../shared';

const cliDir = (home: string) => join(home, '.gemini', 'antigravity-cli');

/** File MCP toàn cục của Antigravity: `<HOME>/.gemini/config/mcp_config.json` (`agy mcp add` ghi vào đây). */
export const antigravityMcpFile = (home: string) => join(home, '.gemini', 'config', 'mcp_config.json');

export const antigravityHasSession = (home: string, _cwd: string, sessionId: string) =>
  /^[A-Za-z0-9-]+$/.test(sessionId) && existsSync(join(cliDir(home), 'conversations', `${sessionId}.db`));

export const antigravityEverRan = (home: string) => existsSync(join(cliDir(home), 'installation_id'));

/* Antigravity KHÔNG thay biến môi trường trong `headers` của máy chủ MCP HTTP (`${X}`, `$X`, `${env:X}` gửi nguyên chuỗi) → khai kiểu stdio. */
export function writeAntigravityMcp(home: string, servers: McpServer[]): string[] {
  const file = antigravityMcpFile(home);
  const current = readJsonObject(file);
  const mcpServers = jsonObject(current.mcpServers);
  for (const s of servers) mcpServers[s.name] = { ...bridgeCommand(s.url, s.bearerEnv), disabled: false };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ ...current, mcpServers }, null, 2)}\n`, { mode: 0o600 });
  return servers.map((s) => s.name);
}
