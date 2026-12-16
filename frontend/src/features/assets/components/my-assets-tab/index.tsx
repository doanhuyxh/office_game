import { Link, useNavigate } from '@tanstack/react-router';
import { ExternalLink, Megaphone } from 'lucide-react';
import { ytCount } from '../../utils/youtube';
import { YouTubeChannelAvatar } from '../youtube-channel-avatar';
import { Button } from '@/components/common/button';
import { PATHS } from '@/config/paths';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/common/table';
import { Spinner } from '@/components/feedback/Spinner';
import { formatDate } from '@/utils/date';
import { useMyAssets, useMyHandovers } from '../../hooks/useAssets';
import { HandoverList } from '../handover-list';
import { PendingReviewsCard } from '../pending-reviews-card';

/**
 * Tab "Của tôi": biên bản chờ xác nhận, thiết bị + tài khoản dịch vụ + tài khoản MXH mình đang giữ (BM Facebook; kênh YouTube — bấm mở trang kênh, TEST-297),
 * các ghế cần mình rà soát (nếu có), biên bản đã có. Nút "Đăng bài" chỉ hiện khi đang giữ BM Facebook.
 */
export function MyAssetsTab() {
  const { data, isLoading } = useMyAssets();
  const navigate = useNavigate();
  const handovers = useMyHandovers().data ?? [];
  const pending = handovers.filter((h) => h.requiresConfirmation && !h.confirmedAt);
  const done = handovers.filter((h) => !(h.requiresConfirmation && !h.confirmedAt));
  if (isLoading) return <Spinner />;
  const devices = data?.devices ?? [];
  const seats = data?.seats ?? [];
  const socials = data?.socials ?? [];
  const hasFacebook = socials.some((a) => a.platform === 'Facebook');
  return (
    <div className="grid grid-cols-1 gap-4">
      {pending.length > 0 && (
        <section className="grid gap-2 rounded-xl border border-warning/40 bg-warning/5 p-4" data-testid="pending-handovers">
          <h3 className="text-sm font-semibold">Biên bản cần bạn xác nhận ({pending.length})</h3>
          <p className="text-xs text-muted-foreground">Kiểm tra đúng thiết bị, số serial rồi bấm "Xác nhận". Hệ thống ghi thời điểm và địa chỉ IP vào biên bản.</p>
          <HandoverList items={pending} show="employee" canConfirm />
        </section>
      )}
      <PendingReviewsCard />
      <section className="grid gap-2">
        <h3 className="text-sm font-semibold">Thiết bị đang giữ</h3>
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Mã</TableHead><TableHead>Thiết bị</TableHead><TableHead className="hidden sm:table-cell">Loại</TableHead>
                <TableHead className="hidden md:table-cell">Serial</TableHead><TableHead>Nhận từ</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {devices.length === 0 && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">Bạn chưa được cấp thiết bị nào.</TableCell></TableRow>}
              {devices.map((d) => (
                <TableRow key={d.id} data-testid="my-device">
                  <TableCell className="font-medium">{d.code}</TableCell>
                  <TableCell>{d.name}</TableCell>
                  <TableCell className="hidden sm:table-cell">{d.categoryName}</TableCell>
                  <TableCell className="hidden md:table-cell">{d.serialNumber ?? '—'}</TableCell>
                  <TableCell>{formatDate(d.assignedAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
      <section className="grid gap-2">
        <h3 className="text-sm font-semibold">Tài khoản dịch vụ</h3>
        <div className="rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Dịch vụ</TableHead><TableHead>Tài khoản</TableHead><TableHead className="hidden sm:table-cell">Vai trò</TableHead><TableHead>Cấp từ</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {seats.length === 0 && <TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">Bạn chưa được cấp tài khoản dịch vụ nào.</TableCell></TableRow>}
              {seats.map((s) => (
                <TableRow key={s.id} data-testid="my-seat">
                  <TableCell className="font-medium">
                    {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline">{s.serviceName}<ExternalLink className="size-3" /></a> : s.serviceName}
                  </TableCell>
                  <TableCell>{s.accountLogin}</TableCell>
                  <TableCell className="hidden sm:table-cell">{s.role ?? '—'}</TableCell>
                  <TableCell>{formatDate(s.grantedAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="text-xs text-muted-foreground">Mật khẩu không lưu trong hệ thống — liên hệ người quản trị dịch vụ nếu cần cấp lại.</p>
      </section>
      {socials.length > 0 && (
        <section className="grid gap-2" data-testid="my-socials">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Tài khoản mạng xã hội</h3>
            {hasFacebook && <Button size="sm" variant="outline" asChild><Link to={PATHS.socialFacebook}><Megaphone /> Đăng bài</Link></Button>}
          </div>
          <div className="rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tài khoản</TableHead><TableHead className="hidden sm:table-cell">Nền tảng</TableHead>
                  <TableHead className="hidden sm:table-cell">Đăng nhập quản trị</TableHead><TableHead>Nhận từ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {socials.map((a) => a.platform === 'YouTube' ? (
                  <TableRow key={a.id} data-testid="my-social" className="cursor-pointer" tabIndex={0}
                    onClick={() => void navigate({ to: PATHS.assetsYoutubeChannel, params: { channelId: a.id } })}
                    onKeyDown={(e) => e.key === 'Enter' && void navigate({ to: PATHS.assetsYoutubeChannel, params: { channelId: a.id } })}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <YouTubeChannelAvatar url={a.thumbnailUrl} name={a.name} />
                        <div className="min-w-0">
                          <div className="truncate font-medium">{a.name}</div>
                          <div className="truncate text-xs text-muted-foreground">
                            {[a.handle ?? `ID ${a.externalId}`, a.videoCount != null ? `${ytCount(a.videoCount)} video` : null].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">YouTube</TableCell>
                    <TableCell className="hidden sm:table-cell">{a.loginHint ?? '—'}</TableCell>
                    <TableCell>{formatDate(a.assignedAt)}</TableCell>
                  </TableRow>
                ) : (
                  <TableRow key={a.id} data-testid="my-social">
                    <TableCell className="font-medium">{a.name}
                      <div className="text-xs font-normal text-muted-foreground">{[a.externalId ? `ID ${a.externalId}` : null, `${a.pageCount} trang`].filter(Boolean).join(' · ')}</div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">Facebook BM</TableCell>
                    <TableCell className="hidden sm:table-cell">{a.loginHint ?? '—'}</TableCell>
                    <TableCell>{formatDate(a.assignedAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {socials.some((a) => a.platform === 'YouTube') && <p className="text-xs text-muted-foreground">Bấm vào kênh YouTube để xem số liệu và danh sách video.</p>}
        </section>
      )}
      {done.length > 0 && (
        <section className="grid gap-2">
          <h3 className="text-sm font-semibold">Biên bản giao nhận</h3>
          <HandoverList items={done} show="employee" />
        </section>
      )}
    </div>
  );
}
