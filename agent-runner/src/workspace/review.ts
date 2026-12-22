import { WorkspaceRefused } from './git';
import type { WorkspaceStrategy } from './strategy';

export const reviewWorkspace: WorkspaceStrategy = {
  mode: 'review',
  noBuiltinTools: false,
  async prepare() {
    throw new WorkspaceRefused(
      'agent dùng workspace review (thư mục chỉ để review) — không nhận việc giao làm; giao việc cho agent có workspace worktree / in_place',
    );
  },
};
