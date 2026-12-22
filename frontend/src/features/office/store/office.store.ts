import { create } from 'zustand';
import type { IMe } from '@/features/auth';
import type { BotAlertDto } from '../types/office.types';

export type ConnState = 'connecting' | 'online' | 'reconnecting' | 'offline' | 'kicked';
const CHAT_OPEN_KEY = 'officehub.office.chat-open';
const initialChatOpen = () => {
  try {
    const v = localStorage.getItem(CHAT_OPEN_KEY);
    if (v === '1' || v === '0') return v === '1';
  } catch { }
  return !(typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches);
};

interface OfficeState {
  me: IMe | null;
  conn: ConnState;
  online: number;
  bots: number;
  zone: string | null;
  chatOpen: boolean;
  chatRequest: { conversationId: string; seq: number } | null;
  alerts: Record<string, BotAttention>;
  kickReason: string | null;
  setMe: (me: IMe) => void;
  setConn: (c: ConnState) => void;
  kick: (reason: string) => void;
  setOnline: (n: number, bots: number) => void;
  setZone: (z: string | null) => void;
  setChatOpen: (open: boolean) => void;
  openChat: (conversationId?: string) => void;
  setAlert: (id: string, name: string, alert: BotAlertDto | null) => void;
  renameAlert: (id: string, name: string) => void;
  clearAlerts: () => void;
}
export interface BotAttention { name: string; alert: BotAlertDto }

export const useOffice = create<OfficeState>((set) => ({
  me: null,
  conn: 'connecting',
  online: 0,
  bots: 0,
  zone: null,
  chatOpen: initialChatOpen(),
  chatRequest: null,
  alerts: {},
  kickReason: null,
  setMe: (me) => set({ me }),
  setConn: (conn) => set({ conn }),
  kick: (kickReason) => set({ conn: 'kicked', kickReason }),
  setOnline: (online, bots) => set({ online, bots }),
  setZone: (zone) => set({ zone }),
  setChatOpen: (chatOpen) => {
    try { localStorage.setItem(CHAT_OPEN_KEY, chatOpen ? '1' : '0'); } catch { }
    set({ chatOpen });
  },
  openChat: (conversationId) => {
    try { localStorage.setItem(CHAT_OPEN_KEY, '1'); } catch { }
    set((s) => ({ chatOpen: true, chatRequest: conversationId ? { conversationId, seq: (s.chatRequest?.seq ?? 0) + 1 } : s.chatRequest }));
  },
  setAlert: (id, name, alert) => set((s) => {
    if (!alert && !(id in s.alerts)) return s;
    const alerts = { ...s.alerts };
    if (alert) alerts[id] = { name, alert };
    else delete alerts[id];
    return { alerts };
  }),
  renameAlert: (id, name) => set((s) => (s.alerts[id] ? { alerts: { ...s.alerts, [id]: { ...s.alerts[id], name } } } : s)),
  clearAlerts: () => set({ alerts: {} }),
}));
