import { queryOptions, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { errorMessage } from '@/utils/errors';
import { projectApi, projectKeys } from '../api/project.api';
import type { IBulkTasksRequest, ITask, ITaskColumn, ProjectStatus } from '../types/project.types';

export const useProjectList = (mine: boolean) => useQuery({ queryKey: projectKeys.list(mine), queryFn: () => projectApi.list(mine) });
export const PROJECT_STALE_MS = 30_000;
export const projectDetailQuery = (id: string) => queryOptions({ queryKey: projectKeys.detail(id), queryFn: () => projectApi.get(id), staleTime: PROJECT_STALE_MS });
export const projectTasksQuery = (id: string) => queryOptions({ queryKey: projectKeys.tasks(id), queryFn: () => projectApi.tasks(id), staleTime: PROJECT_STALE_MS });
export const useProject = (id: string) => useQuery(projectDetailQuery(id));
export const useTasks = (id: string, enabled = true) => useQuery({ ...projectTasksQuery(id), enabled });
export const prefetchProject = (qc: QueryClient, id: string, tasks = true) => {
  void qc.prefetchQuery(projectDetailQuery(id));
  if (tasks) void qc.prefetchQuery(projectTasksQuery(id));
};
export const useMyTasks = () => useQuery({ queryKey: projectKeys.myTasks, queryFn: projectApi.myTasks });
export const useEmployeeProjects = (employeeId: string) =>
  useQuery({ queryKey: projectKeys.employee(employeeId), queryFn: () => projectApi.employeeProjects(employeeId), enabled: !!employeeId, retry: false });
export const taskDetailQuery = (taskId: string) => queryOptions({ queryKey: projectKeys.task(taskId), queryFn: () => projectApi.task(taskId) });
export const useTaskDetail = (taskId: string | null) => useQuery({ ...taskDetailQuery(taskId ?? ''), enabled: !!taskId });
export const prefetchTask = (qc: QueryClient, taskId: string) => void qc.prefetchQuery({ ...taskDetailQuery(taskId), staleTime: PROJECT_STALE_MS });
export const useTaskComments = (taskId: string | null) =>
  useQuery({ queryKey: projectKeys.comments(taskId ?? ''), queryFn: () => projectApi.comments(taskId!), enabled: !!taskId });
export const useUploadLinks = (taskId: string, enabled: boolean) =>
  useQuery({ queryKey: projectKeys.uploadLinks(taskId), queryFn: () => projectApi.uploadLinks(taskId), enabled });
export const useEffort = (id: string, enabled: boolean) => useQuery({ queryKey: projectKeys.effort(id), queryFn: () => projectApi.effort(id), enabled });
export const useSalesContractSearch = (search: string, enabled: boolean) =>
  useQuery({ queryKey: projectKeys.contracts(search), queryFn: () => projectApi.salesContracts(search), enabled });
export const useInstallments = (projectId: string | null | undefined) =>
  useQuery({ queryKey: projectKeys.installments(projectId ?? ''), queryFn: () => projectApi.installments(projectId!), enabled: !!projectId });
export const useFinancials = (id: string, enabled: boolean) => useQuery({ queryKey: projectKeys.financials(id), queryFn: () => projectApi.financials(id), enabled });
export const useChangeRequests = (id: string) => useQuery({ queryKey: projectKeys.changeRequests(id), queryFn: () => projectApi.changeRequests(id) });
export const useAgentSettings = () => useQuery({ queryKey: projectKeys.agentSettings, queryFn: projectApi.agentSettings });
export const useProjectAppendix = (id: string, enabled: boolean) => useQuery({ queryKey: projectKeys.appendix(id), queryFn: () => projectApi.appendix(id), enabled });
export const useAllFinancials = (status: ProjectStatus | undefined, enabled: boolean) =>
  useQuery({ queryKey: projectKeys.allFinancials(status), queryFn: () => projectApi.allFinancials(status), enabled });

export const moveTaskKey = (projectId: string) => ['projects', 'move-task', projectId] as const;
export interface IMoveTaskArgs { task: ITask; column: ITaskColumn; note?: string }

export function useMoveTask(projectId: string) {
  const qc = useQueryClient();
  const tasksKey = projectKeys.tasks(projectId);
  const patch = (id: string, fn: (t: ITask, all: ITask[]) => ITask) =>
    qc.setQueryData<ITask[]>(tasksKey, (all) => all && [...all.map((t) => (t.id === id ? fn(t, all) : t))].sort((a, b) => a.rank - b.rank));
  return useMutation({
    mutationKey: moveTaskKey(projectId),
    mutationFn: (a: IMoveTaskArgs) => projectApi.moveTask(a.task.id, a.column.id, a.note),
    onMutate: async ({ task, column }) => {
      await qc.cancelQueries({ queryKey: tasksKey });
      patch(task.id, (t, all) => ({
        ...t, columnId: column.id, columnName: column.name, columnColor: column.color, done: column.isDone,
        rank: Math.max(0, ...all.filter((x) => x.columnId === column.id && x.id !== t.id).map((x) => x.rank)) + 1,
      }));
    },
    onError: (err, { task, column }) => {
      patch(task.id, (t) => ({ ...t, columnId: task.columnId, columnName: task.columnName, columnColor: task.columnColor, done: task.done, rank: task.rank }));
      toast.error(`Không chuyển được ${task.code} sang "${column.name}": ${errorMessage(err)}`);
    },
    onSettled: (_d, _e, { task }) => {
      if (qc.isMutating({ mutationKey: moveTaskKey(projectId) }) > 1) return;
      for (const queryKey of [tasksKey, projectKeys.detail(projectId), projectKeys.myTasks, projectKeys.task(task.id), projectKeys.lists]) void qc.invalidateQueries({ queryKey });
    },
  });
}

export function useProjectMutation<A, R>(fn: (a: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => { for (const k of ['projects', 'documents', 'sales']) void qc.invalidateQueries({ queryKey: [k] }); },
  });
}

export const useBulkTasks = (projectId: string) => useProjectMutation((b: IBulkTasksRequest) => projectApi.bulkTasks(projectId, b));
