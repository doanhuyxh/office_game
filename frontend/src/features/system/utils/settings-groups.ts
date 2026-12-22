import type { ISettingsGroup, SettingsGroupKey } from '../types/system.types';

const DEFAULT_ONLY_GROUPS: SettingsGroupKey[] = ['two_factor', 'session', 'password', 'company'];

export const isDefaultsGroup = (g: ISettingsGroup) => g.source === 'default' || DEFAULT_ONLY_GROUPS.includes(g.group);
