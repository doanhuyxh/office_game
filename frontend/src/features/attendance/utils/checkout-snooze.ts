import { STORAGE_KEY } from '@/config/env';

const SNOOZE_MS = 60 * 60_000;

let memory: string | null = null;

export function snoozeCheckout(employeeId: string) {
  memory = `${employeeId}|${Date.now() + SNOOZE_MS}`;
  try {
    localStorage.setItem(STORAGE_KEY.checkoutSnooze, memory);
  } catch {
  }
}

export function isCheckoutSnoozed(employeeId: string) {
  let value = memory;
  try {
    value = localStorage.getItem(STORAGE_KEY.checkoutSnooze) ?? memory;
  } catch {
  }
  const [id, until] = value?.split('|') ?? [];
  return id === employeeId && Date.now() < Number(until);
}
