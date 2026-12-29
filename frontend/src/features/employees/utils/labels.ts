import type { EmployeeStatus, OfficeStatusKind } from '../types/employee.types';
import { todayVn } from '@/utils/date';

export const STATUS_LABEL: Record<EmployeeStatus, string> = {
  Probation: 'Thử việc',
  Active: 'Chính thức',
  Resigned: 'Đã nghỉ việc',
};

export const STATUS_VARIANT: Record<EmployeeStatus, 'default' | 'secondary' | 'outline'> = {
  Probation: 'secondary',
  Active: 'default',
  Resigned: 'outline',
};

export const OFFICE_STATUS: Record<OfficeStatusKind, { label: string; tone: 'danger' | 'ok' | 'idle' }> = {
  attention: { label: 'Cần chú ý', tone: 'danger' },
  meeting: { label: 'Đang họp', tone: 'ok' },
  working: { label: 'Đang làm việc', tone: 'ok' },
  idle: { label: 'Đang rảnh', tone: 'idle' },
  present: { label: 'Đang ở văn phòng', tone: 'ok' },
  person: { label: 'Đang ở văn phòng', tone: 'ok' },
};

export const ROLE_LABEL: Record<string, string> = {
  admin: 'Quản trị hệ thống',
  hr: 'Nhân sự (HR)',
  manager: 'Quản lý',
  employee: 'Nhân viên',
};

export const GRANTABLE_ROLES = ['manager', 'hr', 'admin'] as const;

export const today = todayVn;
