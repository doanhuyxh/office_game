import { useEffect, useState } from 'react';
import type { FpsStats, OfficeScene } from '../../engine/OfficeScene';

const HIDDEN_KEY = 'officehub.office.fps-hidden';
const readHidden = () => { try { return localStorage.getItem(HIDDEN_KEY) === '1'; } catch { return false; } };

const tone = (fps: number) => (fps >= 50 ? 'good' : fps >= 30 ? 'mid' : 'bad');

export function FpsMeter({ scene }: { scene: OfficeScene | null }) {
  const [hidden, setHidden] = useState(readHidden);
  const [stats, setStats] = useState<FpsStats | null>(null);

  useEffect(() => {
    if (!scene || hidden) return;
    scene.onFps = setStats;
    return () => { scene.onFps = undefined; setStats(null); };
  }, [scene, hidden]);

  const toggle = () => {
    const v = !hidden;
    setHidden(v);
    try { localStorage.setItem(HIDDEN_KEY, v ? '1' : '0'); } catch { }
  };

  const fps = stats ? Math.round(stats.fps) : null;
  return (
    <button type="button" className={`card fps-meter ${hidden ? 'collapsed' : fps === null ? '' : tone(fps)}`} onClick={toggle}
      aria-pressed={!hidden} data-testid="office-fps"
      title={hidden ? 'Hiện số khung hình / giây (FPS)' : `Khung hình / giây đang render${stats ? ` · ${stats.ms.toFixed(1)} ms / khung` : ''} — bấm để ẩn`}>
      {hidden ? 'FPS' : <><b>{fps ?? '–'}</b> FPS{stats && <small>{stats.ms.toFixed(1)} ms</small>}</>}
    </button>
  );
}
