import { HubConnectionBuilder, HubConnectionState, LogLevel, type HubConnection } from '@microsoft/signalr';
import { MessagePackHubProtocol } from '@microsoft/signalr-protocol-msgpack';
import { REALTIME } from '@/config/env';

import type { BotActivityDto, BotAlertDto, BotWatchDto, PlayerDto, PositionDto, ScreenDto, WelcomeDto } from '../types/office.types';

export interface OfficeHandlers {
  welcome(w: WelcomeDto): void;
  playerJoined(p: PlayerDto): void;
  playerLeft(id: string): void;
  positions(list: PositionDto[]): void;
  teleport(x: number, z: number): void;
  kicked(reason: string): void;
  lookChanged(id: string, look: string | null): void;
  nameChanged(id: string, name: string): void;
  screenChanged(roomId: string, screen: ScreenDto | null): void;
  botStatus(id: string, status: string | null): void;
  botAlert(id: string, alert: BotAlertDto | null): void;
  botActivity(batch: BotActivityDto): void;
  botWatchEnded(botId: string, reason: string): void;
  state(s: 'online' | 'reconnecting' | 'offline'): void;
}

/* SignalR bọc lỗi hub thành "…HubException: <nội dung>" → tách lấy nội dung server ném. */
export function hubErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const i = raw.indexOf('HubException:');
  return (i >= 0 ? raw.slice(i + 'HubException:'.length).trim() : '') || fallback;
}

// MessagePack của SignalR gửi object dạng map với key PascalCase → chuẩn hoá về camelCase.
const camel = <T,>(o: unknown): T => {
  if (Array.isArray(o)) return o.map(camel) as T;
  if (o && typeof o === 'object' && !(o instanceof Date)) {
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k[0].toLowerCase() + k.slice(1), camel(v)])) as T;
  }
  return o as T;
};

export class OfficeConnection {
  readonly conn: HubConnection;
  private kicked = false;

  constructor(h: OfficeHandlers) {
    this.conn = new HubConnectionBuilder()
      .withUrl(REALTIME.officeHub)
      .withHubProtocol(new MessagePackHubProtocol())
      .withAutomaticReconnect([0, 1000, 3000, 5000, 10000])
      .configureLogging(LogLevel.Warning)
      .build();

    this.conn.on('Welcome', (w) => h.welcome(camel(w)));
    this.conn.on('PlayerJoined', (p) => h.playerJoined(camel(p)));
    this.conn.on('PlayerLeft', (id: string) => h.playerLeft(id));
    this.conn.on('Positions', (l) => h.positions(camel(l)));
    // SignalR cảnh báo khi server gọi sự kiện mà client chưa đăng ký handler → đăng ký rỗng cho `Chat`.
    this.conn.on('Chat', () => undefined);
    this.conn.on('Teleport', (x: number, z: number) => h.teleport(x, z));
    this.conn.on('LookChanged', (id: string, look: string | null) => h.lookChanged(id, look ?? null));
    this.conn.on('NameChanged', (id: string, name: string) => h.nameChanged(id, name));
    this.conn.on('ScreenChanged', (roomId: string, s: unknown) => h.screenChanged(roomId, s ? camel<ScreenDto>(s) : null));
    this.conn.on('BotStatus', (id: string, status: string | null) => h.botStatus(id, status ?? null));
    this.conn.on('BotAlert', (id: string, a: unknown) => h.botAlert(id, a ? camel<BotAlertDto>(a) : null));
    this.conn.on('BotActivity', (b) => h.botActivity(camel<BotActivityDto>(b)));
    this.conn.on('BotWatchEnded', (botId: string, reason: string) => h.botWatchEnded(botId, reason));
    this.conn.on('Kicked', (reason: string) => {
      this.kicked = true;
      h.kicked(reason);
      void this.conn.stop();
    });
    this.conn.onreconnecting(() => {
      if (this.kicked) void this.conn.stop();
      else h.state('reconnecting');
    });
    this.conn.onreconnected(() => h.state('online'));
    this.conn.onclose(() => !this.kicked && h.state('offline'));
  }

  async start() {
    await this.conn.start();
  }

  move(x: number, z: number, r: number, anim: number) {
    if (this.conn.state === HubConnectionState.Connected) void this.conn.send('Move', x, z, r, anim);
  }

  refreshLook() {
    return this.conn.state === HubConnectionState.Connected ? this.conn.invoke('RefreshLook') : Promise.resolve();
  }

  async getScreen(): Promise<ScreenDto | null> {
    if (this.conn.state !== HubConnectionState.Connected) return null;
    const s = await this.conn.invoke('GetScreen');
    return s ? camel<ScreenDto>(s) : null;
  }

  pinScreen(assetId: string) {
    return this.conn.invoke('PinScreen', assetId);
  }

  clearScreen() {
    return this.conn.invoke('ClearScreen');
  }

  async watchBot(botUserId: string): Promise<BotWatchDto> {
    return camel<BotWatchDto>(await this.conn.invoke('WatchBot', botUserId));
  }

  get connected() {
    return this.conn.state === HubConnectionState.Connected;
  }

  unwatchBot(): Promise<void> {
    return this.conn.state === HubConnectionState.Connected ? this.conn.invoke('UnwatchBot') : Promise.resolve();
  }

  stop() {
    return this.conn.stop();
  }
}
