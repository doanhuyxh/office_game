import { ChevronDown } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/common/collapsible';
import { FormField } from '@/components/common/FormField';
import { SelectField } from '@/components/common/SelectField';
import type { AcquisitionChannel, IAttributionInput, ICustomerAttribution } from '../../types/sales.types';
import { CHANNEL, PLATFORM } from '../../utils/labels';

/** Bản ghi đã lưu → dữ liệu điền form (sửa khách). */
export const attributionToInput = (a: ICustomerAttribution | null | undefined): IAttributionInput => (a ? {
  channel: a.channel, platform: a.platform, source: a.source, medium: a.medium, campaign: a.campaign, campaignId: a.campaignId, adGroup: a.adGroup, ad: a.ad,
  term: a.term, content: a.content, landingUrl: a.landingUrl, referrerUrl: a.referrerUrl, referredBy: a.referredBy,
  gclid: a.clickIds?.gclid, fbclid: a.clickIds?.fbclid, ttclid: a.clickIds?.ttclid, extra: a.extra,
} : {});

/** Có nhập gì vào phần nguồn khách chưa (sửa khách cũ chưa có nguồn: không nhập gì → không gửi, BE giữ nguyên). */
export const hasAttributionInput = (i: IAttributionInput) => Object.entries(i).some(([k, v]) => k !== 'extra' && typeof v === 'string' ? v.trim() !== '' : v != null);

/**
 * Mục "Nguồn khách" trong form khách hàng (TEST-321): kênh (bắt buộc với khách mới), nền tảng, nguồn, chiến dịch, link landing;
 * phần "Nâng cao" cho UTM / quảng cáo / mã nhấp. Dán link có `utm_…` → BE tự tách vào ô còn trống khi lưu.
 */
export function AttributionFields({ value, onChange, errors, required }: {
  value: IAttributionInput;
  onChange: (v: IAttributionInput) => void;
  errors: Record<string, string>;
  required: boolean;
}) {
  const set = <K extends keyof IAttributionInput>(k: K, v: IAttributionInput[K]) => onChange({ ...value, [k]: v });
  const err = (k: string) => errors[`attribution.${k}`];
  const field = (k: keyof IAttributionInput, label: string, placeholder?: string, max = 200) => (
    <FormField id={`at-${k}`} label={label} placeholder={placeholder} maxLength={max} value={(value[k] as string | null | undefined) ?? ''}
      onChange={(e) => set(k, e.target.value)} error={err(k)} />
  );
  const advancedFilled = ['medium', 'campaignId', 'adGroup', 'ad', 'term', 'content', 'referrerUrl', 'gclid', 'fbclid', 'ttclid']
    .some((k) => !!value[k as keyof IAttributionInput]);
  return (
    <fieldset className="grid gap-3 rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">Nguồn khách</legend>
      {errors.attribution && <p className="text-xs text-destructive">{errors.attribution}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField id="at-channel" label={required ? 'Kênh khách đến *' : 'Kênh khách đến'} value={value.channel ?? null}
          onChange={(v) => set('channel', v as AcquisitionChannel | null)} placeholder="Chọn kênh…"
          options={(Object.keys(CHANNEL) as AcquisitionChannel[]).map((k) => ({ value: k, label: CHANNEL[k] }))} error={err('channel')} />
        <SelectField id="at-platform" label="Nền tảng" allowEmpty value={value.platform ?? null} onChange={(v) => set('platform', v)}
          options={Object.entries(PLATFORM).map(([k, label]) => ({ value: k, label }))} error={err('platform')} />
        {field('source', 'Nguồn (utm_source)', 'facebook, google…', 100)}
        {field('campaign', 'Chiến dịch (utm_campaign)', 'outsource_t12_2026')}
      </div>
      {value.channel === 'Referral' && field('referredBy', 'Người giới thiệu', 'Anh A – KH-00012')}
      <FormField id="at-landingUrl" label="Link landing" placeholder="https://…?utm_source=…&utm_campaign=…" maxLength={1000} value={value.landingUrl ?? ''}
        onChange={(e) => set('landingUrl', e.target.value)} error={err('landingUrl')}
        hint="Dán link khách vào lần đầu — utm_source / utm_medium / utm_campaign… và gclid / fbclid được tự điền vào ô còn trống khi lưu." />
      <Collapsible defaultOpen={advancedFilled}>
        <CollapsibleTrigger className="group flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ChevronDown className="size-4 transition-transform group-data-[state=open]:rotate-180" /> Nâng cao (UTM, quảng cáo, mã nhấp)
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-3 grid gap-3 sm:grid-cols-2">
          {field('medium', 'Phương tiện (utm_medium)', 'cpc, social, email…', 100)}
          {field('term', 'Từ khoá (utm_term)')}
          {field('content', 'Nội dung (utm_content)')}
          {field('campaignId', 'Mã chiến dịch', undefined, 100)}
          {field('adGroup', 'Nhóm quảng cáo')}
          {field('ad', 'Quảng cáo')}
          {field('gclid', 'gclid (Google)', undefined, 500)}
          {field('fbclid', 'fbclid (Facebook)', undefined, 500)}
          {field('ttclid', 'ttclid (TikTok)', undefined, 500)}
          {field('referrerUrl', 'Link giới thiệu (referrer)', 'https://…', 1000)}
        </CollapsibleContent>
      </Collapsible>
    </fieldset>
  );
}
