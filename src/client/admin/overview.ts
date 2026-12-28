import './overview.css';
import { icon } from './icons';
import type { AdminApi } from './sections';
import { at, el } from './ui';

type Icon = Parameters<typeof icon>[0];
type Day = {
  day: string; peakOnline: number; saveErrors: number; apiRequests: number; apiErrors: number;
  apiAvgMs: number; apiMaxMs: number; apiSlow: number; stonesCreated: number; stonesSpent: number;
};
type Overview = { online: number; stonesTotal: number; pendingReports: number; days: Day[] };
type Metric = Exclude<keyof Day, 'day'>;

const number = new Intl.NumberFormat('vi-VN');
const count = (value: number) => number.format(value);
const ms = (value: number) => `${count(value)} ms`;
const failed = (day: Day) => day.saveErrors > 0 || day.apiErrors > 0;

// The server already buckets days in Vietnam time, so the date is reordered as text to avoid a timezone shift.
function date(day: string, year = true) {
  const [y, m, d] = day.split('-');
  return year ? `${d}/${m}/${y}` : `${d}/${m}`;
}

function summary(label: string, value: number, symbol: Icon, note: string) {
  const card = el('div', '', 'stat');
  card.append(icon(symbol), el('span', label), el('strong', count(value)), el('small', note));
  return card;
}

function warning(text: string) {
  const badge = el('span', text, 'fault');
  badge.prepend(icon('warning'));
  return badge;
}

const DAY_MS = 86_400_000;
const stamp = (day: string) => Date.parse(day + 'T00:00:00Z');

/** Oldest first, with unrecorded days filled in so bars keep their spacing. Limited to the latest 30 calendar days. */
function calendar(days: Day[]) {
  const recorded = new Map(days.map(day => [day.day, day]));
  const end = stamp(days[0].day), start = Math.max(stamp(days[days.length - 1].day), end - 29 * DAY_MS);
  const timeline: Day[] = [];
  for (let t = start; t <= end; t += DAY_MS) {
    const day = new Date(t).toISOString().slice(0, 10);
    timeline.push(recorded.get(day) ?? {
      day, peakOnline: 0, saveErrors: 0, apiRequests: 0, apiErrors: 0,
      apiAvgMs: 0, apiMaxMs: 0, apiSlow: 0, stonesCreated: 0, stonesSpent: 0,
    });
  }
  return timeline;
}

type Series = { key: Metric; label: string; css: string };

function chart(title: string, days: Day[], series: Series[]) {
  const figure = el('figure', '', 'chart'), caption = el('figcaption');
  caption.append(el('h3', title));
  const legend = el('div', '', 'legend');
  for (const { label, css } of series) {
    const item = el('span', label);
    item.prepend(el('i', '', css));
    legend.append(item);
  }
  if (days.some(failed)) legend.append(warning('Ngày có lỗi'));
  caption.append(legend);

  const top = Math.max(0, ...days.flatMap(day => series.map(({ key }) => day[key])));
  const plot = el('div', '', 'plot'), bars = el('div', '', 'bars');
  plot.setAttribute('role', 'img');
  plot.setAttribute('aria-label', `${title}: cao nhất ${count(top)} trong ${days.length} ngày. Số liệu từng ngày có trong bảng bên dưới.`);
  for (const day of days) {
    const column = el('div', '', 'column'), group = el('div', '', 'group');
    const values = series.map(({ key, label }) => `${label}: ${count(day[key])}`);
    if (failed(day)) values.push(`Lỗi lưu: ${count(day.saveErrors)}`, `Lỗi API: ${count(day.apiErrors)}`);
    column.title = [date(day.day), ...values].join('\n');
    for (const { key, css } of series) {
      const bar = el('i', '', css);
      bar.style.height = top ? `${(day[key] / top) * 100}%` : '0';
      if (day[key] > 0) bar.classList.add('some');
      group.append(bar);
    }
    const mark = el('span', '', 'mark');
    if (failed(day)) mark.append(icon('warning'));
    column.append(group, mark);
    bars.append(column);
  }
  const axis = el('div', '', 'axis');
  axis.append(el('span', date(days[0].day, false)));
  if (days.length > 1) axis.append(el('span', date(days[days.length - 1].day, false)));
  plot.append(el('span', count(top), 'scale'), bars, axis);
  figure.append(caption, plot);
  return figure;
}

const columns: [Metric, string, (value: number) => string][] = [
  ['peakOnline', 'Trực tuyến cao nhất', count],
  ['saveErrors', 'Lỗi lưu nhân vật', count],
  ['apiRequests', 'Lượt gọi API', count],
  ['apiErrors', 'Lỗi API', count],
  ['apiAvgMs', 'Phản hồi trung bình', ms],
  ['apiMaxMs', 'Phản hồi lâu nhất', ms],
  ['apiSlow', 'Lượt chậm (>500 ms)', count],
  ['stonesCreated', 'Linh Thạch sinh ra', count],
  ['stonesSpent', 'Linh Thạch tiêu đi', count],
];

function daily(days: Day[]) {
  const wrap = el('div', '', 'daily'), table = el('table');
  table.setAttribute('aria-label', 'Số liệu theo ngày');
  // Explicit roles keep the table semantics when small screens lay the rows out as cards.
  table.setAttribute('role', 'table');
  const head = table.createTHead(), header = head.insertRow();
  head.setAttribute('role', 'rowgroup');
  header.setAttribute('role', 'row');
  for (const caption of ['Ngày', ...columns.map(([, label]) => label)]) {
    const th = el('th', caption);
    th.scope = 'col';
    th.setAttribute('role', 'columnheader');
    header.append(th);
  }
  const body = table.createTBody();
  body.setAttribute('role', 'rowgroup');
  for (const day of days) {
    const row = body.insertRow(), when = el('th');
    row.setAttribute('role', 'row');
    when.scope = 'row';
    when.setAttribute('role', 'rowheader');
    const time = el('time', date(day.day));
    time.dateTime = day.day;
    when.append(time);
    if (failed(day)) {
      row.className = 'faulty';
      when.append(warning('Có lỗi'));
    }
    row.append(when);
    for (const [key, label, format] of columns) {
      const cell = row.insertCell();
      cell.setAttribute('role', 'cell');
      cell.dataset.label = label;
      const value = day[key];
      if ((key === 'saveErrors' || key === 'apiErrors') && value > 0) {
        cell.className = 'bad';
        cell.append(warning(format(value)));
      } else cell.textContent = format(value);
    }
  }
  wrap.append(table);
  return wrap;
}

export async function overview(api: AdminApi) {
  const { online, stonesTotal, pendingReports, days } = await api.get<Overview>('overview');
  const root = el('div', '', 'overview'), heading = el('div', '', 'overview-heading');
  const updated = el('time', 'Cập nhật lúc ' + at(Date.now()));
  updated.prepend(icon('clock'));
  heading.append(el('h2', 'Tổng quan'), updated);
  const stats = el('div', '', 'stats');
  stats.append(
    summary('Đang trực tuyến', online, 'users', 'Người chơi và khách đang kết nối'),
    summary('Tổng Linh Thạch', stonesTotal, 'gem', 'Trong túi, thư chưa nhận và đấu giá'),
    summary('Báo cáo đang chờ', pendingReports, 'flag', 'Chưa được xử lý'),
  );
  root.append(heading, stats);

  const section = el('div', '', 'overview-heading daily-heading');
  section.append(el('h2', 'Theo ngày'), el('p', 'Tối đa 30 ngày gần nhất, tính theo giờ Việt Nam.'));
  root.append(section);
  if (!days.length) {
    const empty = el('p', 'Chưa có số liệu theo ngày.', 'empty');
    empty.prepend(icon('chart'));
    root.append(empty);
    return root;
  }
  const timeline = calendar(days), charts = el('div', '', 'charts');
  charts.append(
    chart('Người trực tuyến', timeline, [{ key: 'peakOnline', label: 'Cao nhất trong ngày', css: 'peak' }]),
    chart('Linh Thạch', timeline, [
      { key: 'stonesCreated', label: 'Sinh ra', css: 'created' },
      { key: 'stonesSpent', label: 'Tiêu đi', css: 'spent' },
    ]),
  );
  root.append(charts);
  if (days[days.length - 1].day < timeline[0].day) {
    root.append(el('p', `Biểu đồ chỉ vẽ từ ${date(timeline[0].day)}. Các ngày cũ hơn vẫn có trong bảng bên dưới.`, 'chart-note'));
  }
  root.append(daily(days));
  return root;
}
