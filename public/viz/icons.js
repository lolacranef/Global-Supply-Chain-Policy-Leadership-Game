// Line icons (24×24, stroke = currentColor). Used instead of emoji for a sober,
// professional look. icon(name, size) returns an inline SVG element.

import { s } from '../dom.js';

const P = {
  // chains
  battery: 'M3 8h15v8H3z M18 10.5h2.5v3H18 M6 11v2 M9 11v2 M12 11v2',
  magnet: 'M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4z M6 8h4 M14 8h4',
  chip: 'M7 7h10v10H7z M10 10h4v4h-4z M9 3v4 M15 3v4 M9 17v4 M15 17v4 M3 9h4 M3 15h4 M17 9h4 M17 15h4',
  solar: 'M4 14l2.5-8h11L20 14z M7.5 6l-1 8 M12 6v8 M16.5 6l1 8 M5 10h14 M12 14v5 M8 19h8',
  // actions
  tariff: 'M5 19L19 5 M7.5 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M16.5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  liftTariffs: 'M5 19L19 5 M7.5 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M16.5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M3 3l18 18',
  exportControl: 'M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 7 0v3 M12 14.5v2',
  liftControls: 'M6 11h12v9H6z M8.5 11V8a3.5 3.5 0 0 1 6.8-1.2 M12 14.5v2',
  forcedLaborBan: 'M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z M9 9l6 6 M15 9l-6 6',
  liftBan: 'M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z M9 12h6',
  dueDiligence: 'M7 3h7l4 4v14H7z M14 3v4h4 M10 11h5 M10 14h5 M10 17h3',
  repealLaw: 'M7 3h7l4 4v14H7z M14 3v4h4 M10 14h5',
  audit: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z M15.5 15.5L21 21 M8 10.5h5 M10.5 8v5',
  invest: 'M3 21h18 M5 21V11l5 3v-3l5 3V7h4v14 M8 17h2 M13 17h2',
  stockpile: 'M4 8l8-4 8 4-8 4z M4 8v8l8 4 8-4V8 M12 12v8',
  joinClub: 'M12 5a2 2 0 1 0 0-.01z M5 18a2 2 0 1 0 0-.01z M19 18a2 2 0 1 0 0-.01z M12 7v4 M12 11l-5.5 5.5 M12 11l5.5 5.5 M7 18h10',
  leaveClub: 'M14 4h5v16h-5 M10 8l-4 4 4 4 M6 12h10',
  diplomacy: 'M3 12l4-4 5 3 5-3 4 4 M7 8v7l4 3 M17 8v7l-4 3 M10 14l2 1.5',
  // ui
  intel: 'M12 3l8 4v5c0 4.5-3.5 8-8 9-4.5-1-8-4.5-8-9V7z M9 12l2 2 4-4',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M3 12h18 M12 3c3 3 3 15 0 18 M12 3c-3 3-3 15 0 18',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 7v5l3 2',
  check: 'M5 12l5 5 9-10',
  warn: 'M12 4l9 16H3z M12 10v4 M12 17v.5',
  person: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21c1-4 4.5-6 8-6s7 2 8 6',
  doc: 'M7 3h7l4 4v14H7z M14 3v4h4',
  network: 'M6 6a2 2 0 1 0 0-.01z M18 6a2 2 0 1 0 0-.01z M12 18a2 2 0 1 0 0-.01z M7.5 7.5l3.5 9 M16.5 7.5l-3.5 9 M8 6h8',
  dice: 'M4 4h16v16H4z M8.5 8.5h.01 M15.5 8.5h.01 M12 12h.01 M8.5 15.5h.01 M15.5 15.5h.01',
  matrix: 'M4 4h16v16H4z M12 4v16 M4 12h16',
  trophy: 'M7 4h10v5a5 5 0 0 1-10 0z M7 6H4a3 3 0 0 0 3 4 M17 6h3a3 3 0 0 1-3 4 M12 14v3 M8 20h8 M9 17h6',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M12 12h.01',
  // events
  mine: 'M3 20h18 M6 20l4-9 3 4 2-3 4 8 M14 6l3-3 M15 3l3 3 M16.5 4.5L12 9',
  court: 'M4 9h16 M12 4l8 5H4z M6 9v8 M10 9v8 M14 9v8 M18 9v8 M4 20h16',
  ship: 'M3 16l2 4h14l2-4z M6 16V9h12v7 M9 9V5h6v4 M12 2v3',
  territory: 'M5 21V4 M5 4h12l-2.5 4L17 12H5',
  chart: 'M4 20V4 M4 20h16 M7 15l4-4 3 3 5-6',
  factory: 'M3 21h18 M4 21V10l5 3v-3l5 3V6h6v15',
  storm: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M12 3c4 2 5 5 3 7 M12 21c-4-2-5-5-3-7',
};

export function icon(name, size = 18, cls = 'ico') {
  const d = P[name] ?? P.doc;
  return s('svg', { viewBox: '0 0 24 24', width: size, height: size, class: cls, 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    s('path', { d }));
}

export const hasIcon = (name) => name in P;
