
export type ApprovalStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
export type StepStatus = 'Waiting' | 'Pending' | 'Approved' | 'Rejected';
export type ApprovalType = 'leave' | 'attendance_correction' | 'overtime' | 'document_publish';

export interface IPersonBrief {
  id: string;
  code: string;
  fullName: string;
  departmentName: string | null;
}

export interface IApprovalStep {
  order: number;
  kind: 'Manager' | 'Hr' | 'Finance';
  approverName: string | null;
  status: StepStatus;
  decidedByName: string | null;
  decidedAt: string | null;
  comment: string | null;
  onBehalfOfName: string | null;
}

export interface IApproval {
  id: string;
  type: ApprovalType | string;
  subjectId: string;
  title: string;
  summary: string;
  status: ApprovalStatus;
  requester: IPersonBrief;
  createdAt: string;
  decidedAt: string | null;
  steps: IApprovalStep[];
  canDecide: boolean;
  canCancel: boolean;
  decideOnBehalfOfName: string | null;
}

export type DelegationStatus = 'Upcoming' | 'Active' | 'Expired' | 'Revoked';

export interface IDelegation {
  id: string;
  delegator: IPersonBrief;
  delegate: IPersonBrief;
  fromDate: string;
  toDate: string;
  note: string | null;
  status: DelegationStatus;
  createdAt: string;
  createdByName: string;
  revokedAt: string | null;
  revokedByName: string | null;
  canRevoke: boolean;
}

export interface IMyDelegations {
  employeeId: string | null;
  canDelegate: boolean;
  given: IDelegation[];
  received: IDelegation[];
}

export interface ICreateDelegation {
  delegatorEmployeeId: string | null;
  delegateEmployeeId: string;
  fromDate: string;
  toDate: string;
  note: string | null;
}
