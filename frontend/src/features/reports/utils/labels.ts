import { formatNumber } from '@/utils/number';
export const OT_KIND: Record<string, string> = { Weekday: 'Ngày thường · 150%', RestDay: 'Nghỉ tuần · 200%', Holiday: 'Ngày lễ · 300%' };

export const hours = (minutes: number) => formatNumber(minutes / 60);

export const days = (n: number) => formatNumber(n);
