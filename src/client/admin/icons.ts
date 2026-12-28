const paths = {
  chart: 'M4 20V4M4 20h16M8 16v-5M12 16V7M16 16v-3',
  gem: 'M7 4h10l4 5-9 11L3 9zM3 9h18M10 4 8 9l4 11 4-11-2-5',
  warning: 'M12 3 2 20h20zM12 10v4M12 17h.01',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
  users: 'M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2M16 4a4 4 0 0 1 0 8M19 15a4 4 0 0 1 3 4v2',
  close: 'M5 5l14 14M5 19 19 5',
  next: 'M9 6l6 6-6 6',
  prev: 'M15 6l-6 6 6 6',
  flag: 'M5 21V4c5-4 9 4 15 0v11c-6 4-10-4-15 0',
  mute: 'M4 4l16 16M8 4h10a3 3 0 0 1 3 3v7M3 8v12l5-4h8',
  ban: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M6 6l12 12',
  unmute: 'M6 4h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H8l-5 4V7a3 3 0 0 1 3-3M9 10l2 2 4-4',
  unlock: 'M7 10V7a5 5 0 0 1 10 0M5 10h14v11H5zM12 14v3',
  check: 'M4 12l5 5L20 6',
  history: 'M3 4v6h6M3 10a9 9 0 1 1 2 8M12 7v5l3 2',
  shield: 'M12 2c3 2 6 3 9 3 0 9-2 13-9 17C5 18 3 14 3 5c3 0 6-1 9-3ZM9 12l2 2 4-5',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2',
  inbox: 'M3 13l4-9h10l4 9v7H3zM3 13h5a4 4 0 0 0 8 0h5',
  logout: 'M10 4H4v16h6M9 12h12l-5-5M21 12l-5 5',
  refresh: 'M21 4v6h-6M3 20v-6h6M21 10a9.2 9.2 0 0 0-17-2M3 14a9.2 9.2 0 0 0 17 2',
  mail: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1ZM3 6l9 7 9-7',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3',
  eye: 'M2 12q10-16 20 0-10 16-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  hide: 'M3 3l18 18M9 5q7-2 13 7l-3 4M5 8l-3 4q6 9 13 7',
  heart: 'M12 20S4 15 4 9.5a4 4 0 0 1 8-1.5 4 4 0 0 1 8 1.5C20 15 12 20 12 20z',
  megaphone: 'M3 10v4h4l8 5V5l-8 5zM7 14l1.5 5h2.5l-1-4M18.5 9a4 4 0 0 1 0 6',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
};

export function icon(name: keyof typeof paths) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}
