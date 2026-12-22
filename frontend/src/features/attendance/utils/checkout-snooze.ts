import { STORAGE_KEY } from '@/config/env';

/** "Tôi còn làm": ẩn khung nhắc chấm ra 1 giờ trên trình duyệt này (theo nhân viên). Chỉ là tiện ích hiển thị, không đăng ký tăng ca. */
const SNOOZE_MS = 60 * 60_000;

/** Dự phòng khi trình duyệt chặn localStorage (chế độ riêng tư): chỉ nhớ trong phiên. */
let memory: string | null = null;

export function snoozeCheckout(employeeId: string) {
  memory = `${employeeId}|${Date.now() + SNOOZE_MS}`;
  try {
    localStorage.setItem(STORAGE_KEY.checkoutSnooze, memory);
  } catch {
    /* đã có memory */
  }
}

export function isCheckoutSnoozed(employeeId: string) {
  let value = memory;
  try {
    value = localStorage.getItem(STORAGE_KEY.checkoutSnooze) ?? memory;
  } catch {
    /* dùng memory */
  }
  const [id, until] = value?.split('|') ?? [];
  return id === employeeId && Date.now() < Number(until);
}
