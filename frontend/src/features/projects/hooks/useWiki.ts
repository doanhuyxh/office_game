import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { errorMessage } from '@/utils/errors';
import { wikiApi, wikiKeys } from '../api/wiki.api';
import type { IWikiPrefs, IWikiTree } from '../types/wiki.types';
import { projectKeys } from '../api/project.api';

export const useWikiTree = (projectId: string, enabled = true) =>
  useQuery({ queryKey: wikiKeys.tree(projectId), queryFn: () => wikiApi.tree(projectId), enabled });
export const useWikiPage = (projectId: string, pageId: string | null) =>
  useQuery({ queryKey: wikiKeys.page(projectId, pageId ?? ''), queryFn: () => wikiApi.page(projectId, pageId!), enabled: !!pageId, retry: false });
export const useWikiSearch = (projectId: string, q: string) =>
  useQuery({ queryKey: wikiKeys.search(projectId, q), queryFn: () => wikiApi.search(projectId, q), enabled: q.length > 0 });
export const useWikiVersions = (projectId: string, pageId: string, page: number, pageSize: number, enabled: boolean) =>
  useQuery({ queryKey: wikiKeys.versions(projectId, pageId, page), queryFn: () => wikiApi.versions(projectId, pageId, page, pageSize), enabled });
export const useWikiVersion = (projectId: string, pageId: string, n: number | null) =>
  useQuery({ queryKey: wikiKeys.version(projectId, pageId, n ?? 0), queryFn: () => wikiApi.version(projectId, pageId, n!), enabled: n != null });

export function useWikiMutation<A, R>(projectId: string, fn: (a: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: wikiKeys.all(projectId) });
      void qc.invalidateQueries({ queryKey: projectKeys.detail(projectId) });
    },
  });
}

export function useWikiPrefs(projectId: string) {
  const qc = useQueryClient();
  const key = wikiKeys.tree(projectId);
  const m = useMutation({
    mutationFn: (b: Partial<IWikiPrefs>) => wikiApi.updatePrefs(projectId, b),
    onMutate: async (b) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<IWikiTree>(key);
      if (prev) qc.setQueryData<IWikiTree>(key, { ...prev, prefs: { ...prev.prefs, ...b } });
      return { prev };
    },
    onError: (err, _b, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
      toast.error(errorMessage(err, 'Không lưu được tuỳ chọn mục lục'));
    },
  });
  return { save: m.mutate };
}
