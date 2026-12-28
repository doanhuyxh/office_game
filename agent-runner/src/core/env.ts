import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { readEnvFile } from '../config';
import { BASE_ENV, type Git } from '../workspace';

const WINDOWS_ENV = [
  'SystemRoot',
  'SystemDrive',
  'windir',
  'ComSpec',
  'PATHEXT',
  'TEMP',
  'TMP',
  'USERPROFILE',
  'HOMEDRIVE',
  'HOMEPATH',
  'APPDATA',
  'LOCALAPPDATA',
  'ProgramData',
  'ProgramFiles',
  'ProgramFiles(x86)',
  'ProgramW6432',
  'CommonProgramFiles',
  'USERNAME',
  'USERDOMAIN',
  'COMPUTERNAME',
  'OS',
  'PROCESSOR_ARCHITECTURE',
  'NUMBER_OF_PROCESSORS',
];

const INHERITED_ENV = ['PATH', 'LANG', 'LC_ALL', 'TERM', 'TMPDIR', 'USER', 'SHELL', 'DOTNET_ROOT'];

export type EnvAgent = { executor: { home?: string }; envFile?: string };

export const agentHome = (a: EnvAgent) => a.executor.home ?? process.env.HOME ?? homedir();

export function agentEnv(a: EnvAgent, git: Git, baseBranch?: string): Record<string, string> {
  const env: Record<string, string> = {};
  const copy = (target: string, source = target) => {
    const value = process.env[source];
    if (value) env[target] = value;
  };
  for (const k of INHERITED_ENV) copy(k);
  if (process.platform === 'win32') {
    // Windows: không có HOME (dùng USERPROFILE); thiếu SystemRoot / APPDATA… thì git, gh, claude.exe lỗi mạng / không thấy cấu hình.
    const actualName = (k: string) => Object.keys(process.env).find((x) => x.toLowerCase() === k.toLowerCase());
    for (const k of WINDOWS_ENV) {
      const name = actualName(k);
      if (name) copy(k, name);
    }
    env.HOME = agentHome(a);
    env.USERPROFILE = a.executor.home ?? env.USERPROFILE ?? homedir();
  } else {
    env.HOME = agentHome(a);
  }
  copy('SSH_AUTH_SOCK');
  if (a.envFile && existsSync(a.envFile)) Object.assign(env, readEnvFile(a.envFile));
  env.PATH = git.pathWithGit(env.PATH);
  if (baseBranch) env[BASE_ENV] = baseBranch;
  env.GIT_TERMINAL_PROMPT = '0';
  return env;
}
