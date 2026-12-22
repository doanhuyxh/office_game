export type FindingLevel = 'ok' | 'warn' | 'fail';

export interface Finding {
  level: FindingLevel;
  agent?: string;
  scope?: string;
  text: string;
}

const MARK: Record<FindingLevel, string> = { ok: '✔', warn: '⚠', fail: '✘' };

export function formatFinding(f: Finding): string {
  const who = f.agent ? `${f.agent}${f.scope ? ` (${f.scope})` : ''}: ` : '';
  return `${MARK[f.level]} ${who}${f.text}`;
}

export const hasFailure = (findings: Finding[]) => findings.some((f) => f.level === 'fail');

export const findingLogLevel = (f: Finding) => (f.level === 'fail' ? 'error' : f.level === 'warn' ? 'warn' : 'info');

export interface DoctorProgress {
  step(text: string, agent?: string): void;
  finding(f: Finding): void;
}

export class Report {
  readonly findings: Finding[] = [];

  constructor(
    private readonly agent: string,
    private readonly progress?: DoctorProgress,
  ) {}

  step(text: string) {
    this.progress?.step(text, this.agent);
  }

  ok(text: string, scope?: string) {
    this.add({ level: 'ok', agent: this.agent, scope, text });
  }

  warn(text: string, scope?: string) {
    this.add({ level: 'warn', agent: this.agent, scope, text });
  }

  fail(text: string) {
    this.add({ level: 'fail', agent: this.agent, text });
  }

  private add(f: Finding) {
    this.findings.push(f);
    this.progress?.finding(f);
  }
}

export class CheckFailed extends Error {}
