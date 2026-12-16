import { TriangleAlert } from 'lucide-react';

/** Máy chủ chưa đặt `YouTube__ApiKey`: vẫn thêm kênh bằng ID và bàn giao được, không có số liệu / video. */
export function YouTubeNoKeyAlert() {
  return (
    <div className="grid gap-1 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm" role="alert" data-testid="youtube-no-key">
      <p className="flex items-center gap-2 font-medium"><TriangleAlert className="size-4 shrink-0 text-warning" /> Chưa cấu hình khoá YouTube</p>
      <p className="text-muted-foreground">
        Vẫn thêm kênh bằng ID và bàn giao được. Số liệu và danh sách video chỉ hiện khi quản trị viên đặt khoá YouTube Data API trên máy chủ.
      </p>
    </div>
  );
}
