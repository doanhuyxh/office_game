import { formatNumber } from '@/utils/number';
import type { AgentTranscriptKind } from '../types/agentTranscript.types';

export const TRANSCRIPT_KIND_LABEL: Record<AgentTranscriptKind, string> = { task: 'Việc', chat: 'Chat', meeting: 'Họp' };

export function formatBytes(n: number): string {
  if (n < 1024) return `${formatNumber(n, 0)} B`;
  if (n < 1024 * 1024) return `${formatNumber(n / 1024, 1)} KB`;
  return `${formatNumber(n / 1024 / 1024, 1)} MB`;
}

export const summaryPreview = (s: string) =>
  s.replace(/^\s{0,3}(#{1,6}\s+|[-*+]\s+|>\s?)/gm, '').replace(/(\*\*|__|`)/g, '').replace(/\s+/g, ' ').trim();

export const TRANSCRIPT_VIEW_MAX_BYTES = 3 * 1024 * 1024;
