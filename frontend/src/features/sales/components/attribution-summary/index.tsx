import { formatDateTime } from '@/utils/date';
import type { ICustomerAttribution } from '../../types/sales.types';
import { CHANNEL, PLATFORM } from '../../utils/labels';

/** Nguồn khách lần đầu (TEST-321) trong sheet khách: kênh, nền tảng, UTM, quảng cáo, link — chỉ hiện dòng có dữ liệu. */
export function AttributionSummary({ a }: { a: ICustomerAttribution | null }) {
  if (!a) return <p className="text-sm text-muted-foreground">Chưa ghi nguồn khách</p>;
  const rows: [string, string | undefined][] = [
    ['Nền tảng', a.platform && (PLATFORM[a.platform] ?? a.platform)],
    ['Nguồn', a.source], ['Phương tiện', a.medium], ['Chiến dịch', a.campaign], ['Mã chiến dịch', a.campaignId],
    ['Nhóm quảng cáo', a.adGroup], ['Quảng cáo', a.ad], ['Từ khoá', a.term], ['Nội dung', a.content], ['Người giới thiệu', a.referredBy],
    ['gclid', a.clickIds?.gclid], ['fbclid', a.clickIds?.fbclid], ['ttclid', a.clickIds?.ttclid],
    ...Object.entries(a.extra ?? {}) as [string, string][],
  ];
  const link = (label: string, url?: string) => url && (
    <div className="truncate"><span className="text-muted-foreground">{label}: </span>
      <a href={url} target="_blank" rel="noreferrer noopener" className="hover:underline" title={url}>{url}</a></div>
  );
  return (
    <div className="grid gap-1 text-sm" data-testid="customer-attribution">
      <div><span className="font-medium">{CHANNEL[a.channel] ?? a.channel}</span>
        <span className="text-muted-foreground"> · ghi nhận {formatDateTime(a.capturedAt)}</span></div>
      {rows.filter(([, v]) => !!v).map(([k, v]) => <div key={k}><span className="text-muted-foreground">{k}: </span>{v}</div>)}
      {link('Landing', a.landingUrl)}
      {link('Referrer', a.referrerUrl)}
    </div>
  );
}
