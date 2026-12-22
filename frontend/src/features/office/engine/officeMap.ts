import raw from '@shared/office-map.json';
import type { OfficeMapV2, Side } from './mapTypes';

export const OFFICE_MAP = raw as unknown as OfficeMapV2;

export const FACING_ANGLE: Record<Side, number> = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 };
