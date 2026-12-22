export const TZ = 'Asia/Ho_Chi_Minh';

const dateFmt = new Intl.DateTimeFormat('vi-VN', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('vi-VN', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

const DATETIME_NO_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

export function parseInstant(v: Date | string | number): Date {
  if (v instanceof Date || typeof v === 'number') return new Date(v);
  if (DATETIME_NO_ZONE.test(v)) {
    console.warn(`[date] Thời gian thiếu múi giờ từ API: "${v}" — coi là UTC`);
    return new Date(`${v}Z`);
  }
  return new Date(v);
}

export const vnInstant = (date: string, time: string) => `${date}T${time.length === 5 ? `${time}:00` : time}+07:00`;

export const toVnTime = (v: Date | string) => formatTime(v);

export const toVnDate = (v: Date | string) => parseInstant(v).toLocaleDateString('sv-SE', { timeZone: TZ });

export const addDays = (date: string, n: number) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

export const toApiInstant = (v: Date) => v.toISOString();

export const todayVn = () => new Date().toLocaleDateString('sv-SE', { timeZone: TZ });
export const currentMonthVn = () => todayVn().slice(0, 7);

export const formatDate = (v: Date | string | number) => dateFmt.format(parseInstant(v));
export const formatTime = (v: Date | string | number) => timeFmt.format(parseInstant(v));
export const formatDateTime = (v: Date | string | number) => `${formatDate(v)} ${formatTime(v)}`;
export const TZ_LABEL = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'shortOffset' })
  .formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+7';
export const formatDateTimeTz = (v: Date | string | number) => `${formatDateTime(v)} ${TZ_LABEL}`;
export const formatMinutes = (m: number) => {
  const h = Math.floor(m / 60), r = Math.round(m % 60);
  return h && r ? `${h} giờ ${r} phút` : h ? `${h} giờ` : `${r} phút`;
};
