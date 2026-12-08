// 3D dot-matrix globe on a 2D canvas (no WebGL, no libraries).
// Orthographic projection with depth shading; land dots are sampled from the same map
// data as the flat map, tinted by the played country they fall in. Facilities rise as
// glowing pillars (height = global share); supply routes are great-circle arcs lifted off
// the surface with cargo pulses running along them. Drag to rotate; hover a pillar for
// details; flyTo() swings the camera onto a crisis for briefings.

import { COUNTRY_PATHS, MAP } from './map-data.js';
import { project } from './project.js';
import { showTip, hideTip } from '../dom.js';

const RAD = Math.PI / 180;
const STATUS_COLOR = { disrupted: '#fbb315', blocked: '#ff5d6c', unknown: '#7d8fa5' };

/** Unit vector for [lon, lat] in degrees (lon 0 faces the viewer at rest). */
const vec = ([lon, lat]) => {
  const l = lon * RAD;
  const p = lat * RAD;
  return [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)];
};

// ---------- land sampling (cached per set of highlighted countries) ----------
const landCache = new Map();
function landDots(countries) {
  const key = countries.map((c) => c.id).join(',');
  if (landCache.has(key)) return landCache.get(key);
  const cv = document.createElement('canvas');
  cv.width = MAP.width;
  cv.height = MAP.height;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const owner = {};
  countries.forEach((c, i) => c.iso.forEach((iso) => { owner[iso] = i + 1; }));
  for (const p of COUNTRY_PATHS) {
    g.fillStyle = `rgb(${owner[p.id] ?? 0},0,0)`;
    g.fill(new Path2D(p.d));
  }
  const px = g.getImageData(0, 0, cv.width, cv.height).data;
  const xyz = [];
  const who = [];
  const STEP = 1.5;
  for (let lat = -57; lat <= 82; lat += STEP) {
    const n = Math.max(1, Math.round((360 * Math.cos(lat * RAD)) / STEP));
    for (let i = 0; i < n; i++) {
      const lon = -180 + ((i + 0.5) * 360) / n;
      const [x, y] = project([lon, lat]);
      const xi = Math.round(x);
      const yi = Math.round(y);
      if (xi < 0 || yi < 0 || xi >= cv.width || yi >= cv.height) continue;
      const o = (yi * cv.width + xi) * 4;
      if (px[o + 3] < 100) continue;
      xyz.push(...vec([lon, lat]));
      who.push(px[o]);
    }
  }
  const out = { xyz: new Float32Array(xyz), who: Uint8Array.from(who), count: who.length };
  landCache.set(key, out);
  return out;
}

const hexA = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a.toFixed(3)})`;
};

/** Points along a great-circle arc from a to b, lifted off the surface. */
function arcPoints(a, b, steps = 44) {
  const A = vec(a);
  const B = vec(b);
  const dot = Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2]));
  const om = Math.acos(dot);
  const lift = 0.06 + 0.32 * (om / Math.PI);
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const s = Math.sin(om) || 1;
    const k1 = om ? Math.sin((1 - t) * om) / s : 1 - t;
    const k2 = om ? Math.sin(t * om) / s : t;
    const r = 1 + lift * Math.sin(Math.PI * t);
    pts.push([(A[0] * k1 + B[0] * k2) * r, (A[1] * k1 + B[1] * k2) * r, (A[2] * k1 + B[2] * k2) * r]);
  }
  return pts;
}

/**
 * @param {HTMLElement} host  element to fill with the globe canvas
 * @param {object} o
 * @param {object[]} o.countries  played countries (id, color, iso)
 * @param {{lon,lat,h,color,lines:string[],title:string,hot?:boolean,dim?:boolean}[]} [o.nodes]
 * @param {{from:[number,number],to:[number,number],status?:string,w?:number}[]} [o.arcs]
 * @param {[number,number]} [o.start]   initial camera [lon, lat]
 * @param {[number,number]} [o.target]  pulsing target marker
 * @param {boolean} [o.autoRotate]
 * @param {number} [o.zoom]
 */
export function createGlobe(host, o) {
  const canvas = document.createElement('canvas');
  canvas.className = 'globe-canvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', o.label ?? 'Rotating globe of supply routes');
  host.append(canvas);
  const ctx = canvas.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const land = landDots(o.countries);
  const colors = o.countries.map((c) => c.color);

  let opts = o;
  let arcs = [];
  let nodes = [];
  let flags = [];
  const cam = { lon: o.start?.[0] ?? 20, lat: Math.max(-35, Math.min(35, o.start?.[1] ?? 18)), zoom: o.zoom ?? 1 };
  let fly = null;
  let drag = null;
  let idleUntil = 0;
  let W = 0;
  let H = 0;
  let dpr = 1;
  let hoverIdx = -1;
  let raf = 0;
  const t0 = performance.now();

  const setData = (next) => {
    opts = { ...opts, ...next };
    arcs = (opts.arcs ?? []).map((a, i) => ({ ...a, pts: arcPoints(a.from, a.to), phase: (i * 0.37) % 1 }));
    nodes = (opts.nodes ?? []).map((n) => ({ ...n, v: vec([n.lon, n.lat]) }));
    flags = (opts.flags ?? []).map((f) => ({ ...f, v: vec([f.lon, f.lat]) }));
  };
  setData({});

  const resize = () => {
    const r = host.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(10, r.width);
    H = Math.max(10, r.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  // rotation: yaw by camera lon, then pitch by camera lat
  let cy = 1, sy = 0, cp = 1, sp = 0;
  const setRot = () => {
    cy = Math.cos(cam.lon * RAD); sy = Math.sin(cam.lon * RAD);
    cp = Math.cos(cam.lat * RAD); sp = Math.sin(cam.lat * RAD);
  };
  const rot = (x, y, z) => {
    const x1 = x * cy - z * sy;
    const z1 = x * sy + z * cy;
    return [x1, y * cp - z1 * sp, y * sp + z1 * cp];
  };

  const frame = (now) => {
    if (!canvas.isConnected) return destroy();
    raf = requestAnimationFrame(frame);
    const t = (now - t0) / 1000;
    // camera motion
    if (fly) {
      const k = Math.min(1, (now - fly.t0) / fly.ms);
      const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
      let dl = fly.to.lon - fly.from.lon;
      dl = ((dl + 540) % 360) - 180;
      cam.lon = fly.from.lon + dl * e;
      cam.lat = fly.from.lat + (fly.to.lat - fly.from.lat) * e;
      cam.zoom = fly.from.zoom + (fly.to.zoom - fly.from.zoom) * e;
      if (k >= 1) fly = null;
    } else if (opts.autoRotate !== false && !drag && now > idleUntil && !reduce) {
      cam.lon += 0.07;
    }
    setRot();

    const R = Math.min(W, H) * 0.42 * cam.zoom;
    const cx = W / 2;
    const cyy = H / 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // atmosphere + body
    const atm = ctx.createRadialGradient(cx, cyy, R * 0.92, cx, cyy, R * 1.28);
    atm.addColorStop(0, 'rgba(61,224,208,0.28)');
    atm.addColorStop(0.35, 'rgba(110,80,255,0.12)');
    atm.addColorStop(1, 'rgba(110,80,255,0)');
    ctx.fillStyle = atm;
    ctx.beginPath(); ctx.arc(cx, cyy, R * 1.28, 0, Math.PI * 2); ctx.fill();
    const body = ctx.createRadialGradient(cx - R * 0.35, cyy - R * 0.4, R * 0.1, cx, cyy, R);
    body.addColorStop(0, '#13264a');
    body.addColorStop(0.7, '#0a1428');
    body.addColorStop(1, '#050913');
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.arc(cx, cyy, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(61,224,208,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // land dots, depth shaded; back side faintly visible through the glass
    const d = land.xyz;
    const size = Math.max(1.1, R / 190);
    for (let i = 0, j = 0; i < land.count; i++, j += 3) {
      const [x, y, z] = rot(d[j], d[j + 1], d[j + 2]);
      const sx = cx + x * R;
      const syy = cyy - y * R;
      const who = land.who[i];
      if (z < 0) {
        if (z < -0.6) continue;
        ctx.fillStyle = 'rgba(61,224,208,0.05)';
        ctx.fillRect(sx, syy, size * 0.8, size * 0.8);
        continue;
      }
      const a = 0.18 + 0.75 * z;
      ctx.fillStyle = who ? hexA(colors[who - 1], Math.min(1, a + 0.1)) : `rgba(120,220,232,${a * 0.75})`;
      ctx.fillRect(sx - size / 2, syy - size / 2, size, size);
    }

    // arcs + cargo
    ctx.lineCap = 'round';
    for (const a of arcs) {
      const col = STATUS_COLOR[a.status] ?? '#3de0d0';
      const pts = a.pts.map(([x, y, z]) => rot(x, y, z));
      const vis = (p) => p[2] > 0 || p[0] * p[0] + p[1] * p[1] > 1;
      ctx.strokeStyle = hexA(col, a.status === 'unknown' ? 0.25 : 0.55);
      ctx.lineWidth = 0.8 + 2.4 * (a.w ?? 0.2);
      ctx.setLineDash(a.status === 'blocked' ? [3, 5] : a.status === 'unknown' ? [2, 4] : []);
      ctx.beginPath();
      let pen = false;
      for (const p of pts) {
        if (!vis(p)) { pen = false; continue; }
        const sx = cx + p[0] * R;
        const syy = cyy - p[1] * R;
        if (pen) ctx.lineTo(sx, syy); else ctx.moveTo(sx, syy);
        pen = true;
      }
      ctx.stroke();
      ctx.setLineDash([]);
      if (a.status === 'blocked' || reduce) continue;
      const speed = a.status === 'disrupted' ? 0.09 : 0.22;
      const tt = (t * speed + a.phase) % 1;
      for (let k = 0; k < 5; k++) {
        const u = tt - k * 0.018;
        if (u < 0) continue;
        const f = u * (pts.length - 1);
        const i0 = Math.floor(f);
        const p = pts[i0];
        if (!p || !vis(p)) continue;
        const sx = cx + p[0] * R;
        const syy = cyy - p[1] * R;
        ctx.fillStyle = hexA(k ? col : '#ffffff', k ? 0.5 - k * 0.09 : 0.95);
        ctx.beginPath(); ctx.arc(sx, syy, k ? 1.6 : 2.4, 0, Math.PI * 2); ctx.fill();
      }
    }

    // facility pillars
    const tops = [];
    nodes.forEach((n, idx) => {
      const [bx, by, bz] = rot(...n.v);
      if (bz < -0.02) { tops.push(null); return; }
      const hh = 1 + n.h;
      const sx0 = cx + bx * R;
      const sy0 = cyy - by * R;
      const sx1 = cx + bx * R * hh;
      const sy1 = cyy - by * R * hh;
      const fade = 0.35 + 0.65 * Math.max(0, bz);
      const g = ctx.createLinearGradient(sx0, sy0, sx1, sy1);
      g.addColorStop(0, hexA(n.color, 0.15 * fade));
      g.addColorStop(1, hexA(n.color, (n.dim ? 0.35 : 0.95) * fade));
      ctx.strokeStyle = g;
      ctx.lineWidth = idx === hoverIdx ? 5 : 3;
      ctx.beginPath(); ctx.moveTo(sx0, sy0); ctx.lineTo(sx1, sy1); ctx.stroke();
      ctx.fillStyle = hexA(n.color, fade);
      ctx.beginPath(); ctx.arc(sx1, sy1, idx === hoverIdx ? 4.5 : 3, 0, Math.PI * 2); ctx.fill();
      if (n.hot) {
        const pulse = (t * 1.2 + idx * 0.13) % 1;
        ctx.strokeStyle = `rgba(255,93,108,${(1 - pulse) * 0.9})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(sx1, sy1, 4 + pulse * 12, 0, Math.PI * 2); ctx.stroke();
      }
      tops.push([sx1, sy1]);
    });
    frame.tops = tops;

    // territory flags: who holds each chokepoint and mineral region
    ctx.font = '700 10px ui-monospace, Menlo, monospace';
    ctx.textBaseline = 'middle';
    for (const f of flags) {
      const [x, y, z] = rot(...f.v);
      if (z < 0.05) continue;
      const fade = 0.4 + 0.6 * z;
      const sx = cx + x * R;
      const syy = cyy - y * R;
      const top = syy - 22;
      ctx.strokeStyle = `rgba(255,255,255,${0.8 * fade})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(sx, syy); ctx.lineTo(sx, top); ctx.stroke();
      const tw = ctx.measureText(f.label).width + 10;
      const wave = reduce ? 0 : Math.sin(t * 3 + sx * 0.05) * 1.5;
      ctx.fillStyle = hexA(f.color, 0.95 * fade);
      ctx.beginPath();
      ctx.moveTo(sx, top); ctx.lineTo(sx + tw, top + wave); ctx.lineTo(sx + tw, top + 13 + wave); ctx.lineTo(sx, top + 13); ctx.closePath(); ctx.fill();
      if (f.force) { ctx.strokeStyle = `rgba(255,93,108,${fade})`; ctx.lineWidth = 1.5; ctx.stroke(); }
      if (f.mine) { ctx.strokeStyle = `rgba(255,255,255,${fade})`; ctx.lineWidth = 1.5; ctx.stroke(); }
      ctx.fillStyle = '#fff';
      ctx.fillText(f.label, sx + 5, top + 6.5 + wave / 2);
      ctx.fillStyle = hexA(f.color, fade);
      ctx.beginPath(); ctx.arc(sx, syy, 2.5, 0, Math.PI * 2); ctx.fill();
    }

    // crisis target
    if (opts.target) {
      const [x, y, z] = rot(...vec(opts.target));
      if (z > 0) {
        const sx = cx + x * R;
        const syy = cyy - y * R;
        for (let k = 0; k < 3; k++) {
          const pulse = (t * 0.6 + k / 3) % 1;
          ctx.strokeStyle = `rgba(255,190,80,${(1 - pulse) * 0.9})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(sx, syy, 4 + pulse * R * 0.16, 0, Math.PI * 2); ctx.stroke();
        }
        const beam = ctx.createLinearGradient(sx, syy, sx + x * R * 0.4, syy - y * R * 0.4);
        beam.addColorStop(0, 'rgba(255,190,80,0.95)');
        beam.addColorStop(1, 'rgba(255,190,80,0)');
        ctx.strokeStyle = beam;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(sx, syy); ctx.lineTo(sx + x * R * 0.4, syy - y * R * 0.4); ctx.stroke();
        ctx.fillStyle = '#ffbe50';
        ctx.beginPath(); ctx.arc(sx, syy, 3.5, 0, Math.PI * 2); ctx.fill();
      }
    }

    // specular rim
    const rim = ctx.createRadialGradient(cx - R * 0.45, cyy - R * 0.55, 0, cx - R * 0.45, cyy - R * 0.55, R * 0.9);
    rim.addColorStop(0, 'rgba(255,255,255,0.07)');
    rim.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rim;
    ctx.beginPath(); ctx.arc(cx, cyy, R, 0, Math.PI * 2); ctx.fill();
  };
  raf = requestAnimationFrame(frame);

  // ---------- interaction ----------
  const local = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (opts.interactive === false) return;
    drag = { x: e.clientX, y: e.clientY, lon: cam.lon, lat: cam.lat };
    fly = null;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (drag) {
      const k = 0.35 / cam.zoom;
      cam.lon = drag.lon - (e.clientX - drag.x) * k;
      cam.lat = Math.max(-60, Math.min(60, drag.lat + (e.clientY - drag.y) * k));
      return;
    }
    const tops = frame.tops ?? [];
    const [mx, my] = local(e);
    let best = -1;
    let bd = 14 * 14;
    tops.forEach((p, i) => {
      if (!p) return;
      const dd = (p[0] - mx) ** 2 + (p[1] - my) ** 2;
      if (dd < bd) { bd = dd; best = i; }
    });
    hoverIdx = best;
    canvas.style.cursor = best >= 0 ? 'pointer' : opts.interactive === false ? 'default' : 'grab';
    if (best >= 0) {
      const n = nodes[best];
      showTip([Object.assign(document.createElement('strong'), { textContent: n.title }),
        ...n.lines.map((l) => Object.assign(document.createElement('div'), { textContent: l }))], e.clientX, e.clientY);
    } else hideTip();
  });
  const end = () => {
    drag = null;
    idleUntil = performance.now() + 2500;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => { hoverIdx = -1; hideTip(); });

  function destroy() {
    cancelAnimationFrame(raf);
    ro.disconnect();
  }

  return {
    set: setData,
    flyTo([lon, lat], zoom = cam.zoom, ms = 1800) {
      fly = { t0: performance.now(), ms: reduce ? 1 : ms, from: { ...cam }, to: { lon, lat: Math.max(-50, Math.min(50, lat)), zoom } };
    },
    destroy,
  };
}
