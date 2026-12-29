
export type EmployeeStatus = 'Probation' | 'Active' | 'Resigned';

export interface IAccountSummary {
  userName: string;
  roles: string[];
  isActive: boolean;
  mustChangePassword: boolean;
  invitePending: boolean;
  lastLoginAt: string | null;
  twoFactorEnabled: boolean;
  isBot: boolean;
}

export interface IEmployee {
  id: string;
  code: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  departmentId: string | null;
  departmentName: string | null;
  positionId: string | null;
  positionName: string | null;
  positionLevel: number | null;
  jobTitle: string | null;
  managerId: string | null;
  managerName: string | null;
  status: EmployeeStatus | null;
  joinedAt: string | null;
  leftAt: string | null;
  userId: string | null;
  account: IAccountSummary | null;
  avatarUrl: string | null;
}

export interface IEmployeeDetail {
  employee: IEmployee;
  dateOfBirth: string | null;
  note: string | null;
  subordinateCount: number;
}

export interface IUpsertEmployee {
  code?: string | null;
  fullName: string;
  email?: string | null;
  phone?: string | null;
  dateOfBirth?: string | null;
  departmentId?: string | null;
  positionId?: string | null;
  jobTitle?: string | null;
  managerId?: string | null;
  status?: EmployeeStatus | null;
  joinedAt: string;
  note?: string | null;
}

export interface IEmployeeFilter {
  search?: string;
  departmentId?: string;
  includeResigned?: boolean;
  onlyResigned?: boolean;
  inOffice?: boolean;
}

export type OfficeStatusKind = 'attention' | 'meeting' | 'working' | 'idle' | 'present' | 'person';

export interface IOfficeStatus {
  employeeId: string;
  status: OfficeStatusKind;
  detail: string | null;
}

export interface IOfficePresence {
  available: boolean;
  items: IOfficeStatus[];
}

export interface IBulkUpdateEmployees {
  ids: string[];
  setDepartment: boolean;
  departmentId: string | null;
  setPosition: boolean;
  positionId: string | null;
  setManager: boolean;
  managerId: string | null;
}

export type AccountMode = 'invite' | 'password';

export interface IAccountCreated {
  userId: string;
  userName: string;
  tempPassword: string | null;
  inviteSent: boolean;
}

export interface IDepartment {
  id: string;
  name: string;
  code: string | null;
  parentId: string | null;
  headEmployeeId: string | null;
  headName: string | null;
  mapZone: string | null;
  sortOrder: number;
  employeeCount: number;
  description: string | null;
  hasGuide: boolean;
}

export interface IUpsertDepartment {
  name: string;
  code?: string | null;
  parentId?: string | null;
  headEmployeeId?: string | null;
  mapZone?: string | null;
  sortOrder?: number;
}

export interface IPosition {
  id: string;
  name: string;
  level: number;
  sortOrder: number;
  employeeCount: number;
  description: string | null;
  hasGuide: boolean;
  selfPublishDocuments: boolean;
  financePermissions: number;
  departmentCount: number;
  manageTaskColumns: boolean;
  postNewsViaAi: boolean;
}

export interface IUpsertPosition {
  name: string;
  level: number;
  sortOrder?: number;
  selfPublishDocuments?: boolean;
  financePermissions?: number;
  manageTaskColumns?: boolean;
  postNewsViaAi?: boolean;
}

export interface IMyFinanceAccess { permissions: number; canManage: boolean }

export const FINANCE_PERMISSION = { view: 1, record: 2, approve: 4, admin: 8 } as const;

export interface IImportRow {
  row: number;
  code: string | null;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  dateOfBirth: string | null;
  departmentName: string | null;
  positionName: string | null;
  jobTitle: string | null;
  managerCode: string | null;
  managerName: string | null;
  joinedAt: string | null;
  status: string;
  errors: string[];
}

export interface IImportPreview {
  rows: IImportRow[];
  validCount: number;
  errorCount: number;
  fileError: string | null;
}

export interface IImportResult {
  created: number;
  codes: string[];
}

export interface IGuide {
  description: string | null;
  guide: string | null;
  guideUpdatedAt: string | null;
  guideUpdatedByName: string | null;
}
export interface IDepartmentDetail {
  id: string; name: string; code: string | null; parentId: string | null; parentName: string | null;
  headEmployeeId: string | null; headName: string | null; employeeCount: number; guide: IGuide; canEditGuide: boolean;
}
export interface IPositionDetail { id: string; name: string; level: number; employeeCount: number; guide: IGuide; canEditGuide: boolean }
export interface IRolePerson { id: string; code: string; fullName: string; jobTitle: string | null; positionName: string | null }
export interface IRoleDepartment { id: string; name: string; code: string | null; headName: string | null; isHead: boolean; description: string | null; guide: string | null }
export interface IRolePosition { id: string; name: string; level: number; description: string | null; guide: string | null }
export interface IMyRole { me: IRolePerson; position: IRolePosition | null; departments: IRoleDepartment[]; manager: IRolePerson | null; headOf: string[] }
