import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const workDir = (dataDir: string, agent: string, name: string) =>
  join(dataDir, 'work', agent, name.replace(/[^A-Za-z0-9._-]/g, '_'));

export const jobDir = (dataDir: string, jobId: number) => join(dataDir, 'jobs', String(jobId));

export function projectFilesAbove(dir: string): string[] {
  const found: string[] = [];
  for (let d = dirname(dir); ; d = dirname(d)) {
    for (const f of ['CLAUDE.md', 'AGENTS.md', '.git']) if (existsSync(join(d, f))) found.push(join(d, f));
    if (dirname(d) === d) return found;
  }
}
