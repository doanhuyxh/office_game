import { errText } from '../log';
import type { ChatSummary, MeetingState, MyTask, ProfileResult, ProjectDetail, TaskDetail } from './types';

interface RpcMessage {
  error?: { message?: string };
  result?: ToolResult;
}
interface ToolResult {
  content?: { text?: string }[];
  isError?: boolean;
}

const RPC_TIMEOUT_MS = 30_000;

export class OfficeHubClient {
  private id = 0;
  private initialized = false;

  constructor(
    private readonly url: string,
    private readonly token: string,
  ) {}

  private async rpc<R = ToolResult>(method: string, params: unknown, url = this.url): Promise<R | undefined> {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++this.id, method, params }),
      signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
    });
    if (res.status === 401) throw new Error('OfficeHub từ chối token AI (401) — token sai / đã thu hồi / hết hạn');
    if (!res.ok) throw new Error(`OfficeHub MCP trả ${res.status}`);
    const text = await res.text();
    const payload =
      text
        .split('\n')
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5))
        .pop() ?? text;
    const msg = JSON.parse(payload) as RpcMessage;
    if (msg.error) throw new Error(`MCP ${method}: ${msg.error.message ?? JSON.stringify(msg.error)}`);
    return msg.result as R | undefined;
  }

  async callTool<T = unknown>(name: string, args: Record<string, unknown>): Promise<T> {
    if (!this.initialized) {
      await this.rpc('initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'officehub-agent-runner', version: '1' },
      });
      this.initialized = true;
    }
    const r = await this.rpc('tools/call', { name, arguments: args });
    const text = r?.content?.[0]?.text ?? '';
    if (r?.isError) throw new Error(`${name}: ${text.slice(0, 300)}`);
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as T;
    }
  }

  async toolNames(query: Record<string, string>): Promise<string[]> {
    const u = new URL(this.url);
    for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v);
    const r = await this.rpc<{ tools?: { name?: string }[] }>('tools/list', {}, u.toString());
    return (r?.tools ?? []).map((t) => String(t.name ?? ''));
  }

  async me(): Promise<{ id: string; code: string; fullName: string }> {
    const profile = await this.callTool<ProfileResult | undefined>('get_my_profile', {});
    const e = profile?.employee;
    if (!e?.id || !e?.code) throw new Error('get_my_profile không trả hồ sơ nhân viên (tài khoản chưa gắn nhân viên?)');
    return { id: e.id, code: String(e.code).toUpperCase(), fullName: e.fullName ?? '' };
  }

  getTask(task: string) {
    return this.callTool<TaskDetail | undefined>('get_task', { task });
  }

  getProject(project: string) {
    return this.callTool<ProjectDetail | undefined>('get_project', { project });
  }

  myTasks() {
    return this.callTool<MyTask[] | undefined>('list_my_tasks', {});
  }

  listChats() {
    return this.callTool<ChatSummary[] | undefined>('list_chats', {});
  }

  myMeeting() {
    return this.callTool<MeetingState | undefined>('get_my_meeting', {});
  }

  passTurn() {
    return this.callTool('pass_turn', {});
  }

  async comment(task: string, content: string) {
    try {
      await this.callTool('comment_task', { task, content });
      return true;
    } catch (e) {
      return errText(e);
    }
  }
}
