import { mkdirSync } from 'node:fs';
import { workDir } from '../core/paths';
import type { WorkspaceStrategy } from './strategy';

export const noneWorkspace: WorkspaceStrategy = {
  mode: 'none',
  noBuiltinTools: true,
  async prepare(c, job) {
    const path = workDir(c.config.dataDir, job.agent, job.label.toUpperCase());
    mkdirSync(path, { recursive: true });
    return { path, branch: '', hasHistory: false, publish: async () => ({ note: '' }) };
  },
};
