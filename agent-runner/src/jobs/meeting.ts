import { mkdirSync } from 'node:fs';
import { codeModeFor, lightExecutor } from '../config';
import type { AgentState } from '../core/agent';
import { workDir } from '../core/paths';
import { errText, log } from '../log';
import { MEETING_RESUME_MAX, MEETING_TURN_MAX_MIN } from '../policy';
import { meetingPrompt } from '../prompt/meeting';
import { currentKind, type Job } from '../store';
import { checkMeeting } from '../validator';
import { agentScopedKey, type JobHandler, type JobServices, scopedId, skipJob, type WakeOf } from './handler';

export function meetingJobs(services: JobServices): JobHandler<WakeOf<'meeting'>> {
  const { config, store, sessions } = services;

  async function afterTurn(s: AgentState, job: Job) {
    const sessionId = scopedId(job);
    if (!checkMeeting(await s.hub.myMeeting(), sessionId).ok) return;
    const done = store.getJob(job.id);
    if (done?.rerun && done.status !== 'running') {
      await services.accept(s, {
        kind: 'meeting',
        employee_code: job.agent,
        session_id: sessionId,
        conversation_id: '',
      });
      return;
    }
    await s.hub.passTurn();
    log('warn', 'agent không dùng lượt họp — runner bỏ lượt thay', {
      job: job.id,
      agent: job.agent,
      task: job.label,
    });
  }

  return {
    kind: 'meeting',
    runsDuringMeeting: true,
    text: {
      skipped: 'bỏ qua lượt họp',
      checkFailed: 'không kiểm tra được cuộc họp — bỏ qua',
      queued: 'xếp hàng lượt họp',
      merged: 'cuộc họp đã có job đang chờ / chạy — gộp',
    },
    key: (wake, agent) => agentScopedKey(agent, wake.session_id),
    label: (wake) => `meeting:${wake.session_id.slice(0, 8)}`,
    projectId: () => '',

    async admit(s, wake) {
      const checked = checkMeeting(await s.hub.myMeeting(), wake.session_id);
      if (!checked.ok) return checked;
      const busy = store.runningJob(s.cfg.employeeCode);
      if (!busy || !['task', 'follow'].includes(currentKind(busy.kind))) return { ok: true };
      await s.hub.passTurn();
      return { ok: false, reason: `đang chạy ${busy.label}`, warning: 'agent đang làm việc — bỏ lượt họp' };
    },

    async run(s, job, signal) {
      const sessionId = scopedId(job);
      const checked = checkMeeting(await s.hub.myMeeting(), sessionId);
      if (!checked.ok) return skipJob(store, job, checked.reason);
      const cwd = workDir(config.dataDir, job.agent, `meeting-${sessionId}`);
      mkdirSync(cwd, { recursive: true });
      const resume = await sessions.resumeFor(s, job, cwd, MEETING_RESUME_MAX);
      const exec = {
        ...lightExecutor(s.cfg.executor),
        timeoutMin: Math.min(s.cfg.executor.timeoutMin, MEETING_TURN_MAX_MIN),
      };
      try {
        const out = await sessions.run(s, job, signal, {
          cwd,
          prompt: meetingPrompt(job.agent, sessionId, !!resume, codeModeFor(config, 'meeting')),
          resume,
          exec,
          noBuiltinTools: true,
          presence: false,
          label: 'Phát biểu trong cuộc họp',
        });
        sessions.record(s, job, out, { cwd, resumed: !!resume });
        sessions.finish(s, job, out, { retry: false });
      } finally {
        await afterTurn(s, job).catch((e) =>
          log('warn', 'không kiểm tra được lượt họp sau phiên', { job: job.id, agent: job.agent, error: errText(e) }),
        );
      }
    },
  };
}
