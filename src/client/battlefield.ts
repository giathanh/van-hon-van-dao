import { SIDES } from '../server/battlefield';

type FieldStatus = null | ({ seconds: number } & (
  { joined: boolean; count: number } | { side: number; score: number[]; revive: number }
));

export function fieldHud(signal: AbortSignal, signup: (join: boolean) => void) {
  const bar = document.createElement('button');
  bar.type = 'button';
  bar.hidden = true;
  bar.style.cssText = 'position:fixed;z-index:16;top:calc(env(safe-area-inset-top) + 42px);left:50%;transform:translateX(-50%);max-width:46vw;padding:6px 10px;border:1px solid #ccaa73;border-radius:8px;color:#fff6db;background:#23172bed;font:600 clamp(11px,1.6vw,15px)/1.35 system-ui;white-space:pre-line;';
  document.body.append(bar);
  signal.addEventListener('abort', () => bar.remove());
  return (status: FieldStatus) => {
    bar.hidden = !status;
    if (!status) return;
    const time = Math.floor(status.seconds / 60) + ':' + String(status.seconds % 60).padStart(2, '0');
    bar.disabled = 'side' in status;
    if ('joined' in status) {
      bar.onclick = () => signup(!status.joined);
      bar.textContent = `Huyết Sa · 21 giờ · ${time} · ${status.count} người\n${status.joined ? 'Hủy ghi danh' : 'Ghi danh'} · 5–10 mỗi phe`;
    } else {
      bar.onclick = null;
      bar.textContent = `Kiếm Các ${status.score[0]} – ${status.score[1]} Đao Môn · ${time}\nBạn ở ${SIDES[status.side]} · ` +
        (status.revive ? 'Hồi sinh sau ' + status.revive + 's' : 'Hạ địch +5 · Giữ cứ điểm +1/5s');
    }
  };
}
