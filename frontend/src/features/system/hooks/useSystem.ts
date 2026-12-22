import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { brandingKeys } from '@/features/branding';
import { systemApi, systemKeys } from '../api/system.api';
import type { ISaveSettingsRequest, ISettingsGroup, ISettingsTestRequest, SettingsGroupKey } from '../types/system.types';

export const useSystemInfo = () => useQuery({ queryKey: systemKeys.info, queryFn: systemApi.info, staleTime: 30_000 });
export const useOpsReport = (enabled: boolean) =>
  useQuery({ queryKey: systemKeys.ops, queryFn: systemApi.ops, enabled, staleTime: 15_000, refetchInterval: enabled ? 60_000 : false });

export function useStorageReport() {
  const qc = useQueryClient();
  const [enabled, setEnabled] = useState(false);
  const q = useQuery({ queryKey: systemKeys.storage, queryFn: () => systemApi.storage(), enabled, staleTime: 5 * 60_000 });
  const [rescanning, setRescanning] = useState(false);
  const rescan = async () => {
    setRescanning(true);
    try { qc.setQueryData(systemKeys.storage, await systemApi.storage(true)); } finally { setRescanning(false); }
  };
  const load = useCallback(() => setEnabled(true), []);
  return { ...q, load, started: enabled, rescan, rescanning };
}

export const useNotificationChannels = (enabled: boolean) =>
  useQuery({ queryKey: systemKeys.channels, queryFn: systemApi.channels, enabled, refetchInterval: enabled ? 60_000 : false });
export const useNotificationEvents = (enabled: boolean) =>
  useQuery({ queryKey: systemKeys.events, queryFn: systemApi.notificationEvents, enabled, staleTime: 10 * 60_000 });

export const useSystemSettings = () => useQuery({ queryKey: systemKeys.settings, queryFn: systemApi.settings });

export function useSettingsMutations(group: SettingsGroupKey) {
  const qc = useQueryClient();
  const apply = (g: ISettingsGroup) => {
    qc.setQueryData<ISettingsGroup[]>(systemKeys.settings, (old) => old?.map((x) => (x.group === g.group ? g : x)));
    void qc.invalidateQueries({ queryKey: systemKeys.info });
    void qc.invalidateQueries({ queryKey: systemKeys.channels });
    if (g.group === 'company') void qc.invalidateQueries({ queryKey: brandingKeys.info });
  };
  const save = useMutation({ mutationFn: (body: ISaveSettingsRequest) => systemApi.saveSettings(group, body), onSuccess: apply });
  const reset = useMutation({ mutationFn: () => systemApi.resetSettings(group), onSuccess: apply });
  const test = useMutation({ mutationFn: (body: ISettingsTestRequest = {}) => systemApi.testSettings(group, body) });
  return { save, reset, test };
}

export function useCompanyLogo() {
  const qc = useQueryClient();
  const apply = (g: ISettingsGroup) => {
    qc.setQueryData<ISettingsGroup[]>(systemKeys.settings, (old) => old?.map((x) => (x.group === g.group ? g : x)));
    void qc.invalidateQueries({ queryKey: brandingKeys.info });
  };
  const upload = useMutation({ mutationFn: (file: File) => systemApi.uploadCompanyLogo(file), onSuccess: apply });
  const remove = useMutation({ mutationFn: () => systemApi.deleteCompanyLogo(), onSuccess: apply });
  return { upload, remove };
}
