import { Database } from 'bun:sqlite';

export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'skipped';

export type JobKind = 'task' | 'chat' | 'meeting' | 'follow' | LegacyJobKind;
export type LegacyJobKind = 'review' | 'deploy';

const FOLLOW_KINDS: readonly string[] = ['follow', 'review', 'deploy'];

export const currentKind = (kind: JobKind): Exclude<JobKind, LegacyJobKind> =>
  FOLLOW_KINDS.includes(kind) ? 'follow' : (kind as Exclude<JobKind, LegacyJobKind>);

export const reportKind = (kind: JobKind | string): string => (FOLLOW_KINDS.includes(kind) ? 'task' : kind);

export function taskIdOf(job: Pick<Job, 'kind' | 'key'>): string | undefined {
  if (job.kind === 'task') return job.key;
  if (FOLLOW_KINDS.includes(job.kind)) return job.key.slice(job.key.indexOf(':') + 1);
  return undefined;
}

export interface Job {
  id: number;
  agent: string;
  key: string;
  label: string;
  project_id: string;
  status: JobStatus;
  reason: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  session_id: string | null;
  cost_usd: number | null;
  input_tokens: number | null;
  output_tokens: number | null;
  turns: number | null;
  pr_url: string | null;
  model: string | null;
  model_usage: string | null;
  kind: JobKind;
  cache_read_tokens: number | null;
  cache_write_tokens: number | null;
  executor: string | null;
  cli_ran: number | null;
  usage_sent_at: string | null;
  usage_error: string | null;
  rerun: number | null;
  not_before: string | null;
}

const JOB_COLUMNS_ADDED: [string, string][] = [
  ['model', 'TEXT'],
  ['model_usage', 'TEXT'],
  ['kind', 'TEXT'],
  ['rerun', 'INTEGER'],
  ['not_before', 'TEXT'],
  ['cache_read_tokens', 'INTEGER'],
  ['cache_write_tokens', 'INTEGER'],
  ['executor', 'TEXT'],
  ['cli_ran', 'INTEGER'],
  ['usage_sent_at', 'TEXT'],
  ['usage_error', 'TEXT'],
];

const SESSION_COLUMNS_ADDED: [string, string][] = [
  ['resumes', 'INTEGER'],
  ['kind', 'TEXT'],
  ['summary', 'TEXT'],
  ['transcript_pending', 'INTEGER'],
  ['transcript_sha', 'TEXT'],
  ['transcript_error', 'TEXT'],
];

const LEGACY_CLI_RAN = `status IN ('done', 'failed') AND started_at IS NOT NULL
  AND (session_id IS NOT NULL OR model IS NOT NULL OR cost_usd IS NOT NULL OR turns IS NOT NULL OR input_tokens IS NOT NULL)`;

export interface KindCost {
  kind: string;
  jobs: number;
  cost: number | null;
  costed: number;
  input: number | null;
  output: number | null;
  cache_read: number | null;
  cache_write: number | null;
  input_with_cache: number | null;
}

export interface JobFilter {
  status?: JobStatus;
  agent?: string;
  kind?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

export interface SessionRow {
  key: string;
  agent: string;
  session_id: string | null;
  branch: string;
  worktree: string;
  updated_at: string;
  resumes: number | null;
  kind: string | null;
  summary: string | null;
  transcript_pending: number | null;
  transcript_sha: string | null;
  transcript_error: string | null;
  cleaned_at: string | null;
}

export interface CleanupCandidate extends SessionRow {
  job_kind: string | null;
  active: number;
}

export type JobResult = Partial<
  Pick<
    Job,
    | 'reason'
    | 'session_id'
    | 'cost_usd'
    | 'input_tokens'
    | 'output_tokens'
    | 'cache_read_tokens'
    | 'cache_write_tokens'
    | 'turns'
    | 'pr_url'
    | 'model'
    | 'model_usage'
    | 'executor'
    | 'cli_ran'
  >
>;

const JOB_SELECT = `SELECT id, agent, task_id AS "key", task_code AS label, project_id, status, reason, created_at, started_at, finished_at,
  session_id, cost_usd, input_tokens, output_tokens, turns, pr_url, model, model_usage, kind, cache_read_tokens, cache_write_tokens,
  executor, cli_ran, usage_sent_at, usage_error, rerun, not_before FROM jobs`;
const SESSION_SELECT = `SELECT task_id AS "key", agent, session_id, branch, worktree, updated_at, resumes, kind, summary,
  transcript_pending, transcript_sha, transcript_error, cleaned_at FROM task_sessions`;

const CANDIDATE_SELECT = `SELECT task_id AS "key", agent, session_id, branch, worktree, updated_at, resumes, kind, summary, transcript_pending,
    transcript_sha, transcript_error, cleaned_at,
    (SELECT j.kind FROM jobs j WHERE j.task_id = s.task_id ORDER BY j.id DESC LIMIT 1) AS job_kind,
    EXISTS (SELECT 1 FROM jobs j WHERE j.task_id = s.task_id AND j.status IN ('queued', 'running')) AS active
  FROM task_sessions s`;

const columnsOf = (db: Database, table: string) =>
  new Set(
    db
      .query<{ name: string }, []>(`PRAGMA table_info(${table})`)
      .all()
      .map((c) => c.name),
  );

function addMissingColumns(db: Database, table: string, columns: readonly (readonly [string, string])[]) {
  const have = columnsOf(db, table);
  for (const [name, type] of columns) if (!have.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
}

const MIGRATIONS: ((db: Database) => void)[] = [
  (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS jobs (
        id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT NOT NULL, task_id TEXT NOT NULL, task_code TEXT NOT NULL, project_id TEXT NOT NULL,
        status TEXT NOT NULL, reason TEXT, created_at TEXT NOT NULL, started_at TEXT, finished_at TEXT,
        session_id TEXT, cost_usd REAL, input_tokens INTEGER, output_tokens INTEGER, turns INTEGER, pr_url TEXT, model TEXT, model_usage TEXT,
        kind TEXT, rerun INTEGER, not_before TEXT);
      CREATE UNIQUE INDEX IF NOT EXISTS ux_jobs_active ON jobs(task_id) WHERE status IN ('queued', 'running');
      CREATE TABLE IF NOT EXISTS task_sessions (
        task_id TEXT PRIMARY KEY, agent TEXT NOT NULL, session_id TEXT, branch TEXT NOT NULL, worktree TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS tg_offsets (bot TEXT PRIMARY KEY, next_offset INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);
    const hadCliRan = columnsOf(db, 'jobs').has('cli_ran');
    addMissingColumns(db, 'jobs', JOB_COLUMNS_ADDED);
    if (!hadCliRan) db.run(`UPDATE jobs SET cli_ran = 2 WHERE ${LEGACY_CLI_RAN}`);
    addMissingColumns(db, 'task_sessions', SESSION_COLUMNS_ADDED);
    db.exec(
      `CREATE INDEX IF NOT EXISTS ix_jobs_usage_pending ON jobs(agent, id) WHERE cli_ran IS NOT NULL AND usage_sent_at IS NULL`,
    );
  },
  (db) => {
    db.run(`UPDATE jobs SET kind = 'task' WHERE kind IS NULL`);
  },
  (db) => {
    addMissingColumns(db, 'task_sessions', [['cleaned_at', 'TEXT']]);
  },
];

function migrate(db: Database) {
  const current = db.query<{ user_version: number }, []>('PRAGMA user_version').get()!.user_version;
  if (current > MIGRATIONS.length)
    throw new Error(
      `runner.db ở phiên bản ${current}, mới hơn bản runner này (${MIGRATIONS.length}) — dùng bản runner mới hơn hoặc data_dir khác`,
    );
  for (let version = current + 1; version <= MIGRATIONS.length; version++) {
    db.transaction(() => {
      MIGRATIONS[version - 1]!(db);
      db.exec(`PRAGMA user_version = ${version}`);
    })();
  }
}

export class Store {
  readonly db: Database;
  closed = false;

  constructor(path: string) {
    this.db = new Database(path, { create: true });
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
    migrate(this.db);
  }

  close() {
    this.closed = true;
    this.db.close();
  }

  dbId(): string {
    const row = this.db.query<{ value: string }, []>(`SELECT value FROM meta WHERE key = 'db_id'`).get();
    if (row) return row.value;
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 8);
    this.db.run(`INSERT OR IGNORE INTO meta (key, value) VALUES ('db_id', ?)`, [id]);
    return this.db.query<{ value: string }, []>(`SELECT value FROM meta WHERE key = 'db_id'`).get()!.value;
  }

  private now() {
    return new Date().toISOString();
  }

  recoverRunning(): number {
    return this.db.run(
      `UPDATE jobs SET status = 'queued', started_at = NULL, rerun = NULL, reason = 'runner khởi động lại' WHERE status = 'running'`,
    ).changes;
  }

  enqueue(agent: string, key: string, label: string, projectId: string, kind: JobKind = 'task'): number | null {
    try {
      const r = this.db.run(
        `INSERT INTO jobs (agent, task_id, task_code, project_id, status, created_at, kind) VALUES (?, ?, ?, ?, 'queued', ?, ?)`,
        [agent, key, label, projectId, this.now(), kind],
      );
      return Number(r.lastInsertRowid);
    } catch (e) {
      if (!String(e).includes('UNIQUE')) throw e;
      this.db.run(`UPDATE jobs SET rerun = 1 WHERE task_id = ? AND status = 'running'`, [key]);
      return null;
    }
  }

  claimNext(maxParallel: number, enabledAgents: string[]): Job | null {
    return this.db.transaction(() => {
      const running = this.db.query<{ n: number }, []>(`SELECT COUNT(*) n FROM jobs WHERE status = 'running'`).get()!.n;
      if (running >= maxParallel || enabledAgents.length === 0) return null;
      const marks = enabledAgents.map(() => '?').join(',');
      const job = this.db
        .query<Job, string[]>(`
        ${JOB_SELECT} WHERE status = 'queued' AND agent IN (${marks}) AND (not_before IS NULL OR not_before <= ?)
          AND agent NOT IN (SELECT agent FROM jobs WHERE status = 'running')
        ORDER BY CASE WHEN kind = 'meeting' THEN 0 ELSE 1 END, id LIMIT 1`)
        .get(...enabledAgents, this.now());
      if (!job) return null;
      this.db.run(`UPDATE jobs SET status = 'running', started_at = ? WHERE id = ?`, [this.now(), job.id]);
      return { ...job, status: 'running' as const };
    })();
  }

  hold(id: number, untilIso: string, reason: string) {
    this.db.run(
      `UPDATE jobs SET status = 'queued', started_at = NULL, rerun = NULL, not_before = ?, reason = ? WHERE id = ?`,
      [untilIso, reason, id],
    );
  }

  retryLater(
    job: Pick<Job, 'agent' | 'key' | 'label' | 'project_id' | 'kind'>,
    untilIso: string,
    reason: string,
  ): number | null {
    const id = this.enqueue(job.agent, job.key, job.label, job.project_id, job.kind);
    if (id) this.hold(id, untilIso, reason);
    return id;
  }

  release(agent: string, reasons: string[]): number {
    const marks = reasons.map(() => '?').join(',');
    return this.db.run(
      `UPDATE jobs SET not_before = NULL WHERE agent = ? AND status = 'queued' AND reason IN (${marks})`,
      [agent, ...reasons],
    ).changes;
  }

  requeue(id: number, reason: string) {
    this.db.run(
      `UPDATE jobs SET status = 'queued', started_at = NULL, rerun = NULL, reason = ? WHERE id = ? AND status = 'running'`,
      [reason, id],
    );
  }

  runningJob(agent: string) {
    return this.db.query<Job, [string]>(`${JOB_SELECT} WHERE status = 'running' AND agent = ?`).get(agent);
  }

  finish(id: number, status: Exclude<JobStatus, 'queued' | 'running'>, f: JobResult = {}) {
    this.db.run(
      `UPDATE jobs SET status = ?, finished_at = ?, reason = ?, session_id = ?, cost_usd = ?, input_tokens = ?, output_tokens = ?, turns = ?, pr_url = ?,
        model = ?, model_usage = ?, cache_read_tokens = ?, cache_write_tokens = ?, executor = ?, cli_ran = ?, usage_sent_at = NULL, usage_error = NULL WHERE id = ?`,
      [
        status,
        this.now(),
        f.reason ?? null,
        f.session_id ?? null,
        f.cost_usd ?? null,
        f.input_tokens ?? null,
        f.output_tokens ?? null,
        f.turns ?? null,
        f.pr_url ?? null,
        f.model ?? null,
        f.model_usage ?? null,
        f.cache_read_tokens ?? null,
        f.cache_write_tokens ?? null,
        f.executor ?? null,
        f.cli_ran ?? null,
        id,
      ],
    );
  }

  pendingUsage(agent: string, o: { afterId?: number; limit?: number; all?: boolean; sinceIso?: string } = {}): Job[] {
    const cond = o.all ? 'cli_ran IS NOT NULL' : 'cli_ran = 1 AND usage_error IS NULL';
    return this.db
      .query<Job, [string, number, string, number]>(`
      ${JOB_SELECT} WHERE agent = ? AND ${cond} AND usage_sent_at IS NULL AND status IN ('done', 'failed') AND id > ? AND finished_at >= ?
      ORDER BY id LIMIT ?`)
      .all(agent, o.afterId ?? 0, o.sinceIso ?? '', o.limit ?? 50);
  }

  pendingUsageAgents(sinceIso = ''): { agent: string; n: number }[] {
    return this.db
      .query<{ agent: string; n: number }, [string]>(`
      SELECT agent, COUNT(*) n FROM jobs WHERE cli_ran IS NOT NULL AND usage_sent_at IS NULL AND status IN ('done', 'failed') AND finished_at >= ?
      GROUP BY agent ORDER BY agent`)
      .all(sinceIso);
  }

  markUsageSent(ids: number[]) {
    if (!ids.length) return;
    this.db.run(`UPDATE jobs SET usage_sent_at = ?, usage_error = NULL WHERE id IN (${ids.map(() => '?').join(',')})`, [
      this.now(),
      ...ids,
    ]);
  }

  markUsageRejected(id: number, error: string) {
    this.db.run(`UPDATE jobs SET usage_error = ? WHERE id = ?`, [error.slice(0, 500), id]);
  }

  finishedSince(key: string, sinceIso: string): boolean {
    return !!this.db
      .query<{ id: number }, [string, string]>(`SELECT id FROM jobs WHERE task_id = ? AND finished_at > ? LIMIT 1`)
      .get(key, sinceIso);
  }

  getJob(id: number) {
    return this.db.query<Job, [number]>(`${JOB_SELECT} WHERE id = ?`).get(id);
  }

  session(key: string) {
    return this.db.query<SessionRow, [string]>(`${SESSION_SELECT} WHERE task_id = ?`).get(key);
  }

  saveSession(key: string, agent: string, sessionId: string | null, branch: string, worktree: string, resumed = false) {
    this.db.run(
      `INSERT INTO task_sessions (task_id, agent, session_id, branch, worktree, updated_at, resumes) VALUES (?, ?, ?, ?, ?, ?, 0)
      ON CONFLICT(task_id) DO UPDATE SET agent = excluded.agent, session_id = COALESCE(excluded.session_id, task_sessions.session_id),
        branch = excluded.branch, worktree = excluded.worktree, updated_at = excluded.updated_at, cleaned_at = NULL,
        resumes = CASE WHEN ? THEN COALESCE(task_sessions.resumes, 0) + 1 ELSE 0 END`,
      [key, agent, sessionId, branch, worktree, this.now(), resumed ? 1 : 0],
    );
  }

  markTranscript(key: string, kind: string, summary: string | null) {
    this.db.run(
      `UPDATE task_sessions SET kind = ?, summary = ?, transcript_pending = 1, transcript_error = NULL WHERE task_id = ? AND session_id IS NOT NULL`,
      [kind, summary, key],
    );
  }

  pendingTranscripts(agent: string, limit = 20) {
    return this.db
      .query<SessionRow, [string, number]>(
        `${SESSION_SELECT} WHERE agent = ? AND transcript_pending = 1 AND session_id IS NOT NULL ORDER BY updated_at LIMIT ?`,
      )
      .all(agent, limit);
  }

  doneTranscript(key: string, r: { sha?: string; error?: string }) {
    this.db.run(
      `UPDATE task_sessions SET transcript_pending = 0, transcript_sha = COALESCE(?, transcript_sha), transcript_error = ? WHERE task_id = ?`,
      [r.sha ?? null, r.error ?? null, key],
    );
  }

  cleanupCandidates(beforeIso: string): CleanupCandidate[] {
    return this.db
      .query<CleanupCandidate, [string]>(
        `${CANDIDATE_SELECT} WHERE cleaned_at IS NULL AND updated_at < ? ORDER BY updated_at`,
      )
      .all(beforeIso);
  }

  cleanupCandidateOf(key: string): CleanupCandidate | null {
    return this.db
      .query<CleanupCandidate, [string]>(`${CANDIDATE_SELECT} WHERE cleaned_at IS NULL AND task_id = ?`)
      .get(key);
  }

  hasActiveJob(key: string): boolean {
    return !!this.db
      .query<{ n: number }, [string]>(
        `SELECT 1 AS n FROM jobs WHERE task_id = ? AND status IN ('queued', 'running') LIMIT 1`,
      )
      .get(key);
  }

  sessionIdsOf(key: string, agent: string): string[] {
    return this.db
      .query<{ session_id: string }, [string, string]>(
        `SELECT DISTINCT session_id FROM jobs WHERE task_id = ? AND agent = ? AND session_id IS NOT NULL`,
      )
      .all(key, agent)
      .map((r) => r.session_id);
  }

  markCleaned(key: string) {
    this.db.run(`UPDATE task_sessions SET session_id = NULL, cleaned_at = ? WHERE task_id = ?`, [this.now(), key]);
  }

  jobsFinishedBefore(beforeIso: string): number[] {
    return this.db
      .query<{ id: number }, [string]>(
        `SELECT id FROM jobs WHERE status NOT IN ('queued', 'running') AND finished_at IS NOT NULL AND finished_at < ?`,
      )
      .all(beforeIso)
      .map((r) => r.id);
  }

  offset(bot: string) {
    return (
      this.db.query<{ next_offset: number }, [string]>(`SELECT next_offset FROM tg_offsets WHERE bot = ?`).get(bot)
        ?.next_offset ?? 0
    );
  }

  setOffset(bot: string, next: number) {
    this.db.run(
      `INSERT INTO tg_offsets (bot, next_offset) VALUES (?, ?) ON CONFLICT(bot) DO UPDATE SET next_offset = excluded.next_offset`,
      [bot, next],
    );
  }

  listJobs(f: JobFilter = {}): { jobs: Job[]; total: number } {
    const where: string[] = [];
    const args: (string | number)[] = [];
    if (f.status) {
      where.push('status = ?');
      args.push(f.status);
    }
    if (f.agent) {
      where.push('agent = ?');
      args.push(f.agent);
    }
    if (f.kind) {
      if (f.kind === 'follow') where.push(`kind IN ('follow', 'review', 'deploy')`);
      else {
        where.push(`COALESCE(kind, 'task') = ?`);
        args.push(f.kind);
      }
    }
    if (f.q) {
      where.push(`task_code LIKE ? ESCAPE '\\'`);
      args.push(`%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    }
    const cond = where.length ? ` WHERE ${where.join(' AND ')}` : '';
    const total = this.db
      .query<{ n: number }, (string | number)[]>(`SELECT COUNT(*) n FROM jobs${cond}`)
      .get(...args)!.n;
    const jobs = this.db
      .query<Job, (string | number)[]>(`${JOB_SELECT}${cond} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .all(...args, f.limit ?? 50, f.offset ?? 0);
    return { jobs, total };
  }

  jobCounts(doneSinceIso: string): { queued: number; running: number; doneSince: number } {
    const n = (sql: string, ...a: string[]) => this.db.query<{ n: number }, string[]>(sql).get(...a)!.n;
    return {
      queued: n(`SELECT COUNT(*) n FROM jobs WHERE status = 'queued'`),
      running: n(`SELECT COUNT(*) n FROM jobs WHERE status = 'running'`),
      doneSince: n(`SELECT COUNT(*) n FROM jobs WHERE status = 'done' AND finished_at >= ?`, doneSinceIso),
    };
  }

  cancelQueued(id: number, reason: string): boolean {
    return (
      this.db.run(
        `UPDATE jobs SET status = 'skipped', finished_at = ?, reason = ? WHERE id = ? AND status = 'queued'`,
        [this.now(), reason, id],
      ).changes > 0
    );
  }

  dailyCosts(sinceIso: string, offsetMin: number) {
    return this.db
      .query<{ day: string; agent: string; cost: number | null; jobs: number }, [string, string]>(`
      SELECT date(finished_at, ?) day, agent, SUM(cost_usd) cost, COUNT(*) jobs
      FROM jobs WHERE finished_at >= ? GROUP BY 1, 2 ORDER BY 1, 2`)
      .all(`${offsetMin >= 0 ? '+' : ''}${offsetMin} minutes`, sinceIso);
  }

  costsByAgent(sinceIso: string) {
    return this.db
      .query<KindCost & { agent: string }, [string]>(`
      SELECT agent, '' kind, COUNT(*) jobs, SUM(cost_usd) cost, COUNT(cost_usd) costed, SUM(input_tokens) input, SUM(output_tokens) output,
        SUM(cache_read_tokens) cache_read, SUM(cache_write_tokens) cache_write,
        SUM(CASE WHEN cache_read_tokens IS NOT NULL OR cache_write_tokens IS NOT NULL THEN input_tokens END) input_with_cache
      FROM jobs WHERE finished_at >= ? GROUP BY agent ORDER BY cost DESC`)
      .all(sinceIso);
  }

  costsByModelTotal(sinceIso: string) {
    return this.db
      .query<KindCost & { model: string | null }, [string]>(`
      SELECT model, '' kind, COUNT(*) jobs, SUM(cost_usd) cost, COUNT(cost_usd) costed, SUM(input_tokens) input, SUM(output_tokens) output,
        SUM(cache_read_tokens) cache_read, SUM(cache_write_tokens) cache_write,
        SUM(CASE WHEN cache_read_tokens IS NOT NULL OR cache_write_tokens IS NOT NULL THEN input_tokens END) input_with_cache
      FROM jobs WHERE finished_at >= ? GROUP BY model ORDER BY cost DESC`)
      .all(sinceIso);
  }

  costs(sinceIso: string) {
    return this.db
      .query<
        { agent: string; jobs: number; cost: number | null; input: number | null; output: number | null },
        [string]
      >(`
      SELECT agent, COUNT(*) jobs, SUM(cost_usd) cost, SUM(input_tokens) input, SUM(output_tokens) output
      FROM jobs WHERE finished_at >= ? GROUP BY agent ORDER BY agent`)
      .all(sinceIso);
  }

  costsByKind(sinceIso: string) {
    return this.db
      .query<KindCost, [string]>(`
      SELECT COALESCE(kind, 'task') kind, COUNT(*) jobs, SUM(cost_usd) cost, COUNT(cost_usd) costed,
        SUM(input_tokens) input, SUM(output_tokens) output, SUM(cache_read_tokens) cache_read, SUM(cache_write_tokens) cache_write,
        SUM(CASE WHEN cache_read_tokens IS NOT NULL OR cache_write_tokens IS NOT NULL THEN input_tokens END) input_with_cache
      FROM jobs WHERE finished_at >= ? GROUP BY 1 ORDER BY 1`)
      .all(sinceIso);
  }

  costsByModel(sinceIso: string) {
    return this.db
      .query<
        {
          agent: string;
          kind: string;
          model: string | null;
          jobs: number;
          cost: number | null;
          input: number | null;
          output: number | null;
        },
        [string]
      >(`
      SELECT agent, COALESCE(kind, 'task') kind, model, COUNT(*) jobs, SUM(cost_usd) cost, SUM(input_tokens) input, SUM(output_tokens) output
      FROM jobs WHERE finished_at >= ? GROUP BY agent, 2, model ORDER BY agent, 2, cost DESC`)
      .all(sinceIso);
  }
}
