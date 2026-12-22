import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import type { INotification, INotificationList } from '../types/notification.types';

const MAX_SINGLE = 3;

export function useNewNotificationToasts(data: INotificationList | undefined, enabled: boolean, onOpen: (n: INotification) => void, onOpenAll: () => void) {
  const seen = useRef<Set<string> | null>(null);
  const handlers = useRef({ onOpen, onOpenAll });
  handlers.current = { onOpen, onOpenAll };

  useEffect(() => {
    if (!enabled || !data) return;
    if (seen.current === null) {
      seen.current = new Set(data.items.map((n) => n.id));
      return;
    }
    const known = seen.current;
    const fresh = data.items.filter((n) => !n.read && !known.has(n.id));
    data.items.forEach((n) => known.add(n.id));
    if (fresh.length > MAX_SINGLE) {
      toast.info(`Bạn có ${fresh.length} thông báo mới`, { action: { label: 'Xem', onClick: () => handlers.current.onOpenAll() } });
      return;
    }
    [...fresh].reverse().forEach((n) =>
      toast.info(n.title, {
        description: n.body,
        action: { label: 'Xem', onClick: () => handlers.current.onOpen(n) },
      }),
    );
  }, [data, enabled]);
}
