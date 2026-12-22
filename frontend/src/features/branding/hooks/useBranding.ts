import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { brandingApi, brandingKeys } from '../api/branding.api';
import type { IBranding } from '../types/branding.types';

export const DEFAULT_BRANDING: IBranding = { name: 'OfficeHub', logoUrl: null };

export function useBranding(): IBranding {
  const { data } = useQuery({ queryKey: brandingKeys.info, queryFn: brandingApi.get, staleTime: 10 * 60_000, retry: 1 });
  return data ?? DEFAULT_BRANDING;
}

export function useBrandingTitle() {
  const { name } = useBranding();
  useEffect(() => { document.title = name; }, [name]);
}
