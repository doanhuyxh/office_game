import type { FilePreviewKind } from '@/components/common/file-viewer';
export type ProjectKind = 'Internal' | 'Client';
export type ProjectStatus = 'Active' | 'Closed';
export type MemberRole = 'Member' | 'Manager';
export type MilestoneStatus = 'Open' | 'Accepted';
export interface ITaskColumn {
  id: string; name: string; position: number; color: string; isDone: boolean; approverOnly: boolean; taskCount: number; wakeFollowers?: boolean; wakeBotIds?: string[] | null;
  hasGuide?: boolean; guide?: string | null; unblocksDependents?: boolean;
}
export interface ITaskColumnRequest { name: string; color?: string | null; isDone: boolean; approverOnly: boolean; wakeFollowers: boolean; wakeBotIds: string[]; guide?: string;
  unblocksDependents: boolean }

export interface ISalesContractRef { id: string; code: string; title: string; customerName: string; status: string; businessLineId: string | null }
export interface IInstallmentRef { id: string; contractId: string; title: string; dueOn: string; cancelled: boolean }
export interface IMember { employeeId: string; code: string | null; fullName: string; jobTitle: string | null; role: MemberRole; isActive: boolean; avatarUrl?: string | null; isBot?: boolean }
export interface IProjectDepartment { id: string; name: string; isLead: boolean }
export interface IProject {
  id: string; code: string; name: string; description: string | null; kind: ProjectKind; status: ProjectStatus; departments: IProjectDepartment[];
  viaDepartment: boolean;
  businessLineId: string | null; contracts: ISalesContractRef[]; startOn: string | null; endOn: string | null; budgetManDays: number | null; myRole: MemberRole | null;
  canManage: boolean; canWork: boolean; canComment: boolean; memberCount: number;
  wikiPages: number;
  lastWorkedAt?: string | null;
  tasks: { open: number; done: number; overdue: number }; milestonesOpen: number; milestonesAccepted: number; createdAt: string;
  progress: IProjectProgress;
  sequential: boolean;
  canManageColumns: boolean;
}
export type ProjectHealth = 'OnTrack' | 'AtRisk' | 'Late';
export interface IProjectProgress {
  total: number; done: number; overdue: number; percentDone: number | null; timeElapsedPercent: number | null;
  nextMilestone: { title: string; dueOn: string | null; overdue: boolean } | null; milestonesOverdue: number; health: ProjectHealth | null; healthReasons: string[];
}
export interface IMilestone {
  id: string; order: number; title: string; dueOn: string | null; status: MilestoneStatus; installmentId: string | null; installmentTitle: string | null;
  installmentDueOn: string | null; acceptedOn: string | null; acceptedByName: string | null; note: string | null; tasksOpen: number; tasksDone: number;
  attachments: IMilestoneAttachment[];
}
export interface IMilestoneAttachment extends ICommentAttachment { previewKind: FilePreviewKind; uploadedByName: string; uploadedAt: string }
export type ProjectAccess = 'view' | 'work' | 'manage' | 'columns' | 'effort' | 'finance' | 'documents' | 'wiki' | 'wikiEdit' | 'wikiManage';
export interface IProjectDetail { project: IProject; members: IMember[]; milestones: IMilestone[]; workGuide: string | null; columns: ITaskColumn[]; myAccess: ProjectAccess[] }
export interface IProjectAppendix {
  capabilities: { key: ProjectAccess; label: string }[];
  personas: { key: 'manager' | 'member' | 'department' | 'hr' | 'finance' | 'columns'; label: string; who: string; allowed: ProjectAccess[] }[];
  departments: { id: string; name: string; isLead: boolean; employeeCount: number }[];
  members: { employeeId: string; code: string | null; fullName: string; departmentName: string | null; role: MemberRole; isBot: boolean; isActive: boolean }[];
}
export interface ITask {
  id: string; projectId: string; code: string; title: string; description: string | null; columnId: string; columnName: string; columnColor: string;
  done: boolean; rank: number; assigneeEmployeeId: string | null;
  assigneeName: string | null; milestoneId: string | null; dueOn: string | null; estimateDays: number | null; overdue: boolean; commentCount: number; createdAt: string;
  createdByName: string; completedAt: string | null; projectName: string | null;
  createdByBot: boolean;
  mediaLinks: string[];
  mediaCount: number;
  waitingOn?: number;
  followerCount?: number;
}
export interface ITaskRef { id: string; code: string; title: string; done: boolean; ready?: boolean }
export interface ITaskFollower { employeeId: string; code: string | null; fullName: string; isBot: boolean }
export interface ICommentAttachment { id: string; fileName: string; contentType: string; size: number; isImage: boolean; url: string }
export interface IComment { id: string; content: string; authorName: string; createdAt: string; byBot: boolean; canDelete: boolean; attachments?: ICommentAttachment[];
  viaUploadLink?: boolean }
export interface IUploadLinkCreated { id: string; token: string; expiresAt: string }
export interface IUploadLink { id: string; createdAt: string; expiresAt: string; fileCount: number }
export interface ICommentUploadTicket { id: string; url: string; contentType: string; expiresAt: string }
export type TaskActivityKind = 'Created' | 'Moved' | 'Assigned' | 'DueChanged' | 'Edited' | 'Depends' | 'CommentDeleted' | 'Follow' | 'Unfollow' | 'Reviewer' | 'StreakBlocked';
export interface ITaskActivity { id: string; kind: TaskActivityKind; from: string | null; to: string | null; note: string | null; actorName: string; byBot: boolean; at: string }
export interface ITaskDetail { task: ITask; comments: IComment[]; activities: ITaskActivity[]; sequential: boolean; canApprove: boolean; columns: ITaskColumn[];
  dependsOn?: ITaskRef[]; blocks?: ITaskRef[];
  followers?: ITaskFollower[] }
export interface IEffortCell { employeeId: string; month: string; presentDays: number; percent: number; explicit: boolean; manDays: number }
export interface IEffort {
  months: string[]; members: IMember[]; cells: IEffortCell[]; totalManDays: number; budgetManDays: number | null;
  frozenMonths: string[]; canEditFrozen: boolean;
}

export interface IContractMoney {
  id: string; code: string; title: string; customerName: string; status: string; valueBeforeTax: number; vatRate: number; totalValue: number; collected: number; outstanding: number;
}
export interface IMonthMoney { month: string; manDays: number; labor: number; laborEstimated: boolean; directExpense: number; otherIncome: number; collected: number }
export interface ICategoryMoney { name: string; isIncome: boolean; amount: number }
export interface IPersonMoney { employeeId: string; fullName: string; manDays: number; labor: number }
export interface IProjectFinancials {
  projectId: string; code: string; name: string; status: ProjectStatus; kind: ProjectKind; revenue: number; vat: number; otherIncome: number; labor: number;
  directExpense: number; profit: number; marginPercent: number | null; collected: number; outstanding: number; manDays: number; budgetManDays: number | null;
  hasEstimate: boolean; contracts: IContractMoney[]; months: IMonthMoney[]; categories: ICategoryMoney[]; people: IPersonMoney[] | null;
}

export interface IProjectRequest {
  code: string; name: string; kind: ProjectKind; description?: string | null; departmentIds?: string[]; leadDepartmentId?: string | null; businessLineId?: string | null; salesContractIds?: string[];
  startOn?: string | null; endOn?: string | null; budgetManDays?: number | null; status?: ProjectStatus; memberIds?: string[];
  sequential?: boolean; workGuide?: string | null;
}
export interface ITaskRequest {
  title: string; description?: string | null; columnId?: string | null; assigneeEmployeeId?: string | null; milestoneId?: string | null; dueOn?: string | null; estimateDays?: number | null;
  mediaLinks?: string[];
  note?: string | null;
}
export interface IMilestoneOpenTask { code: string; title: string }
export interface IMilestoneRequest { title: string; dueOn?: string | null; installmentId?: string | null; note?: string | null }

export type ChangeRequestStatus = 'Draft' | 'Sent' | 'Approved' | 'Rejected' | 'Cancelled';
export interface IChangeRequest {
  id: string; number: number; code: string; title: string; description: string | null; estimateManDays: number | null; billable: boolean; status: ChangeRequestStatus;
  sentOn: string | null; decidedOn: string | null; decidedByName: string | null; decisionNote: string | null; budgetAddedManDays: number | null; createdAt: string; createdByName: string;
  appendix: { id: string; code: string; contractId: string; contractCode: string; signedOn: string } | null;
}
export interface IChangeRequestRequest { title: string; description?: string | null; estimateManDays?: number | null; billable: boolean }

export interface IProjectActivity {
  id: string; projectId: string; projectName: string; taskId: string; taskCode: string; taskTitle: string;
  kind: TaskActivityKind | 'Commented';
  from: string | null; to: string | null; text: string | null; actorName: string; byBot: boolean; at: string;
  member: boolean;
}
export interface IProjectActivityFeed { cursor: string; items: IProjectActivity[] }

export interface IAgentSettings {
  maxBotTasksPerDay: number; maxBotStreak: number; isDefault: boolean; updatedAt: string | null; updatedByName: string | null;
  defaultTasksPerDay: number; defaultStreak: number; tasksPerDayMin: number; tasksPerDayMax: number; streakMin: number; streakMax: number;
}
export interface IAgentSettingsRequest { maxBotTasksPerDay: number; maxBotStreak: number }

export type BulkTaskAction = 'move' | 'assign' | 'due' | 'follow' | 'unfollow' | 'delete';
export type BulkDueMode = 'set' | 'clear' | 'shift';
export interface IBulkTasksRequest {
  taskIds: string[]; action: BulkTaskAction;
  columnId?: string; note?: string | null;
  assigneeEmployeeId?: string | null;
  dueMode?: BulkDueMode; dueOn?: string; shiftDays?: number;
  followerEmployeeId?: string;
  confirm?: string;
}
export interface IBulkTasksResult { applied: string[]; skipped: { taskId: string; code: string; reason: string }[] }
export interface IEmployeeProject { id: string; code: string; name: string; status: ProjectStatus; role: MemberRole; openTasks: number; canOpen: boolean }
