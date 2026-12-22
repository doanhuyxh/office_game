import { useEffect, useRef } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { chatApi, chatKeys } from '../api/chat.api';
import type { LibraryKind } from '../types/chat.types';
import { useMessages } from './useChatData';

export const useConversationLibrary = (conversationId: string, kind: LibraryKind) =>
  useInfiniteQuery({
    queryKey: chatKeys.library(conversationId, kind),
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) => chatApi.library(conversationId, kind, pageParam),
    getNextPageParam: (last) => last.nextBefore,
    staleTime: 0,
  });

export function useLibraryAutoRefresh(conversationId: string) {
  const qc = useQueryClient();
  const { data } = useMessages(conversationId);
  const server = data?.items.filter((m) => !m.local) ?? [];
  const signature = `${server.at(-1)?.seq ?? 0}:${server.filter((m) => m.deleted).length}`;
  const prev = useRef(signature);
  useEffect(() => {
    if (prev.current === signature) return;
    prev.current = signature;
    void qc.invalidateQueries({ queryKey: chatKeys.library(conversationId) });
  }, [qc, conversationId, signature]);
}
