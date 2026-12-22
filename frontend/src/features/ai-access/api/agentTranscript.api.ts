import { http, httpDownload, httpStream, pageQs } from '@/services/api-client';
import type { IPaged, IPageQuery } from '@/types/api';
import type { IAgentTranscript, IAgentTranscriptFilter } from '../types/agentTranscript.types';

export const agentTranscriptKeys = {
  all: ['agent-transcripts'] as const,
  list: (f: IAgentTranscriptFilter, q: IPageQuery) => ['agent-transcripts', 'list', f, q] as const,
};

function filterQs(f: IAgentTranscriptFilter) {
  const p = new URLSearchParams();
  if (f.userId) p.set('userId', f.userId);
  if (f.kind) p.set('kind', f.kind);
  return p.toString();
}

export const agentTranscriptApi = {
  list: (f: IAgentTranscriptFilter, q: IPageQuery) => {
    const qs = filterQs(f);
    return http<IPaged<IAgentTranscript>>(`/api/agent-transcripts?${qs ? `${qs}&` : ''}${pageQs(q)}`);
  },
  download: (t: Pick<IAgentTranscript, 'id' | 'kind' | 'key'>) =>
    httpDownload(`/api/agent-transcripts/${t.id}/download`, `transcript-${t.kind}-${t.key.replace(/[^A-Za-z0-9_-]/g, '_')}.jsonl.gz`),
  open: (id: string, signal?: AbortSignal) => httpStream(`/api/agent-transcripts/${id}/download`, signal),
};
