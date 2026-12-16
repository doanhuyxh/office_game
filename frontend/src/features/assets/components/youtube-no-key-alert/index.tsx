import { Link } from '@tanstack/react-router';
import { Settings, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/common/button';
import { PATHS } from '@/config/paths';
import { hasRole, useMe } from '@/features/auth';

/**
 * Chưa có khoá YouTube (TEST-298: trang Hệ thống → Cấu hình → YouTube, hoặc `YouTube__ApiKey` trong .env): vẫn thêm kênh bằng ID và bàn giao được,
 * không có số liệu / video. Admin thấy link tới trang cấu hình; người khác thấy lời nhắn liên hệ quản trị viên.
 */
export function YouTubeNoKeyAlert() {
  const { data: me } = useMe();
  const admin = hasRole(me, 'admin');
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm" role="alert" data-testid="youtube-no-key">
      <div className="grid min-w-0 flex-1 basis-64 gap-1">
        <p className="flex items-center gap-2 font-medium"><TriangleAlert className="size-4 shrink-0 text-warning" /> Chưa cấu hình khoá YouTube</p>
        <p className="text-muted-foreground">
          Vẫn thêm kênh bằng ID và bàn giao được. Số liệu và danh sách video chỉ hiện khi có khoá YouTube Data API
          {admin ? ' — đặt khoá ở Hệ thống → Cấu hình → YouTube.' : '. Liên hệ quản trị viên để cấu hình khoá.'}
        </p>
      </div>
      {admin && (
        <Button size="sm" variant="outline" asChild>
          <Link to={PATHS.system} search={{ tab: 'config', section: 'youtube' } as never} data-testid="youtube-no-key-config"><Settings /> Cấu hình khoá</Link>
        </Button>
      )}
    </div>
  );
}
