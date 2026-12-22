import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { IPageQuery } from '@/types/api';
import type { AiUsageSort, IAiUsageFilter } from '../types/report.types';
import { reportApi, reportKeys } from '../api/report.api';

export const useOvertimePayPage = (month: string, q: IPageQuery) =>
  useQuery({ queryKey: reportKeys.overtimePayPage(month, q), queryFn: () => reportApi.overtimePayPage(month, q), placeholderData: (prev) => prev });
export const useLeavePayoutPage = (q: IPageQuery) =>
  useQuery({ queryKey: reportKeys.leavePayoutPage(q), queryFn: () => reportApi.leavePayoutPage(q), placeholderData: (prev) => prev });
export const useMyLeavePayout = () => useQuery({ queryKey: reportKeys.myLeavePayout, queryFn: reportApi.myLeavePayout, retry: false });

export const useAiUsage = (f: IAiUsageFilter, userId: string | null = null, enabled = true) =>
  useQuery({ queryKey: reportKeys.aiUsage(f, userId), queryFn: () => reportApi.aiUsage(f, userId), enabled, placeholderData: (prev) => prev });
export const useAiUsageUsersPage = (f: IAiUsageFilter, sort: AiUsageSort, q: IPageQuery) =>
  useQuery({ queryKey: reportKeys.aiUsageUsers(f, sort, q), queryFn: () => reportApi.aiUsageUsers(f, sort, q), placeholderData: (prev) => prev });
export const useAiAlertsPage = (q: IPageQuery) =>
  useQuery({ queryKey: reportKeys.aiAlerts(q), queryFn: () => reportApi.aiAlerts(q), placeholderData: (prev) => prev, refetchInterval: 60_000 });

export const useAiAlertSettings = () => useQuery({ queryKey: reportKeys.aiAlertSettings, queryFn: reportApi.aiAlertSettings });
export function useSaveAiAlertSettings() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: reportApi.saveAiAlertSettings, onSuccess: (d) => qc.setQueryData(reportKeys.aiAlertSettings, d) });
}
export function useResetAiAlertSettings() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: reportApi.resetAiAlertSettings, onSuccess: (d) => qc.setQueryData(reportKeys.aiAlertSettings, d) });
}
