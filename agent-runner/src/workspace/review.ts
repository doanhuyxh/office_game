import { WorkspaceRefused } from './git';
import type { WorkspaceStrategy } from './strategy';

/**
 * Mode review — bot review có thư mục review RIÊNG (bản clone, không phải worktree), dùng lại cho mọi việc: chỉ chạy phiên THEO DÕI
 * (`jobs/follow.ts` → `prepareReviewDir`: dọn sạch + checkout commit cần review). Việc giao làm cho agent này → từ chối, báo lại trong việc
 * (thư mục review không phải nơi làm / commit / push).
 */
export const reviewWorkspace: WorkspaceStrategy = {
  mode: 'review',
  noBuiltinTools: false,
  async prepare() {
    throw new WorkspaceRefused(
      'agent dùng workspace review (thư mục chỉ để review) — không nhận việc giao làm; giao việc cho agent có workspace worktree / in_place',
    );
  },
};
