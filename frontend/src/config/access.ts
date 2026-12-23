import { PATHS } from './paths';
import { ROLE, type Role } from './roles';

export const PAGE_ROLES: Partial<Record<string, readonly Role[]>> = {
  [PATHS.payroll]: [ROLE.admin, ROLE.hr],
  [PATHS.reports]: [ROLE.admin, ROLE.hr, ROLE.manager],
  [PATHS.audit]: [ROLE.admin, ROLE.hr],
  [PATHS.employeeDetail]: [ROLE.admin, ROLE.hr],
  [PATHS.system]: [ROLE.admin],
  [PATHS.webhooks]: [ROLE.admin],
};

export const canAccessPage = (roles: readonly string[] | null | undefined, path: string) => {
  const need = PAGE_ROLES[path];
  return !need || (!!roles && need.some((r) => roles.includes(r)));
};
