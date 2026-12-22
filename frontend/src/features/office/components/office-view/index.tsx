import { useEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { toast } from 'sonner';
import { CircleHelp } from 'lucide-react';
import { useCheck, useToday } from '@/features/attendance';
import { useMe } from '@/features/auth';
import { NotificationBell, usePushForeground } from '@/features/notifications';
import { useActiveAgentSessions, useRoomsNow } from '@/features/meetings';
import { errorMessage } from '@/utils/errors';
import { formatTime } from '@/utils/date';
import { useOffice } from '../../store/office.store';
import { PATHS } from '@/config/paths';
import { OfficeScene, TYPING_SCOPES } from '../../engine/OfficeScene';
import { OfficeConnection } from '../../api/officeHub';
import type { SitSpot } from '../../engine/sitSpots';
import { Minimap } from '../minimap';
import { FpsMeter } from '../fps-meter';
import { VOICE_INITIAL, VoiceClient, type VoiceView } from '../../api/voiceClient';
import { ScreenView, VoicePanel } from '../voice-panel';
import { Joystick } from '../joystick';
import { OfficeChat } from '../office-chat';
import { OfficeChatButton } from '../office-chat-button';
import { canHear, type VoiceChannelInfo } from '../../engine/voiceChannel';
import { useBotWatch } from '../../hooks/use-bot-watch';
import { BotActivityPanel } from '../bot-activity-panel';
import { BotAttentionStatus } from '../bot-attention';
import { AvatarMenu, type AvatarMenuTarget } from '../avatar-menu';
import { DEFAULT_LOOK, parseLook, validLook } from '../../engine/avatarLook';
import { AvatarEditorDialog } from '../avatar-editor-dialog';
import { filesFromDrop, UploadPanel, useSpaces, useUploadQueue, type ISpaceRef } from '@/features/documents';
import { OFFICE_MAP } from '../../engine/officeMap';
import type { MapObject } from '../../engine/mapTypes';
import type { PlayerDto, ScreenDto } from '../../types/office.types';
import { OfficeDocsDialog, ScreenDocPanel, useCabinetDepartment, type DocsMode } from '../office-docs';

const OBJECT_BY_ID = new Map(OFFICE_MAP.objects.map((o) => [o.id, o]));
const typingTarget = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(t?.tagName ?? '') || !!t?.isContentEditable || !!t?.closest?.(TYPING_SCOPES);
};

const IS_TOUCH = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const PROMPT_KEY = 'officehub.avatar.prompt-dismissed';
const promptDismissed = () => { try { return localStorage.getItem(PROMPT_KEY) === '1'; } catch { return true; } };
import './office.css';

export function OfficeView() {
  const { data: account } = useMe();
  usePushForeground({ quiet: true });
  const hostRef = useRef<HTMLDivElement>(null);
  const connRef = useRef<OfficeConnection | null>(null);
  const { me, conn, online, bots, zone, kickReason } = useOffice();
  const [nearAction, setNearAction] = useState<string | null>(null);
  const [seatInfo, setSeatInfo] = useState<{ seat: SitSpot; sitting: boolean } | null>(null);
  const [scene, setScene] = useState<OfficeScene | null>(null);
  const roomsNow = useRoomsNow();
  const agentSessions = useActiveAgentSessions();
  const [editorOpen, setEditorOpen] = useState(false);
  const [avatarPrompt, setAvatarPrompt] = useState(() => !promptDismissed());
  const hasLook = validLook(account?.avatar) !== null;
  const dismissPrompt = () => { setAvatarPrompt(false); try { localStorage.setItem(PROMPT_KEY, '1'); } catch { } };

  useEffect(() => {
    if (!scene) return;
    const agent = new Map((agentSessions.data ?? []).map((s) => [s.roomId, s]));
    for (const r of roomsNow.data ?? []) {
      const a = agent.get(r.roomId);
      const text = a ? 'Đang họp với AI'
        : r.current ? `Đang họp · đến ${formatTime(r.current.endAt)}`
        : r.next ? `Trống · ${formatTime(r.next.startAt)} kế tiếp` : null;
      scene.setRoomStatus(r.roomId, text, !!a || !!r.current);
    }
  }, [scene, roomsNow.data, agentSessions.data]);
  const [help, setHelp] = useState(false);
  const helpRef = useRef<HTMLDivElement>(null);
  const [roomCh, setRoomCh] = useState<VoiceChannelInfo | null>(null);
  const [voice, setVoice] = useState<VoiceClient | null>(null);
  const [voiceView, setVoiceView] = useState<VoiceView>(VOICE_INITIAL);
  const [meOpen, setMeOpen] = useState(false);
  const meRef = useRef<HTMLDivElement>(null);
  const { data: today, noProfile } = useToday();
  const check = useCheck();
  const spaces = useSpaces();
  const uploads = useUploadQueue();
  const cabinetDept = useCabinetDepartment();
  const [docs, setDocs] = useState<DocsMode | null>(null);
  const [screen, setScreen] = useState<ScreenDto | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const roomRef = useRef<string | null>(null);
  roomRef.current = roomCh?.id ?? null;
  const botWatch = useBotWatch(connRef, conn, (t) => toast.info(t));
  const [avatarMenu, setAvatarMenu] = useState<AvatarMenuTarget | null>(null);
  const watchBot = (botId: string) => {
    const bot = scene?.botInfo(botId), mine = scene?.myPosition();
    if (!bot || !mine) return;
    if (!canHear(OFFICE_MAP, mine.x, mine.z, bot.x, bot.z)) return toast.info(`Lại gần hơn để xem ${bot.name} đang làm gì`);
    void botWatch.watch(botId, bot.name);
  };
  const interactObj = nearAction?.startsWith('interact:') ? OBJECT_BY_ID.get(nearAction.slice('interact:'.length)) : undefined;
  const defaultSpace = (): ISpaceRef => {
    const d = spaces.data?.find((s) => s.kind === 'Department' && s.canWrite);
    return d ? { kind: 'Department', id: d.id } : { kind: 'Company', id: null };
  };
  const openInteract = (o: MapObject) => {
    switch (o.interact) {
      case 'library': return setDocs({ kind: 'browse', space: { kind: 'Company', id: null }, title: '📚 Thư viện · Kho chung công ty' });
      case 'notices': return setDocs({ kind: 'notices', title: '📌 Bảng tin' });
      case 'screen':
        if (!roomRef.current) return toast.info('Màn hình này chỉ để xem — vào phòng họp để chiếu tài liệu');
        return setDocs({ kind: 'browse', space: null, title: `📺 Chiếu tài liệu · ${roomCh?.name ?? ''}`, present: true });
      case 'documents': {
        const dep = cabinetDept(o);
        if (dep && !spaces.data?.some((s) => s.kind === 'Department' && s.id === dep.id)) return toast.error(`Bạn không có quyền mở tủ hồ sơ của ${dep.name}`);
        return setDocs({ kind: 'browse', space: dep ? { kind: 'Department', id: dep.id } : defaultSpace(), title: `🗄 Tủ hồ sơ${dep ? ` · ${dep.name}` : ''}` });
      }
    }
  };
  const present = (assetId: string) =>
    connRef.current?.pinScreen(assetId).then(() => { setDocs(null); toast.success('Đã chiếu lên màn hình phòng'); })
      .catch((err: unknown) => toast.error(errorMessage(err)));
  const clearScreen = () => void connRef.current?.clearScreen().catch((err: unknown) => toast.error(errorMessage(err)));
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = await filesFromDrop(e.dataTransfer.items);
    if (!files.length) return;
    const space = defaultSpace();
    const name = spaces.data?.find((s) => s.kind === space.kind && s.id === space.id)?.name ?? 'Công ty';
    toast.info(`Đang tải ${files.length} file lên kho ${name}…`);
    void uploads.start(files, space, null);
  };
  useEffect(() => {
    setScreen(null);
    if (!roomCh || conn !== 'online') return;
    let alive = true;
    const timer = setTimeout(() => connRef.current?.getScreen().then((s) => { if (alive && s && s.roomId === roomRef.current) setScreen(s); }).catch(() => {}), 600);
    return () => { alive = false; clearTimeout(timer); };
  }, [roomCh?.id, conn]);

  const doCheck = () => {
    if (noProfile) return toast.error('Tài khoản chưa gắn hồ sơ nhân viên nên chưa chấm công được');
    if (check.isPending) return;
    check.mutate('office3d', {
      onSuccess: (t) => toast.success(t.checkedIn ? `Đã chấm công vào lúc ${formatTime(t.serverTime)}` : `Đã chấm công ra lúc ${formatTime(t.serverTime)}`),
      onError: (err) => toast.error(errorMessage(err)),
    });
  };
  const doCheckRef = useRef(doCheck);
  doCheckRef.current = doCheck;

  const doAction = () => {
    if (nearAction === 'attendance.checkin' && !seatInfo?.sitting) doCheckRef.current();
    else if (interactObj && !seatInfo?.sitting) openInteract(interactObj);
    else scene?.toggleSit();
  };
  const doActionRef = useRef(doAction);
  doActionRef.current = doAction;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'e' || e.repeat || typingTarget(e)) return;
      doActionRef.current();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!voice || !voiceView.needsAudioClick) return;
    const resume = () => void voice.resumeAudio();
    addEventListener('pointerdown', resume, { once: true });
    addEventListener('keydown', resume, { once: true });
    return () => { removeEventListener('pointerdown', resume); removeEventListener('keydown', resume); };
  }, [voice, voiceView.needsAudioClick]);

  useEffect(() => {
    if (!meOpen) return;
    const onDown = (e: PointerEvent) => { if (!meRef.current?.contains(e.target as Node | null)) setMeOpen(false); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || typingTarget(e)) return;
      if (document.querySelector('[role=dialog], [role=alertdialog]')) return;
      setMeOpen(false);
    };
    addEventListener('pointerdown', onDown, true);
    addEventListener('keydown', onKey);
    return () => { removeEventListener('pointerdown', onDown, true); removeEventListener('keydown', onKey); };
  }, [meOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || typingTarget(e)) return;
      if (e.key.toLowerCase() !== 'h' && e.key !== '?') return;
      setHelp((h) => !h);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!help) return;
    const onDown = (e: PointerEvent) => { if (!helpRef.current?.contains(e.target as Node | null)) setHelp(false); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || typingTarget(e)) return;
      if (document.querySelector('[role=dialog], [role=alertdialog]')) return;
      setHelp(false);
    };
    addEventListener('pointerdown', onDown, true);
    addEventListener('keydown', onKey);
    return () => { removeEventListener('pointerdown', onDown, true); removeEventListener('keydown', onKey); };
  }, [help]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'm' || e.repeat || typingTarget(e)) return;
      if (voice?.state.status === 'on') void voice.toggleMic();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [voice]);

  useEffect(() => {
    if (account) useOffice.getState().setMe(account);
  }, [account]);

  const meId = me?.id;
  useEffect(() => {
    const s = useOffice.getState();
    const me = s.me;
    if (!me || !hostRef.current) return;
    const scene = new OfficeScene(hostRef.current);
    const players = new Map<string, string>();
    const bots = new Set<string>();
    const count = () => s.setOnline(players.size - bots.size, bots.size);
    const track = (p: PlayerDto) => {
      players.set(p.id, p.name);
      if (p.bot) bots.add(p.id); else bots.delete(p.id);
      s.setAlert(p.id, p.name, p.alert ?? null);
    };
    const voice = new VoiceClient({ me: () => scene.myPosition(), of: (id) => scene.positionOf(id) });
    voice.onChange = setVoiceView;
    voice.onSpeaking = (ids) => scene.setSpeaking(ids);
    voice.onError = (t) => toast.error(t);
    const c = new OfficeConnection({
      welcome: (w) => {
        s.setConn('online');
        s.clearAlerts();
        for (const p of w.players) {
          track(p);
          if (p.id === w.selfId) {
            scene.spawnMe(p.id, p.name, p.x, p.z, parseLook(p.look));
            scene.setStatus(p.id, p.status ?? null);
            scene.setAlert(p.id, p.alert?.kind ?? null);
          } else scene.upsertOther(p.id, p.name, p.x, p.z, p.r, p.anim, parseLook(p.look), !!p.bot, p.status ?? null, p.alert?.kind ?? null);
        }
        count();
        void voice.enable();
      },
      playerJoined: (p) => {
        if (p.id === me.id) return;
        track(p);
        scene.upsertOther(p.id, p.name, p.x, p.z, p.r, p.anim, parseLook(p.look), !!p.bot, p.status ?? null, p.alert?.kind ?? null);
        count();
      },
      playerLeft: (id) => {
        players.delete(id);
        bots.delete(id);
        s.setAlert(id, '', null);
        scene.removeOther(id);
        count();
      },
      positions: (list) => list.forEach((p) => p.id !== me.id && scene.moveOther(p.id, p.x, p.z, p.r, p.anim)),
      teleport: (x, z) => scene.teleportMe(x, z),
      lookChanged: (id, look) => scene.setLook(id, parseLook(look)),
      nameChanged: (id, name) => { scene.setName(id, name); s.renameAlert(id, name); },
      botStatus: (id, st) => scene.setStatus(id, st),
      botAlert: (id, a) => { scene.setAlert(id, a?.kind ?? null); s.setAlert(id, players.get(id) ?? '', a); },
      botActivity: botWatch.onActivity,
      botWatchEnded: botWatch.onEnded,
      screenChanged: (roomId, sc) => { if (roomId === roomRef.current) setScreen(sc); },
      kicked: (reason) => { s.kick(reason); void voice.disable(); },
      state: (st) => s.setConn(st),
    });
    scene.onMove = (x, z, r, a) => c.move(x, z, r, a);
    scene.onZone = (z) => s.setZone(z);
    scene.onNearAction = setNearAction;
    scene.onSeat = setSeatInfo;
    scene.onHint = (t) => toast.info(t);
    scene.onVoiceChannel = (ch) => { voice.setChannel(ch); setRoomCh(ch.id === 'open' ? null : ch); };
    scene.onAvatarClick = (hit) => setAvatarMenu(hit);
    setScene(scene);
    setVoice(voice);
    if (import.meta.env.DEV) Object.assign(window, { __officeScene: scene, __officeVoice: voice });
    connRef.current = c;
    // Hoãn 1 tick: React StrictMode (dev) gọi effect → cleanup → effect ngay lập tức; tránh mở rồi huỷ kết nối giữa chừng.
    const startTimer = setTimeout(() => c.start().catch(() => s.setConn('offline')), 0);
    return () => {
      clearTimeout(startTimer);
      void c.stop();
      voice.dispose();
      setVoice(null);
      setVoiceView(VOICE_INITIAL);
      setScene(null);
      scene.dispose();
    };
  }, [meId]);

  return (
    <div className={`office-root ${dragOver ? 'drag-over' : ''}`}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files') && !docs) { e.preventDefault(); setDragOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false); }}
      onDrop={(e) => void onDrop(e)}>
      <div ref={hostRef} className="scene" />
      <div className="hud">
        <div className="top-left">
          <div ref={meRef} className={`card me ${meOpen ? 'open' : ''}`}>
            <div className="me-head" role="button" tabIndex={0} aria-expanded={meOpen} onClick={() => setMeOpen((o) => !o)}
              onKeyDown={(e) => { if (e.key === 'Enter') setMeOpen((o) => !o); }}>
              <span className="me-avatar" aria-hidden>{(me?.fullName ?? '?').trim().split(/\s+/).slice(-1)[0]?.charAt(0).toUpperCase()}</span>
              <div className="me-info">
                <b>{me?.fullName ?? '…'}</b>
                <div className="me-roles">
                  {me?.roles.map((r) => <span key={r} className="chip">{r}</span>)}
                </div>
              </div>
              <span className="me-caret" aria-hidden>{meOpen ? '▴' : '▾'}</span>
            </div>
            <div className="me-actions" onClick={(e) => { if ((e.target as HTMLElement).closest('.act')) setMeOpen(false); }}>
              <Link to={PATHS.dashboard} className="act">🏢 Cổng nhân sự</Link>
              <button type="button" className="act" onClick={() => setEditorOpen(true)} data-testid="office-avatar">👤 Nhân vật</button>
              <button type="button" className="act" onClick={() => setDocs({ kind: 'browse', space: defaultSpace(), title: '📁 Tài liệu', present: !!roomCh })} data-testid="office-docs-open">📁 Tài liệu</button>
              <Link to={PATHS.projects} target="_blank" rel="noopener" className="act" data-testid="office-projects-open">📋 Dự án</Link>
              <Link to={PATHS.approvals} target="_blank" rel="noopener" className="act" data-testid="office-approvals-open">✅ Phê duyệt</Link>
            </div>
          </div>
          <div ref={helpRef} className="help-anchor">
            <button type="button" className="card help-btn action-hover" onClick={() => setHelp((h) => !h)} aria-label="Hướng dẫn điều khiển"
              aria-expanded={help} title="Hướng dẫn điều khiển (H)" data-testid="office-help-open">
              <CircleHelp size={18} aria-hidden />
            </button>
            {help && (
              <div className="card help" data-testid="office-help">
                <b>Điều khiển</b>
                {IS_TOUCH ? <>
                  <span>Kéo joystick góc dưới trái · đi</span>
                  <span>Chạm lên sàn / bản đồ nhỏ · tự đi tới</span>
                  <span>Chạm khung gợi ý · ngồi / đứng, chấm công ở máy</span>
                  <span>⟲ ⟳ xoay góc nhìn · ＋ － zoom · Tin nhắn góc dưới trái</span>
                </> : <>
                  <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / mũi tên · đi</span>
                  <span>Bấm chuột lên sàn / bản đồ nhỏ · tự đi tới</span>
                  <span><kbd>E</kbd> · ngồi / đứng, chấm công ở máy</span>
                  <span><kbd>Q</kbd> <kbd>R</kbd> · xoay góc nhìn · cuộn chuột · zoom</span>
                  <span><kbd>M</kbd> · bật / tắt micro (voice tự kết nối, micro mặc định tắt)</span>
                  <span><kbd>H</kbd> / <kbd>?</kbd> · bật / tắt bảng hướng dẫn này · <kbd>Esc</kbd> · đóng</span>
                </>}
                <span>Vào phòng có tường (phòng họp…) → khung chat tự mở kênh của phòng</span>
                <span>{IS_TOUCH ? 'Chạm' : 'Bấm'} vào nhân vật · nhắn tin riêng, đi tới cạnh; bot AI (nhãn tím) · xem bot đang làm gì khi đứng gần</span>
                <span>Vòng đỏ nhấp nháy dưới chân bot · job lỗi; vòng vàng · có việc chờ người duyệt / phản hồi (bấm "lỗi" / "chờ" trên thanh trạng thái để xem)</span>
                <span>📁 Tài liệu · tủ hồ sơ / kệ thư viện / bảng tin · <kbd>E</kbd> mở kho; màn hình phòng họp · chiếu tài liệu; kéo thả file vào để tải lên</span>
                <button type="button" onClick={() => setHelp(false)}>Đã hiểu</button>
              </div>
            )}
          </div>
        </div>
        {account && !hasLook && avatarPrompt && conn === 'online' && (
          <div className="card avatar-prompt" data-testid="office-avatar-prompt">
            <span>Bạn đang dùng <b>nhân vật mặc định</b>. Tạo nhân vật riêng để đồng nghiệp dễ nhận ra?</span>
            <div>
              <button type="button" className="primary" onClick={() => { dismissPrompt(); setEditorOpen(true); }}>Tạo nhân vật</button>
              <button type="button" onClick={dismissPrompt}>Để sau</button>
            </div>
          </div>
        )}
        <div className="card status">
          <span className={`dot ${conn}`} /> {conn === 'online' ? `${online} người online${bots ? ` · ${bots} AI` : ''}` : STATUS[conn]}
          {conn === 'online' && <BotAttentionStatus scene={scene} />}
          <OfficeChatButton />
          <NotificationBell office triggerClassName="office-bell" />
        </div>
        {zone && <div className="card zone">{zone}</div>}
        <OfficeChat roomCh={roomCh} touch={IS_TOUCH} scene={scene} />
        {IS_TOUCH && <Joystick onChange={(x, y) => scene?.setStick(x, y)} />}
        {nearAction === 'attendance.checkin' && !seatInfo?.sitting ? (
          <button type="button" className="card prompt" onClick={doAction}>Máy chấm công · {IS_TOUCH ? 'chạm' : <>bấm <kbd>E</kbd></>} để {today?.checkedIn ? 'chấm công ra' : 'chấm công vào'}</button>
        ) : interactObj && !seatInfo?.sitting ? (
          <button type="button" className="card prompt" data-testid="office-interact-prompt" onClick={doAction}>
            {INTERACT_LABEL[interactObj.interact ?? ''] ?? 'Đồ vật'} · {IS_TOUCH ? 'chạm' : <>bấm <kbd>E</kbd></>} để {INTERACT_VERB[interactObj.interact ?? ''] ?? 'xem'}
          </button>
        ) : seatInfo && (
          <button type="button" className="card prompt" data-testid="office-seat-prompt" onClick={doAction}>
            {seatInfo.sitting
              ? <>Đang ngồi ở <b>{seatInfo.seat.label}</b> · {IS_TOUCH ? 'chạm' : <kbd>E</kbd>} hoặc di chuyển để đứng dậy</>
              : <><b>{seatInfo.seat.label.charAt(0).toUpperCase() + seatInfo.seat.label.slice(1)}</b> · {IS_TOUCH ? 'chạm' : <>bấm <kbd>E</kbd></>} để ngồi</>}
          </button>
        )}
        <Minimap scene={scene} />
        <div className="card camera">
          <button type="button" className="action-hover" onClick={() => scene?.rotateCamera(-1)} title="Xoay trái (Q)">⟲</button>
          <button type="button" className="action-hover" onClick={() => scene?.rotateCamera(1)} title="Xoay phải (R)">⟳</button>
          {IS_TOUCH && <>
            <button type="button" className="action-hover" onClick={() => scene?.zoom(-1)} title="Phóng to">＋</button>
            <button type="button" className="action-hover" onClick={() => scene?.zoom(1)} title="Thu nhỏ">－</button>
          </>}
        </div>
        <FpsMeter scene={scene} />
        <VoicePanel voice={voice} view={voiceView} />
        <ScreenView screen={voiceView.screen} count={voiceView.screenCount} />
        <ScreenDocPanel screen={screen} onClear={clearScreen} />
        <BotActivityPanel view={botWatch.view} onClose={botWatch.close} onRetry={botWatch.retry} />
        {scene && avatarMenu && (
          <AvatarMenu key={avatarMenu.id} scene={scene} target={avatarMenu} onClose={() => setAvatarMenu(null)} onWatchBot={watchBot} />
        )}
        {uploads.items.length > 0 && <div className="docs-uploads"><UploadPanel items={uploads.items} onClear={uploads.clear} /></div>}
        {dragOver && <div className="drop-hint">Thả file / thư mục để tải lên kho tài liệu</div>}
        <button className={`card checkin ${today?.checkedIn ? 'on' : ''}`} onClick={doCheck} disabled={check.isPending || noProfile}
          title={noProfile ? 'Tài khoản chưa gắn hồ sơ nhân viên' : undefined} data-testid="office-check">
          🕘 {noProfile ? 'Không chấm công' : today?.checkedIn ? 'Chấm công ra' : 'Chấm công vào'}
          {today?.day.firstIn && <small>Vào {formatTime(today.day.firstIn)}</small>}
        </button>
      </div>
      <OfficeDocsDialog mode={docs} onClose={() => setDocs(null)} onPresent={roomCh ? present : undefined} />
      <AvatarEditorDialog open={editorOpen} onOpenChange={setEditorOpen}
        onSaved={(look) => {
          if (me) scene?.setLook(me.id, look ?? DEFAULT_LOOK);
          void connRef.current?.refreshLook().catch((err: unknown) => toast.error(errorMessage(err)));
        }} />
      {conn === 'kicked' && (
        <div className="overlay">
          {kickReason ?? 'Bạn đã bị ngắt khỏi văn phòng.'}
          <button onClick={() => location.reload()}>Vào lại</button>
        </div>
      )}
    </div>
  );
}

const INTERACT_LABEL: Record<string, string> = { documents: '🗄 Tủ hồ sơ', library: '📚 Thư viện', screen: '📺 Màn hình', notices: '📌 Bảng tin' };
const INTERACT_VERB: Record<string, string> = { documents: 'mở kho phòng ban', library: 'mở kho chung', screen: 'chiếu tài liệu', notices: 'xem tin & tài liệu mới' };
const STATUS = { connecting: 'Đang kết nối…', reconnecting: 'Mất kết nối, đang thử lại…', offline: 'Mất kết nối', kicked: 'Đã đăng nhập nơi khác', online: '' };

