import { useEffect, useRef, useState } from 'react';
import type { VoiceClient, VoiceView } from '../../api/voiceClient';

/** Thẻ voice ở góc dưới phải: tự kết nối để nghe; micro (M, mặc định tắt), loa, chia sẻ màn hình (phòng có tường). */
export function VoicePanel({ voice, view }: { voice: VoiceClient | null; view: VoiceView }) {
  if (!voice) return null;
  const { status, channel, micOn, speakerOn, sharing, peers, needsAudioClick, error } = view;

  if (status === 'off') {
    return (
      <div className="card voice" data-testid="office-voice" data-status="off">
        <div className="title"><span className="dot offline" /><b>Voice chưa kết nối</b></div>
        {error && <small data-testid="office-voice-error">{error}</small>}
        <div className="row">
          <button type="button" className="primary" onClick={() => void voice.enable()} data-testid="office-voice-retry">↻ Kết nối lại</button>
        </div>
      </div>
    );
  }
  return (
    <div className="card voice" data-testid="office-voice" data-status={status} data-channel={channel?.id ?? ''}>
      <div className="title">
        <span className={`dot ${status === 'on' ? 'online' : 'connecting'}`} />
        <b>{channel?.name ?? 'Voice'}</b>
        {status === 'connecting' && <small>đang kết nối…</small>}
      </div>
      {status === 'on' && (
        <small className="peers" data-testid="office-voice-peers">
          {channel?.meeting ? 'Kênh riêng của phòng' : channel?.id === 'open' ? 'Nghe người trong ~6 m' : 'Kênh riêng · nghe theo khoảng cách'}
          {' · '}{peers === 0 ? 'chưa có ai nghe' : `${peers} người trong tầm nghe`}
        </small>
      )}
      {needsAudioClick && speakerOn && (
        <button type="button" className="primary" onClick={() => void voice.resumeAudio()}>🔊 Bấm để nghe âm thanh</button>
      )}
      <div className="row">
        <button type="button" className={`action-hover ${micOn ? 'on' : 'off'}`} onClick={() => void voice.toggleMic()} disabled={status !== 'on'}
          title="Bật / tắt micro (M)" data-testid="office-voice-mic" data-on={micOn}>
          {micOn ? '🎙' : '🔇'}<span className="lbl"> {micOn ? 'Micro bật' : 'Micro tắt'}</span>
        </button>
        <button type="button" className={`action-hover ${speakerOn ? '' : 'off'}`} onClick={() => voice.toggleSpeaker()}
          title="Bật / tắt nghe — vẫn ở trong kênh" data-testid="office-voice-speaker" data-on={speakerOn}>
          {speakerOn ? '🔊' : '🔈'}<span className="lbl"> {speakerOn ? 'Loa' : 'Loa tắt'}</span>
        </button>
        {channel?.screen && (
          <button type="button" className={`action-hover ${sharing ? 'on' : ''}`} onClick={() => void voice.toggleScreen()} disabled={status !== 'on'}
            title="Chia sẻ màn hình cho mọi người đang ở trong phòng" data-testid="office-voice-share" data-on={sharing}>
            🖥<span className="lbl"> {sharing ? 'Dừng chia sẻ' : 'Chia sẻ'}</span>
          </button>
        )}
      </div>
      {sharing && (
        <small className="sharing" data-testid="office-voice-sharing">Đang chia sẻ màn hình · người trong {channel?.name ?? 'phòng'} xem được</small>
      )}
    </div>
  );
}

/** Màn hình người khác đang chia sẻ trong phòng (mới nhất nếu nhiều người). Bấm để phóng to / thu nhỏ. */
export function ScreenView({ screen, count = 1 }: { screen: VoiceView['screen']; count?: number }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [big, setBig] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || !screen) return;
    screen.track.attach(el);
    return () => { screen.track.detach(el); };
  }, [screen]);
  if (!screen) return null;
  return (
    <div className={`card screen ${big ? 'big' : ''}`} onClick={() => setBig((b) => !b)} title={big ? 'Thu nhỏ' : 'Phóng to'}>
      <video ref={ref} autoPlay playsInline muted />
      <small>🖥 <b>{screen.name}</b> đang chia sẻ màn hình{count > 1 ? ` · ${count - 1} người khác cũng đang chia sẻ` : ''}</small>
    </div>
  );
}
