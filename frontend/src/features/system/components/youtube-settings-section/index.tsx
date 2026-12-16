import { SquarePlay } from 'lucide-react';
import { DbSettingsSection } from '../db-settings-section';
import { SettingsGroupCard, type ISettingsField } from '../settings-group-card';

const YOUTUBE_FIELDS: ISettingsField[] = [
  { key: 'apiKey', label: 'Khoá API (YouTube Data API v3)', kind: 'secret', placeholder: 'AIza…', typeOnFirstSave: true,
    hint: 'Khoá Google Cloud đã bật YouTube Data API v3.' },
];

/** Mục Tích hợp → YouTube của tab Cấu hình (TEST-298): khoá đồng bộ kênh YouTube ở Tài sản → MXH. */
export function YouTubeSettingsSection() {
  return (
    <DbSettingsSection group="youtube">
      {(g) => <SettingsGroupCard group={g} icon={SquarePlay} fields={YOUTUBE_FIELDS}
        description={<>
          <span className="block">
            Dùng để đồng bộ số liệu kênh và danh sách video ở Tài sản → MXH → YouTube (chỉ đọc dữ liệu công khai). Chưa có khoá vẫn thêm kênh bằng ID
            <code className="rounded bg-muted px-1 text-xs">UC…</code> và bàn giao được, nhưng không có số liệu / video.
          </span>
          <span className="mt-2 block font-medium text-foreground">Cách lấy khoá</span>
          <span className="block">
            1. Vào Google Cloud Console, chọn hoặc tạo một project. 2. APIs &amp; Services → Library → bật <strong>YouTube Data API v3</strong>.
            3. APIs &amp; Services → Credentials → Create credentials → API key. 4. Nên giới hạn khoá: API restrictions → chỉ YouTube Data API v3.
            Hạn mức mặc định 10.000 đơn vị / ngày; đồng bộ một kênh 500 video tốn khoảng 21 đơn vị.
          </span>
        </>} />}
    </DbSettingsSection>
  );
}
