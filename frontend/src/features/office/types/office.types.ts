export interface PlayerDto {
  id: string; name: string; x: number; z: number; r: number; anim: number; look?: string | null; bot?: boolean; status?: string | null;
  alert?: BotAlertDto | null;
}
export interface BotAlertItemDto { kind: 'error' | 'approval' | 'reply'; code?: string | null; title: string; link?: string | null }
export interface BotAlertDto { kind: 'error' | 'waiting'; text: string; items: BotAlertItemDto[] }
export interface PositionDto { id: string; x: number; z: number; r: number; anim: number }
export interface WelcomeDto { selfId: string; mapName: string; players: PlayerDto[] }
export interface ScreenDto {
  roomId: string; roomName: string; assetId: string; title: string; fileName: string; contentType: string;
  kind: 'Document' | 'Image' | 'Video' | 'Audio' | 'Archive' | 'Other' | 'Markdown'; url: string; inline: boolean; byName: string; at: string;
  live?: boolean;
  markdown?: string | null;
}
export type BotActivityKind = 'session_start' | 'session_end' | 'command' | 'file_edit' | 'file_write' | 'file_read' | 'search' | 'thinking' | 'say' | 'tool';
export interface BotWatchEventDto {
  id: string; kind: BotActivityKind; title?: string | null; text?: string | null; path?: string | null; diff?: string | null; output?: string | null;
  ok?: boolean | null; task?: string | null; model?: string | null; turns?: number | null; costUsd?: number | null; seq: number; at: string;
}
export interface BotWatchDto { botId: string; name: string; busy?: boolean | null; task?: string | null; events: BotWatchEventDto[] }
export interface BotActivityDto { botId: string; events: BotWatchEventDto[]; busy?: boolean | null; task?: string | null; cleared?: boolean }
export type BotWatchEndReason = 'range' | 'offline' | 'left';
