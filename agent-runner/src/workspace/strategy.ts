import type { AgentConfig, ProjectWorkspace, RunnerConfig, WorkspaceMode } from '../config';
import type { Job } from '../store';
import type { Git } from './git';

export interface WorkspaceContext {
  config: RunnerConfig;
  agent: AgentConfig;
  place: ProjectWorkspace;
  git: Git;
}

export interface Published {
  prUrl?: string;
  prUrls?: string[];
  note: string;
  failure?: string;
}

export interface PreparedWorkspace {
  path: string;
  branch: string;
  repos?: string[];
  hasHistory: boolean;
  publish(title: string): Promise<Published>;
}

export interface WorkspaceStrategy {
  mode: WorkspaceMode;
  noBuiltinTools: boolean;
  prepare(c: WorkspaceContext, job: Job): Promise<PreparedWorkspace>;
}
