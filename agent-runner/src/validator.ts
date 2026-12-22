import type { ChatSummary, MeetingState, MyTask, TaskDetail, TaskRef } from './hub/types';
import { FOLLOW_COMMIT_COMMENTS, FOLLOW_COMMIT_MAX_REFS } from './policy';
import type { TgMessage } from './telegram';

export interface WakeData {
  employee_code: string;
  project_id: string;
  task_id: string;
  task_code: string;
}

export interface ChatWake {
  employee_code: string;
  conversation_id: string;
  message_id: string;
}

export interface MeetingWake {
  employee_code: string;
  session_id: string;
  conversation_id: string;
}

export type Wake =
  | ({ kind: 'task' } & WakeData)
  | ({ kind: 'chat' } & ChatWake)
  | ({ kind: 'meeting' } & MeetingWake)
  | ({ kind: 'follow' } & WakeData);

export type CleanupWake = { kind: 'cleanup' } & WakeData;

export type Incoming = Wake | CleanupWake;

export type Check<T> = { ok: true; value: T } | { ok: false; reason: string };

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TASK_CODE = /^[A-Z0-9]+-\d+$/i;

interface WakeShape {
  keys: string[];
  guids: string[];
  invalid?(d: Record<string, string>): string | undefined;
  build(d: Record<string, string>): Incoming;
}

const TASK_SHAPE: WakeShape = {
  keys: ['employee_code', 'project_id', 'task_id', 'task_code'],
  guids: ['project_id', 'task_id'],
  invalid: (d) => (TASK_CODE.test(d.task_code!) ? undefined : 'task_code sai dạng'),
  build: (d) => ({
    kind: 'task',
    employee_code: d.employee_code!,
    project_id: d.project_id!,
    task_id: d.task_id!,
    task_code: d.task_code!,
  }),
};

const FOLLOW_SHAPE: WakeShape = {
  ...TASK_SHAPE,
  build: (d) => ({ ...(TASK_SHAPE.build(d) as WakeData), kind: 'follow' }),
};

const CLEANUP_SHAPE: WakeShape = {
  ...TASK_SHAPE,
  build: (d) => ({ ...(TASK_SHAPE.build(d) as WakeData), kind: 'cleanup' }),
};

const EVENT_SHAPES: Record<string, WakeShape> = {
  column_entered: FOLLOW_SHAPE,
  task_closed: CLEANUP_SHAPE,
  review_requested: FOLLOW_SHAPE,
  task_done: FOLLOW_SHAPE,
  chat_mention: {
    keys: ['employee_code', 'conversation_id', 'message_id'],
    guids: ['conversation_id', 'message_id'],
    build: (d) => ({
      kind: 'chat',
      employee_code: d.employee_code!,
      conversation_id: d.conversation_id!.toLowerCase(),
      message_id: d.message_id!,
    }),
  },
  meeting_turn: {
    keys: ['employee_code', 'session_id', 'conversation_id'],
    guids: ['session_id', 'conversation_id'],
    build: (d) => ({
      kind: 'meeting',
      employee_code: d.employee_code!,
      session_id: d.session_id!.toLowerCase(),
      conversation_id: d.conversation_id!,
    }),
  },
};

export function parseWake(msg: TgMessage, opts: { groupChatId: string; employeeCode: string }): Check<Incoming> {
  const fail = (reason: string) => ({ ok: false as const, reason });
  if (String(msg.chat.id) !== opts.groupChatId) return fail(`sai nhóm (${msg.chat.id})`);
  const line = (msg.text ?? '')
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.startsWith('{'));
  if (!line) return fail('không có dòng JSON');
  let data: unknown;
  try {
    data = JSON.parse(line);
  } catch {
    return fail('dòng JSON không hợp lệ');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return fail('JSON không phải object');
  const d = data as Record<string, unknown>;
  const shape = (typeof d.event === 'string' && EVENT_SHAPES[d.event]) || TASK_SHAPE;
  if (!shape.keys.every((k) => typeof d[k] === 'string' && (d[k] as string).length > 0))
    return fail(`JSON thiếu trường chuỗi ${shape.keys.join(', ')}`);
  const fields = d as Record<string, string>;
  if (!shape.guids.every((k) => GUID.test(fields[k]!))) return fail(`${shape.guids.join(' / ')} không phải GUID`);
  const invalid = shape.invalid?.(fields);
  if (invalid) return fail(invalid);
  if (fields.employee_code!.toUpperCase() !== opts.employeeCode)
    return fail(`mã nhân viên ${fields.employee_code} không phải của agent này`);
  return { ok: true, value: shape.build(fields) };
}

export function checkTask(
  detail: TaskDetail | null | undefined,
  wake: Pick<WakeData, 'project_id' | 'task_id'>,
  myEmployeeId: string,
): Check<CheckedTask> {
  const t = detail?.task;
  if (!t?.id) return { ok: false, reason: 'không đọc được việc (không còn quyền / đã xoá?)' };
  if (t.id !== wake.task_id) return { ok: false, reason: 'task_id không khớp' };
  if (t.projectId !== wake.project_id) return { ok: false, reason: 'việc không thuộc project_id trong tin' };
  if (t.assigneeEmployeeId !== myEmployeeId) return { ok: false, reason: 'việc không còn giao cho agent này' };
  if (t.done) return { ok: false, reason: 'việc đã xong' };
  const waiting = (detail?.dependsOn ?? []).filter((dep) => !(dep.ready ?? dep.done)).map((dep) => dep.code);
  if (waiting.length) return { ok: false, reason: `việc còn chờ ${waiting.join(', ')}` };
  return {
    ok: true,
    value: {
      title: String(t.title ?? ''),
      code: String(t.code ?? ''),
      dependsOn: refs(detail?.dependsOn),
      blocks: refs(detail?.blocks),
    },
  };
}

function sameTask(
  detail: TaskDetail | null | undefined,
  wake: Pick<WakeData, 'project_id' | 'task_id'>,
): Check<NonNullable<TaskDetail['task']>> {
  const t = detail?.task;
  if (!t?.id) return { ok: false, reason: 'không đọc được việc (không còn quyền / đã xoá?)' };
  if (t.id !== wake.task_id) return { ok: false, reason: 'task_id không khớp' };
  if (t.projectId !== wake.project_id) return { ok: false, reason: 'việc không thuộc project_id trong tin' };
  return { ok: true, value: t };
}

export function checkFollow(
  detail: TaskDetail | null | undefined,
  wake: Pick<WakeData, 'project_id' | 'task_id'>,
  myEmployeeId: string,
): Check<{ title: string; code: string }> {
  const same = sameTask(detail, wake);
  if (!same.ok) return same;
  const t = same.value;
  const following =
    (detail?.followers ?? []).some((f) => f?.employeeId === myEmployeeId) || t.reviewerEmployeeId === myEmployeeId;
  if (!following) return { ok: false, reason: 'agent không còn theo dõi việc này' };
  const columns = detail?.columns ?? [];
  const column = columns.find((c) => c?.id === t.columnId);
  const legacyServer = !columns.some((c) => c && 'wakeFollowers' in c);
  const wakes = column?.wakeFollowers === true || (legacyServer && (column?.isReview === true || t.done === true));
  if (!wakes) return { ok: false, reason: 'việc không còn ở cột đánh thức bot theo dõi' };
  const chosen = Array.isArray(column?.wakeBotIds) ? column.wakeBotIds.filter((id) => typeof id === 'string') : [];
  if (chosen.length && !chosen.some((id) => id.toLowerCase() === myEmployeeId.toLowerCase()))
    return { ok: false, reason: 'agent không nằm trong danh sách bot được đánh thức của cột' };
  return { ok: true, value: { title: String(t.title ?? ''), code: String(t.code ?? '') } };
}

export function actedOnTask(
  before: TaskDetail | null | undefined,
  after: TaskDetail | null | undefined,
  myName: string | undefined,
): boolean {
  if (!after || !myName) return true;
  const seen = new Set<string>();
  for (const x of [...(before?.comments ?? []), ...(before?.activities ?? [])]) if (x?.id) seen.add(x.id);
  const mine = (x: { id?: string; byBot?: boolean } | null | undefined, name: string | undefined) =>
    !!x?.id && !seen.has(x.id) && x.byBot === true && name === myName;
  return (
    (after.comments ?? []).some((c) => mine(c, c?.authorName)) ||
    (after.activities ?? []).some((a) => mine(a, a?.actorName))
  );
}

const HEX_TOKEN = /(?<![\w-])[0-9a-f]{7,40}(?![\w-])/g;

export function commitRefs(detail: TaskDetail | null | undefined, myName: string | undefined): string[] {
  const others = (detail?.comments ?? []).filter((c) => !(c?.byBot === true && !!myName && c.authorName === myName));
  const refs = new Set<string>();
  for (const c of others.slice(-FOLLOW_COMMIT_COMMENTS))
    for (const hex of (typeof c?.content === 'string' ? c.content : '').match(HEX_TOKEN) ?? [])
      if (/\d/.test(hex) && /[a-f]/.test(hex)) refs.add(hex);
  return [...refs].slice(0, FOLLOW_COMMIT_MAX_REFS);
}

export interface CheckedTask {
  title: string;
  code: string;
  dependsOn: string[];
  blocks: string[];
}

function refs(list: TaskRef[] | undefined): string[] {
  if (!Array.isArray(list)) return [];
  return list
    .map((x) => x?.code)
    .filter((c): c is string => typeof c === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(c))
    .slice(0, 10);
}

export function checkChat(list: unknown, conversationId: string): Check<{ conversation: string }> {
  const items: (ChatSummary | null | undefined)[] = Array.isArray(list) ? list : [];
  const id = conversationId.toLowerCase();
  const c =
    items.find((x) => String(x?.conversation ?? '').toLowerCase() === id) ??
    items.find((x) => x?.conversation === 'office');
  if (!c) return { ok: false, reason: 'agent không ở trong hội thoại này' };
  if (!(Number(c.mentionedUnread) > 0)) return { ok: false, reason: 'không còn tin nhắc chưa đọc' };
  return { ok: true, value: { conversation: String(c.conversation) } };
}

export function checkMeeting(m: MeetingState | null | undefined, sessionId: string): Check<{ isChair: boolean }> {
  if (!m?.inMeeting) return { ok: false, reason: 'agent không dự cuộc họp nào đang diễn ra' };
  if (String(m.sessionId ?? '').toLowerCase() !== sessionId.toLowerCase())
    return { ok: false, reason: 'agent đang dự cuộc họp khác' };
  if (m.isMyTurn !== true) return { ok: false, reason: 'không phải lượt của agent' };
  return { ok: true, value: { isChair: m.isChair === true } };
}

export interface StartupTask {
  id: string;
  projectId: string;
  code: string;
}

export interface StartupPick {
  tasks: StartupTask[];
  total: number;
  awaitingHuman: number;
  blocked: number;
  inactive: number;
  noWorkspace: number;
  invalid: number;
}

export function pickStartupTasks(
  list: unknown,
  hasWorkspace: (projectId: string) => boolean = () => true,
): Check<StartupPick> {
  if (!Array.isArray(list)) return { ok: false, reason: 'list_my_tasks không trả danh sách' };
  const pick: StartupPick = {
    tasks: [],
    total: list.length,
    awaitingHuman: 0,
    blocked: 0,
    inactive: 0,
    noWorkspace: 0,
    invalid: 0,
  };
  for (const row of list as (MyTask | null | undefined)[]) {
    const { id, projectId, code } = row ?? {};
    if (
      typeof id !== 'string' ||
      typeof projectId !== 'string' ||
      typeof code !== 'string' ||
      !GUID.test(id) ||
      !GUID.test(projectId) ||
      !TASK_CODE.test(code)
    ) {
      pick.invalid++;
      continue;
    }
    if (typeof row!.awaitingHuman !== 'boolean')
      return { ok: false, reason: 'OfficeHub bản cũ: list_my_tasks chưa trả awaitingHuman (cần bản có TEST-157)' };
    if (row!.projectActive !== true) pick.inactive++;
    else if (Number(row!.waitingOn ?? 0) > 0) pick.blocked++;
    else if (row!.awaitingHuman) pick.awaitingHuman++;
    else if (!hasWorkspace(projectId)) pick.noWorkspace++;
    else pick.tasks.push({ id, projectId, code });
  }
  return { ok: true, value: pick };
}
