import * as THREE from 'three';
import { ANIM, Avatar, type AlertKind, type AnimCode } from './avatar';
import type { AvatarLook } from './avatarLook';
import type { Room } from './mapTypes';
import { buildSitSpots, type SitSpot } from './sitSpots';
import { NavGrid } from './navGrid';
import { OFFICE_MAP } from './officeMap';
import { P } from './palette';
import { buildWorld, textTexture } from './world';
import { loadFurnitureModels } from './models';
import { voiceChannelAt, type VoiceChannelInfo } from './voiceChannel';

const SPEED = 4.2;
const RADIUS = 0.22;
const SEAT_REACH = 1.2;
const ACTION_REACH = 1.8;
const NEAR_GAP = 1;
export const TYPING_SCOPES = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';
const HANDLED_INTERACTS = new Set(['documents', 'library', 'screen', 'notices']);
const INTERACTIVE = OFFICE_MAP.objects.filter((o) => o.action || (o.interact && HANDLED_INTERACTS.has(o.interact)));
const HIT_HEIGHT = 2.1, HIT_RADIUS = 0.45, HIT_MIN_PX = 18, HIT_MIN_TOUCH_PX = 28;
const _p = new THREE.Vector3(), _p2 = new THREE.Vector3();
const FPS_WINDOW_MS = 500, FPS_GAP_MS = 1000;
export interface FpsStats { fps: number; ms: number }

type Other = { avatar: Avatar; tx: number; tz: number; tr: number; name: string; alert: AlertKind | null };
export interface MinimapSnapshot {
  me: { x: number; z: number; r: number } | null;
  others: { x: number; z: number; name: string; anim: number; bot: boolean; alert: AlertKind | null }[];
  target: [number, number] | null;
}

export class OfficeScene {
  readonly nav = new NavGrid(OFFICE_MAP);
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 1, 0.1, 300);
  private clock = new THREE.Clock();
  private keys = new Set<string>();
  private stick = { x: 0, y: 0 };
  private others = new Map<string, Other>();
  private me: Avatar | null = null;
  private raf = 0;
  private disposed = false;
  furnitureModels = 0;
  private sendAcc = 0;
  private path: [number, number][] = [];
  private sitOnArrive: SitSpot | null = null;
  private seat: SitSpot | null = null;
  private readonly spots = buildSitSpots(OFFICE_MAP);
  private marker: THREE.Mesh;
  private azimuthStep = 0;
  private azimuth = 0;
  private distance = 17;
  private readonly elevation = THREE.MathUtils.degToRad(52);
  private camTarget = new THREE.Vector3(OFFICE_MAP.spawn.x, 0, OFFICE_MAP.spawn.z);
  private sun: THREE.DirectionalLight;
  private ray = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private downAt: { x: number; y: number } | null = null;

  onMove?: (x: number, z: number, r: number, anim: number) => void;
  onZone?: (zone: string | null) => void;
  private lastZone: string | null = null;
  onNearAction?: (action: string | null) => void;
  private lastAction: string | null = null;
  onSeat?: (info: { seat: SitSpot; sitting: boolean } | null) => void;
  private lastSeatKey = '';
  onHint?: (text: string) => void;
  onVoiceChannel?: (ch: VoiceChannelInfo) => void;
  private lastVoice = '';
  onAvatarClick?: (hit: { id: string; bot: boolean }) => void;
  private hoverAvatar = false;
  onFps?: (stats: FpsStats | null) => void;
  private fpsStart = 0;
  private fpsLast = 0;
  private fpsFrames = 0;

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(P.sky);
    this.scene.fog = new THREE.Fog(P.sky, 45, 90);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c2cc, 2.0));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 12, bottom: -12, near: 1, far: 50 });
    sun.shadow.bias = -0.0008;
    this.sun = sun;
    this.moveSun();
    this.scene.add(sun, sun.target);
    let world = buildWorld(OFFICE_MAP);
    this.scene.add(world);
    void loadFurnitureModels().then((models) => {
      if (this.disposed || models.size === 0) return;
      const next = buildWorld(OFFICE_MAP, models);
      this.scene.remove(world);
      disposeMeshes(world);
      world = next;
      this.scene.add(world);
      this.furnitureModels = models.size;
    });

    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.3, 24), new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.9, depthWrite: false }));
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.position.y = 0.03;
    this.marker.visible = false;
    this.scene.add(this.marker);

    addEventListener('resize', this.resize);
    addEventListener('keydown', this.keyDown);
    addEventListener('keyup', this.keyUp);
    addEventListener('blur', this.clearKeys);
    document.addEventListener('visibilitychange', this.visibility);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.pointerDown);
    el.addEventListener('pointerup', this.pointerUp);
    el.addEventListener('pointermove', this.pointerMove);
    el.addEventListener('wheel', this.wheel, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.resize();
    this.loop();
  }

  spawnMe(id: string, name: string, x: number, z: number, look?: AvatarLook) {
    if (!this.me) {
      this.me = new Avatar(id, name, true, look);
      this.scene.add(this.me.root);
    } else if (look) this.me.setLook(look);
    this.me.root.position.set(x, 0, z);
    this.camTarget.set(x, 0, z);
  }

  teleportMe(x: number, z: number) {
    this.me?.root.position.set(x, 0, z);
    this.path = [];
    this.seat = null;
    if (this.me) this.me.anim = ANIM.idle;
  }

  upsertOther(id: string, name: string, x: number, z: number, r: number, anim = 0, look?: AvatarLook, bot = false, status?: string | null,
    alert?: AlertKind | null) {
    const prevAlert = this.others.get(id)?.alert ?? null;
    let o = this.others.get(id);
    if (o && o.avatar.bot !== bot) { this.removeOther(id); o = undefined; }
    if (!o) {
      o = { avatar: new Avatar(id, name, false, look, true, bot), tx: x, tz: z, tr: r, name, alert: null };
      o.avatar.root.rotation.y = r;
      o.avatar.root.position.set(x, 0, z);
      this.scene.add(o.avatar.root);
      this.others.set(id, o);
    } else if (look) o.avatar.setLook(look);
    Object.assign(o, { tx: x, tz: z, tr: r });
    o.avatar.anim = anim as AnimCode;
    if (status !== undefined) o.avatar.setStatus(status);
    o.alert = alert === undefined ? prevAlert : alert;
    o.avatar.setAlert(o.alert);
  }

  setAlert(id: string, kind: AlertKind | null) {
    if (this.me?.id === id) return this.me.setAlert(kind);
    const o = this.others.get(id);
    if (!o) return;
    o.alert = kind;
    o.avatar.setAlert(kind);
  }

  walkToPlayer(id: string): boolean {
    const p = this.positionOf(id);
    if (!p) return false;
    this.walkTo(p.x, p.z);
    return true;
  }

  walkNear(id: string): boolean {
    const p = this.positionOf(id), me = this.myPosition();
    if (!p) return false;
    if (!me) return this.walkToPlayer(id);
    const dx = me.x - p.x, dz = me.z - p.z, d = Math.hypot(dx, dz);
    if (d < 1.2) return true;
    this.walkTo(p.x + (dx / d) * NEAR_GAP, p.z + (dz / d) * NEAR_GAP);
    return true;
  }

  setStatus(id: string, text: string | null) {
    if (this.me?.id === id) this.me.setStatus(text);
    else this.others.get(id)?.avatar.setStatus(text);
  }

  moveOther(id: string, x: number, z: number, r: number, anim = 0) {
    const o = this.others.get(id);
    if (!o) return;
    Object.assign(o, { tx: x, tz: z, tr: r });
    o.avatar.anim = anim as AnimCode;
  }

  setLook(id: string, look: AvatarLook) {
    if (this.me?.id === id) this.me.setLook(look);
    else this.others.get(id)?.avatar.setLook(look);
  }

  setName(id: string, name: string) {
    if (this.me?.id === id) this.me.setName(name);
    else {
      const o = this.others.get(id);
      if (!o) return;
      o.name = name;
      o.avatar.setName(name);
    }
  }

  removeOther(id: string) {
    const o = this.others.get(id);
    if (!o) return;
    this.scene.remove(o.avatar.root);
    o.avatar.dispose();
    this.others.delete(id);
  }

  walkTo(x: number, z: number, sitAt: SitSpot | null = null) {
    if (!this.me) return;
    this.standUp();
    const p = this.me.root.position;
    this.path = this.nav.findPath(p.x, p.z, x, z, RADIUS);
    this.sitOnArrive = sitAt;
    if (!this.path.length) { this.marker.visible = false; return this.onHint?.('Không có đường tới chỗ đó'); }
    const [tx, tz] = this.path[this.path.length - 1];
    this.marker.position.set(tx, 0.03, tz);
    this.marker.visible = true;
  }

  private seatTaken(s: SitSpot) {
    for (const o of this.others.values()) if (o.avatar.anim === ANIM.sit && Math.hypot(o.tx - s.x, o.tz - s.z) < 0.15) return true;
    return false;
  }

  private nearestSeat(x: number, z: number, reach: number) {
    let best: SitSpot | null = null, bd = reach;
    for (const s of this.spots) {
      const d = Math.hypot(s.x - x, s.z - z);
      if (d < bd && !this.seatTaken(s)) { bd = d; best = s; }
    }
    return best;
  }

  private sit(s: SitSpot) {
    if (!this.me) return;
    if (this.seatTaken(s)) return this.onHint?.(`${s.label.charAt(0).toUpperCase()}${s.label.slice(1)} đã có người ngồi`);
    this.path = [];
    this.marker.visible = false;
    this.seat = s;
    this.me.root.position.set(s.x, 0, s.z);
    this.me.root.rotation.y = s.angle;
    this.me.anim = ANIM.sit;
    this.sendNow();
  }

  private standUp() {
    if (!this.me || !this.seat) return;
    const p = this.me.root.position;
    const free = this.nav.nearestFree(p.x, p.z);
    if (free) { const [x, z] = this.nav.center(free[0], free[1]); p.set(x, 0, z); }
    this.seat = null;
    this.me.anim = ANIM.idle;
    this.sendNow();
  }

  toggleSit(): boolean {
    if (!this.me) return false;
    if (this.seat) { this.standUp(); return true; }
    const s = this.nearestSeat(this.me.root.position.x, this.me.root.position.z, SEAT_REACH);
    if (!s) return false;
    this.sit(s);
    return true;
  }

  snapshot(): MinimapSnapshot {
    const p = this.me?.root.position;
    return {
      me: p ? { x: p.x, z: p.z, r: this.me!.root.rotation.y } : null,
      others: [...this.others.values()].map((o) => ({
        x: o.avatar.root.position.x, z: o.avatar.root.position.z, name: o.name, anim: o.avatar.anim, bot: o.avatar.bot, alert: o.alert,
      })),
      target: this.marker.visible ? [this.marker.position.x, this.marker.position.z] : null,
    };
  }

  myPosition() {
    const p = this.me?.root.position;
    return p ? { x: p.x, z: p.z } : null;
  }
  positionOf(id: string) {
    const o = this.others.get(id);
    return o ? { x: o.avatar.root.position.x, z: o.avatar.root.position.z } : null;
  }

  botInfo(id: string) {
    const o = this.others.get(id);
    return o?.avatar.bot ? { name: o.name, x: o.avatar.root.position.x, z: o.avatar.root.position.z } : null;
  }

  avatarInfo(id: string) {
    const o = this.others.get(id);
    return o ? { name: o.name, bot: o.avatar.bot, status: o.avatar.statusLine } : null;
  }

  avatarAt(clientX: number, clientY: number, touch = false): { id: string; bot: boolean } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const px = clientX - rect.left, py = clientY - rect.top, minR = touch ? HIT_MIN_TOUCH_PX : HIT_MIN_PX;
    let best: { id: string; bot: boolean; depth: number } | null = null;
    for (const [id, o] of this.others) {
      const axis = this.projectAxis(o, rect);
      if (!axis) continue;
      const { fx, fy, hx, hy, depth } = axis;
      const r = Math.max(Math.hypot(hx - fx, hy - fy) * (HIT_RADIUS / HIT_HEIGHT), minR);
      if (distToSegment(px, py, fx, fy, hx, hy) > r) continue;
      if (!best || depth < best.depth) best = { id, bot: o.avatar.bot, depth };
    }
    return best ? { id: best.id, bot: best.bot } : null;
  }

  botAt(clientX: number, clientY: number, touch = false): string | null {
    const hit = this.avatarAt(clientX, clientY, touch);
    return hit?.bot ? hit.id : null;
  }

  screenAnchor(id: string): { x: number; top: number; bottom: number; half: number } | null {
    const o = this.others.get(id);
    if (!o) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const axis = this.projectAxis(o, rect);
    if (!axis) return null;
    const { fx, fy, hx, hy } = axis;
    if (fx < 0 || fx > rect.width || Math.max(fy, hy) < 0 || Math.min(fy, hy) > rect.height) return null;
    const half = Math.max(Math.hypot(hx - fx, hy - fy) * (HIT_RADIUS / HIT_HEIGHT), HIT_MIN_PX);
    return { x: rect.left + (fx + hx) / 2, top: rect.top + Math.min(fy, hy), bottom: rect.top + Math.max(fy, hy), half };
  }

  private projectAxis(o: Other, rect: DOMRect) {
    const p = o.avatar.root.position;
    if (_p.set(p.x, HIT_HEIGHT / 2, p.z).applyMatrix4(this.camera.matrixWorldInverse).z >= 0) return null;
    const foot = _p.set(p.x, 0, p.z).project(this.camera), head = _p2.set(p.x, HIT_HEIGHT, p.z).project(this.camera);
    return {
      fx: ((foot.x + 1) / 2) * rect.width, fy: ((1 - foot.y) / 2) * rect.height,
      hx: ((head.x + 1) / 2) * rect.width, hy: ((1 - head.y) / 2) * rect.height, depth: foot.z,
    };
  }

  setSpeaking(ids: Set<string>) {
    if (this.me) this.me.speaking = ids.has(this.me.id);
    for (const [id, o] of this.others) o.avatar.speaking = ids.has(id);
  }

  private roomSigns = new Map<string, THREE.Sprite>();

  setRoomStatus(roomId: string, text: string | null, busy: boolean) {
    const old = this.roomSigns.get(roomId);
    if (old) {
      this.scene.remove(old);
      old.material.map?.dispose();
      old.material.dispose();
      this.roomSigns.delete(roomId);
    }
    const room = OFFICE_MAP.rooms.find((r) => r.id === roomId);
    if (!text || !room) return;
    const label = text.length > 24 ? `${text.slice(0, 23)}…` : text;
    const { tex, aspect } = textTexture(label, {
      color: '#ffffff', bg: busy ? 'rgba(220,38,38,.85)' : 'rgba(71,85,105,.8)', font: 'bold 30px Inter, system-ui, sans-serif', pad: 16,
    });
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    const h = 0.28;
    sprite.scale.set(h * aspect, h, 1);
    const { x, z } = doorSignSpot(room);
    sprite.position.set(x, 2.5, z);
    sprite.renderOrder = 5;
    sprite.name = label;
    this.scene.add(sprite);
    this.roomSigns.set(roomId, sprite);
  }

  rotateCamera(dir: 1 | -1) { this.azimuthStep += dir; }

  setStick(x: number, y: number) { this.stick = { x, y }; }

  zoom(dir: 1 | -1) { this.distance = THREE.MathUtils.clamp(this.distance * (1 + dir * 0.15), 8, 40); }

  private moveSun() {
    const t = this.camTarget;
    this.sun.position.set(t.x + 8, 18, t.z + 10);
    this.sun.target.position.set(t.x, 0, t.z);
  }

  private isTyping = (e: Event) => {
    const t = e.target as HTMLElement | null;
    return ['INPUT', 'TEXTAREA', 'SELECT'].includes(t?.tagName ?? '') || !!t?.isContentEditable || !!t?.closest?.(TYPING_SCOPES);
  };

  private keyDown = (e: KeyboardEvent) => {
    if (this.isTyping(e)) return;
    const k = e.key.toLowerCase();
    if (k === 'q') this.rotateCamera(-1);
    else if (k === 'r') this.rotateCamera(1);
    this.keys.add(k);
  };
  private keyUp = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());
  private clearKeys = () => this.keys.clear();

  private pointerDown = (e: PointerEvent) => {
    if (e.button === 0) this.downAt = { x: e.clientX, y: e.clientY };
  };
  private pointerUp = (e: PointerEvent) => {
    const d = this.downAt;
    this.downAt = null;
    if (!d || e.button !== 0 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return;
    const avatar = this.onAvatarClick ? this.avatarAt(e.clientX, e.clientY, e.pointerType === 'touch') : null;
    if (avatar) return this.onAvatarClick!(avatar);
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1), this.camera);
    const hit = this.ray.ray.intersectPlane(this.groundPlane, new THREE.Vector3());
    if (!hit) return;
    const seat = this.nearestSeat(hit.x, hit.z, 0.45);
    this.walkTo(hit.x, hit.z, seat);
  };
  private pointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const over = !!this.onAvatarClick && this.avatarAt(e.clientX, e.clientY) !== null;
    if (over === this.hoverAvatar) return;
    this.hoverAvatar = over;
    this.renderer.domElement.style.cursor = over ? 'pointer' : '';
  };
  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    this.distance = THREE.MathUtils.clamp(this.distance * (1 + Math.sign(e.deltaY) * 0.1), 8, 40);
  };

  private resize = () => {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private sendNow() {
    this.sendAcc = 1;
  }

  private tryMove(dx: number, dz: number) {
    const p = this.me!.root.position;
    let moved = false;
    if (dx && this.nav.fits(p.x + dx, p.z, RADIUS)) { p.x += dx; moved = true; }
    if (dz && this.nav.fits(p.x, p.z + dz, RADIUS)) { p.z += dz; moved = true; }
    return moved;
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(this.clock.getDelta(), 0.1);
    this.azimuth += (this.azimuthStep * (Math.PI / 2) - this.azimuth) * (1 - Math.exp(-8 * dt));

    if (this.me) {
      const me = this.me, p = me.root.position, k = this.keys;
      const st = this.stick, stickLen = Math.hypot(st.x, st.y);
      const useStick = stickLen > 0.15;
      const ix = useStick ? st.x : (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
      const iz = useStick ? st.y : (k.has('s') || k.has('arrowdown') ? 1 : 0) - (k.has('w') || k.has('arrowup') ? 1 : 0);
      const speedScale = useStick ? Math.min(1, stickLen) : 1;
      let walking = false;
      if (ix || iz) {
        this.path = [];
        this.marker.visible = false;
        this.standUp();
        const len = Math.hypot(ix, iz), c = Math.cos(this.azimuth), s = Math.sin(this.azimuth);
        const dx = ((ix * c + iz * s) / len) * SPEED * speedScale * dt, dz = ((-ix * s + iz * c) / len) * SPEED * speedScale * dt;
        walking = this.tryMove(dx, dz);
        if (walking) me.root.rotation.y = Math.atan2(dx, dz);
      } else if (this.path.length) {
        const [tx, tz] = this.path[0];
        const ddx = tx - p.x, ddz = tz - p.z, dist = Math.hypot(ddx, ddz), step = SPEED * dt;
        if (dist <= step) {
          p.x = tx; p.z = tz;
          this.path.shift();
          if (!this.path.length) {
            this.marker.visible = false;
            if (this.sitOnArrive) { const st = this.sitOnArrive; this.sitOnArrive = null; if (Math.hypot(st.x - p.x, st.z - p.z) < SEAT_REACH + 0.3) this.sit(st); }
          }
        } else {
          p.x += (ddx / dist) * step; p.z += (ddz / dist) * step;
        }
        if (dist > 1e-3) me.root.rotation.y = Math.atan2(ddx, ddz);
        walking = true;
      }
      if (!this.seat) me.anim = walking ? ANIM.walk : ANIM.idle;

      this.sendAcc += dt;
      if (this.sendAcc >= 0.1) {
        this.sendAcc = 0;
        this.onMove?.(p.x, p.z, me.root.rotation.y, me.anim);
      }
      const zone = this.nav.zoneAt(p.x, p.z)?.name ?? null;
      if (zone !== this.lastZone) { this.lastZone = zone; this.onZone?.(zone); }
      const voice = voiceChannelAt(OFFICE_MAP, p.x, p.z);
      if (voice.id !== this.lastVoice) { this.lastVoice = voice.id; this.onVoiceChannel?.(voice); }
      const nearObj = INTERACTIVE.filter((o) => Math.hypot(o.x - p.x, o.z - p.z) < ACTION_REACH)
        .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      const near = nearObj ? nearObj.action ?? `interact:${nearObj.id}` : null;
      if (near !== this.lastAction) { this.lastAction = near; this.onNearAction?.(near); }
      const seatInfo = this.seat ? { seat: this.seat, sitting: true } : (() => { const s = this.nearestSeat(p.x, p.z, SEAT_REACH); return s ? { seat: s, sitting: false } : null; })();
      const seatKey = seatInfo ? `${seatInfo.seat.id}:${seatInfo.sitting}` : '';
      if (seatKey !== this.lastSeatKey) { this.lastSeatKey = seatKey; this.onSeat?.(seatInfo); }
      this.camTarget.lerp(new THREE.Vector3(p.x, 0, p.z), 1 - Math.exp(-6 * dt));
      me.update(dt);
    }

    const t = 1 - Math.exp(-12 * dt);
    for (const o of this.others.values()) {
      const r = o.avatar.root;
      r.position.x += (o.tx - r.position.x) * t;
      r.position.z += (o.tz - r.position.z) * t;
      let dr = o.tr - r.rotation.y;
      dr = Math.atan2(Math.sin(dr), Math.cos(dr));
      r.rotation.y += dr * t;
      o.avatar.update(dt);
    }

    this.moveSun();
    const flat = this.distance * Math.cos(this.elevation);
    this.camera.position.set(this.camTarget.x + Math.sin(this.azimuth) * flat, this.distance * Math.sin(this.elevation), this.camTarget.z + Math.cos(this.azimuth) * flat);
    this.camera.lookAt(this.camTarget.x, 0.6, this.camTarget.z);
    this.marker.scale.setScalar(1 + Math.sin(this.clock.elapsedTime * 6) * 0.08);
    this.renderer.render(this.scene, this.camera);
    this.countFrame();
  };

  private countFrame() {
    if (!this.onFps) { this.fpsStart = 0; return; }
    const now = performance.now();
    if (!this.fpsStart || now - this.fpsLast > FPS_GAP_MS) {
      this.fpsStart = now;
      this.fpsFrames = 0;
    } else {
      this.fpsFrames++;
      const span = now - this.fpsStart;
      if (span >= FPS_WINDOW_MS) {
        this.onFps({ fps: (this.fpsFrames * 1000) / span, ms: span / this.fpsFrames });
        this.fpsStart = now;
        this.fpsFrames = 0;
      }
    }
    this.fpsLast = now;
  }

  private visibility = () => {
    if (!document.hidden) return;
    this.fpsStart = 0;
    this.onFps?.(null);
  };

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    removeEventListener('resize', this.resize);
    removeEventListener('keydown', this.keyDown);
    document.removeEventListener('visibilitychange', this.visibility);
    removeEventListener('keyup', this.keyUp);
    removeEventListener('blur', this.clearKeys);
    for (const id of [...this.others.keys()]) this.removeOther(id);
    for (const id of [...this.roomSigns.keys()]) this.setRoomStatus(id, null, false);
    this.me?.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => { (m as THREE.MeshBasicMaterial).map?.dispose(); m.dispose(); });
      }
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 ? THREE.MathUtils.clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function disposeMeshes(root: THREE.Object3D) {
  root.traverse((o) => {
    if (o.name === 'glb') return;
    if (o instanceof THREE.Mesh && !o.parent?.name?.startsWith('glb')) {
      o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => { (m as THREE.MeshBasicMaterial).map?.dispose(); m.dispose(); });
    }
  });
}

function doorSignSpot(room: Room): { x: number; z: number } {
  const d = room.doors?.[0] ?? { side: 's' as const, at: (room.x1 - room.x0) / 2, w: 0 };
  const mid = d.at + d.w / 2, out = 0.15;
  switch (d.side) {
    case 'n': return { x: room.x0 + mid, z: room.z0 - out };
    case 's': return { x: room.x0 + mid, z: room.z1 + out };
    case 'w': return { x: room.x0 - out, z: room.z0 + mid };
    case 'e': return { x: room.x1 + out, z: room.z0 + mid };
  }
}
