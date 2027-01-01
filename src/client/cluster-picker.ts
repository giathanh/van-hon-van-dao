const labels = { online: 'Sẵn sàng', full: 'Đã đầy', maintenance: 'Bảo trì', unknown: 'Chưa rõ' };
type Cluster = { id: string; origin: string; status: keyof typeof labels };

const current = document.querySelector<HTMLMetaElement>('meta[name="cluster-id"]')?.content;
export const localWorld = !!current;

export function mountClusterPicker() {
  if (!current) return;
  const picker = document.getElementById('clusters')!;
  const summary = picker.querySelector('summary')!;
  const links = document.getElementById('cluster-links')!;
  const display = (status: keyof typeof labels) => {
    summary.textContent = 'Máy chủ ' + current.toUpperCase() + ' · ' + labels[status] + ' · Đổi';
  };
  display('unknown');
  picker.hidden = false;
  let busy = false;
  async function refresh() {
    if (busy || document.hidden || document.getElementById('login')!.style.display === 'none') return;
    busy = true;
    try {
      const response = await fetch('/api/cluster/list', { credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(4500) });
      if (!response.ok) throw new Error();
      const rows: Cluster[] = await response.json();
      const here = rows.find(c => c.id === current && c.origin === location.origin);
      if (!here) throw new Error();
      display(here.status);
      if (here.status === 'full' || here.status === 'maintenance') picker.setAttribute('open', '');
      links.replaceChildren(...rows.map(c => {
        const item = document.createElement('a');
        item.textContent = c.id.toUpperCase() + ' · ' + labels[c.status];
        if (c === here) item.setAttribute('aria-current', 'page');
        else if (c.status === 'online') {
          // Root navigation discards this tab's query, hash, email and reset link.
          item.href = c.origin + '/';
          item.rel = 'noreferrer noopener';
        } else item.setAttribute('aria-disabled', 'true');
        return item;
      }));
    } catch {
      display('unknown');
      links.textContent = 'Chưa lấy được danh sách máy chủ. Đang thử lại…';
    } finally { busy = false; }
  }
  void refresh();
  setInterval(() => { void refresh(); }, 15_000);
  for (const event of ['cuutieu-join-error', 'cuutieu-left', 'pageshow']) window.addEventListener(event, () => { void refresh(); });
  document.addEventListener('visibilitychange', () => { void refresh(); });
}
