import type { IMe } from '../types/auth.types';

export const hasRole = (me: IMe | null | undefined, ...roles: string[]) => !!me && roles.some((r) => me.roles.includes(r));
