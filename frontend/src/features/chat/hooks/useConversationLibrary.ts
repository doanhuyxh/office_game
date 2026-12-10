import { useEffect, useRef } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { chatApi, chatKeys } from '../api/chat.api';
import type { LibraryKind } from '../types/chat.types';
import { useMessages } from './useChatData';

/** Kho Ảnh / Tệp / Link của hội thoại (TEST-285): cuộn vô hạn theo con trỏ `nextBefore` (Seq tin, mới nhất trước). Mở lại ngăn / tab → tải lại (tin mới khi ngăn đóng). */
export const useConversationLibrary = (conversationId: string, kind: LibraryKind) =>
  useInfiniteQuery({
    queryKey: chatKeys.library(conversationId, kind),
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) => chatApi.library(conversationId, kind, pageParam),
    getNextPageParam: (last) => last.nextBefore,
    staleTime: 0,
  });

/**
 * Ngăn cài đặt đang mở: tin mới tới / tin bị thu hồi (cache tin của `MessagePane`, hub cập nhật) → tải lại kho.
 * Dấu hiệu = Seq tin server mới nhất + số tin đã thu hồi; lần đầu không tải lại.
 */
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
