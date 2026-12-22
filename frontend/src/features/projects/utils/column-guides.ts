import type { ITaskColumn } from '../types/project.types';

export const columnGuideId = (columnId: string) => `guide-col-${columnId}`;

export const guidedColumns = (columns: ITaskColumn[]) => columns.filter((c) => c.hasGuide && c.guide);
