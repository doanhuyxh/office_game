import { http, httpPost } from '@/services/api-client';
import type {
  IBulkTasksRequest, IBulkTasksResult, IComment, ICommentUploadTicket, IUploadLink, IUploadLinkCreated, IEffort, ITaskDetail, IInstallmentRef, IMilestoneAttachment, IMilestoneRequest, IProject, IProjectDetail, IProjectFinancials, IProjectRequest, ISalesContractRef, ITask, ITaskRequest, MemberRole,
  ProjectStatus, ITaskColumnRequest, ChangeRequestStatus, IChangeRequest, IChangeRequestRequest, IProjectActivityFeed, IAgentSettings, IAgentSettingsRequest, IProjectAppendix,
} from '../types/project.types';

const base = '/api/projects';
const send = <T>(method: string, url: string, body?: unknown) => http<T>(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });

export const projectKeys = {
  all: ['projects'] as const,
  /** Tiền tố mọi danh sách dự án — invalidate sau khi làm việc trong dự án (thứ tự theo lần làm gần nhất, TEST-275). */
  lists: ['projects', 'list'] as const,
  list: (mine: boolean) => ['projects', 'list', mine] as const,
  detail: (id: string) => ['projects', 'detail', id] as const,
  tasks: (id: string) => ['projects', 'tasks', id] as const,
  myTasks: ['projects', 'my-tasks'] as const,
  comments: (taskId: string) => ['projects', 'comments', taskId] as const,
  task: (taskId: string) => ['projects', 'task', taskId] as const,
  uploadLinks: (taskId: string) => ['projects', 'upload-links', taskId] as const,
  effort: (id: string) => ['projects', 'effort', id] as const,
  contracts: (search: string) => ['projects', 'sales-contracts', search] as const,
  installments: (projectId: string) => ['projects', 'installments', projectId] as const,
  financials: (id: string) => ['projects', 'financials', id] as const,
  changeRequests: (id: string) => ['projects', 'change-requests', id] as const,
  allFinancials: (status: ProjectStatus | undefined) => ['projects', 'financials', 'all', status] as const,
  agentSettings: ['projects', 'agent-settings'] as const,
  appendix: (id: string) => ['projects', 'appendix', id] as const,
};

export const projectApi = {
  list: (mine: boolean) => http<IProject[]>(`${base}${mine ? '?mine=true' : ''}`),
  get: (id: string) => http<IProjectDetail>(`${base}/${id}`),
  save: (id: string | undefined, b: IProjectRequest): Promise<unknown> => (id ? send('PUT', `${base}/${id}`, b) : httpPost<string>(base, b)),
  addMembers: (id: string, employeeIds: string[], role: MemberRole) => httpPost<void>(`${base}/${id}/members`, { employeeIds, role }),
  changeRole: (id: string, employeeId: string, role: MemberRole) => send<void>('PUT', `${base}/${id}/members/${employeeId}`, { role }),
  removeMember: (id: string, employeeId: string) => send<void>('DELETE', `${base}/${id}/members/${employeeId}`),
  setAllocations: (id: string, month: string, items: { employeeId: string; percent: number | null }[]) => send<void>('PUT', `${base}/${id}/allocations`, { month, items }),
  effort: (id: string) => http<IEffort>(`${base}/${id}/effort`),
  salesContracts: (search: string) => http<ISalesContractRef[]>(`${base}/sales-contracts?search=${encodeURIComponent(search)}`),
  installments: (projectId: string) => http<IInstallmentRef[]>(`${base}/${projectId}/installments`),
  financials: (id: string) => http<IProjectFinancials>(`${base}/${id}/financials`),
  changeRequests: (id: string) => http<IChangeRequest[]>(`${base}/${id}/change-requests`),
  saveChangeRequest: (projectId: string, cid: string | undefined, b: IChangeRequestRequest): Promise<unknown> =>
    (cid ? send('PUT', `${base}/change-requests/${cid}`, b) : httpPost<string>(`${base}/${projectId}/change-requests`, b)),
  moveChangeRequest: (cid: string, status: ChangeRequestStatus, decidedOn?: string | null, note?: string | null) =>
    httpPost<void>(`${base}/change-requests/${cid}/status`, { status, decidedOn: decidedOn || null, note: note || null }),
  allFinancials: (status?: ProjectStatus) => http<IProjectFinancials[]>(`${base}/financials${status ? `?status=${status}` : ''}`),
  addMilestone: (id: string, b: IMilestoneRequest) => httpPost<string>(`${base}/${id}/milestones`, b),
  updateMilestone: (mid: string, b: IMilestoneRequest) => send<void>('PUT', `${base}/milestones/${mid}`, b),
  deleteMilestone: (mid: string) => send<void>('DELETE', `${base}/milestones/${mid}`),
  /** uploadIds: vé tệp biên bản / ảnh (createMilestoneUpload, đã PUT) gắn ngay khi nghiệm thu — TEST-277. */
  acceptMilestone: (mid: string, acceptedOn: string, note: string | null, force = false, uploadIds: string[] = []) =>
    httpPost<void>(`${base}/milestones/${mid}/accept`, { acceptedOn, note, force, uploadIds }),
  /** Huỷ nghiệm thu (bấm nhầm — TEST-278): lý do bắt buộc; đợt thu đã có tiền thu → 409. */
  unacceptMilestone: (mid: string, reason: string) => httpPost<void>(`${base}/milestones/${mid}/unaccept`, { reason }),
  /** Vé tải lên tệp nghiệm thu: PUT tệp thẳng lên `url` (putToS3) rồi gắn bằng attachMilestoneFiles / acceptMilestone. */
  createMilestoneUpload: (mid: string, file: File) =>
    httpPost<ICommentUploadTicket>(`${base}/milestones/${mid}/uploads`, { fileName: file.name, contentType: file.type || null, size: file.size }),
  attachMilestoneFiles: (mid: string, uploadIds: string[]) => httpPost<IMilestoneAttachment[]>(`${base}/milestones/${mid}/attachments`, { uploadIds }),
  deleteMilestoneAttachment: (id: string) => send<void>('DELETE', `${base}/milestone-attachments/${id}`),
  /** Nội dung xem trước (cùng domain, cookie): PDF inline, byte .docx, HTML đã làm sạch (raw = mã gốc), chữ thuần — TEST-284. */
  milestoneAttachmentContentUrl: (id: string, raw?: boolean) => `${base}/milestone-attachments/${id}/content${raw ? '?raw=true' : ''}`,
  /** Bản gọn (TEST-240): description = null, mediaLinks rỗng, chỉ mediaCount — hộp thoại việc lấy chi tiết qua `task(tid)`. */
  tasks: (id: string) => http<ITask[]>(`${base}/${id}/tasks?summary=true`),
  bulkTasks: (projectId: string, b: IBulkTasksRequest) => httpPost<IBulkTasksResult>(`${base}/${projectId}/tasks/bulk`, b),
  myTasks: () => http<ITask[]>(`${base}/tasks/mine`),
  createTask: (id: string, b: ITaskRequest) => httpPost<string>(`${base}/${id}/tasks`, b),
  updateTask: (tid: string, b: ITaskRequest) => send<void>('PUT', `${base}/tasks/${tid}`, b),
  moveTask: (tid: string, columnId: string, note?: string | null) => httpPost<void>(`${base}/tasks/${tid}/move`, { columnId, note: note || null }),
  createColumn: (id: string, b: ITaskColumnRequest) => httpPost<string>(`${base}/${id}/columns`, b),
  updateColumn: (cid: string, b: ITaskColumnRequest) => send<void>('PUT', `${base}/columns/${cid}`, b),
  reorderColumns: (id: string, ids: string[]) => send<void>('PUT', `${base}/${id}/columns/order`, { ids }),
  deleteColumn: (cid: string, moveTo?: string | null) => send<void>('DELETE', `${base}/columns/${cid}${moveTo ? `?moveTo=${moveTo}` : ''}`),
  /** Chi tiết việc KHÔNG kèm bình luận (`comments` rỗng) — web tải bình luận riêng qua `comments` (TEST-194); MCP get_task vẫn có bình luận. */
  task: (tid: string) => http<ITaskDetail>(`${base}/tasks/${tid}?comments=false`),
  deleteTask: (tid: string) => send<void>('DELETE', `${base}/tasks/${tid}`),
  comments: (tid: string) => http<IComment[]>(`${base}/tasks/${tid}/comments`),
  /** Bình luận có thể chỉ có tệp (content rỗng) khi có uploadIds; tối đa 5 tệp. */
  addComment: (tid: string, content: string, uploadIds: string[] = []) =>
    httpPost<string>(`${base}/tasks/${tid}/comments`, uploadIds.length ? { content, uploadIds } : { content }),
  /** Xin vé tải tệp đính kèm bình luận (rồi PUT tệp lên url — `putToS3` ở utils/attachments). */
  createUpload: (tid: string, file: File) =>
    httpPost<ICommentUploadTicket>(`${base}/tasks/${tid}/uploads`, { fileName: file.name, contentType: file.type || null, size: file.size }),
  deleteComment: (commentId: string) => send<void>('DELETE', `${base}/comments/${commentId}`),
  /** Link tải tệp từ thiết bị khác (TEST-175): hạn 15 / 60 / 1440 phút. */
  createUploadLink: (tid: string, minutes: number) => httpPost<IUploadLinkCreated>(`${base}/tasks/${tid}/upload-links`, { minutes }),
  uploadLinks: (tid: string) => http<IUploadLink[]>(`${base}/tasks/${tid}/upload-links`),
  revokeUploadLink: (id: string) => send<void>('DELETE', `${base}/upload-links/${id}`),
  activity: (after: string | null) => http<IProjectActivityFeed>(`${base}/activity${after ? `?after=${encodeURIComponent(after)}` : ''}`),
  setDependencies: (tid: string, dependsOn: string[]) => send<void>('PUT', `${base}/tasks/${tid}/dependencies`, { dependsOn }),
  addFollower: (tid: string, employeeId: string) => send<void>('POST', `${base}/tasks/${tid}/followers/${employeeId}`),
  removeFollower: (tid: string, employeeId: string) => send<void>('DELETE', `${base}/tasks/${tid}/followers/${employeeId}`),
  agentSettings: () => http<IAgentSettings>(`${base}/agent-settings`),
  appendix: (id: string) => http<IProjectAppendix>(`${base}/${id}/appendix`),
  saveAgentSettings: (b: IAgentSettingsRequest) => send<IAgentSettings>('PUT', `${base}/agent-settings`, b),
};
