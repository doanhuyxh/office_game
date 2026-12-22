import { ApiError } from '@/services/api-client';
import type { IDuplicateCustomer } from '../types/sales.types';

export interface IDuplicateInfo { message: string; duplicates: IDuplicateCustomer[]; hidden: boolean }

export function duplicateInfo(err: unknown): IDuplicateInfo | null {
  if (!(err instanceof ApiError) || err.status !== 409 || err.problem.title !== 'duplicate_customer') return null;
  const dups = Array.isArray(err.problem.duplicates) ? (err.problem.duplicates as IDuplicateCustomer[]) : [];
  return { message: err.message, duplicates: dups, hidden: err.problem.hidden === true };
}
