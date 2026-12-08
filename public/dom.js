// Tiny DOM helpers shared by the app and the visualizations.

const SVG_NS = 'http://www.w3.org/2000/svg';

function build(el, attrs, children, isSvg) {
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') isSvg ? el.setAttribute('class', v) : (el.className = v);
    else if (k === 'style') el.setAttribute('style', v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const h = (tag, attrs = {}, ...children) => build(document.createElement(tag), attrs, children, false);
export const s = (tag, attrs = {}, ...children) => build(document.createElementNS(SVG_NS, tag), attrs, children, true);

// ---------- tooltip ----------
let tip;
export function showTip(content, x, y) {
  tip ??= document.body.appendChild(h('div', { class: 'tip', role: 'tooltip' }));
  tip.replaceChildren(...[content].flat());
  tip.hidden = false;
  const pad = 14;
  const { innerWidth: W, innerHeight: H } = window;
  const r = tip.getBoundingClientRect();
  tip.style.left = `${Math.min(W - r.width - 8, x + pad)}px`;
  tip.style.top = `${y + pad + r.height > H ? y - r.height - pad : y + pad}px`;
}
export function hideTip() {
  if (tip) tip.hidden = true;
}
/** Attach hover/focus tooltip behaviour to an element. */
export function withTip(el, contentFn) {
  el.addEventListener('pointermove', (e) => showTip(contentFn(), e.clientX, e.clientY));
  el.addEventListener('pointerleave', hideTip);
  el.addEventListener('focus', () => {
    const r = el.getBoundingClientRect();
    showTip(contentFn(), r.right, r.top);
  });
  el.addEventListener('blur', hideTip);
  return el;
}

/** Animate a number from `from` to `to` inside el. */
export function countUp(el, from, to, digits = 1, ms = 900) {
  if (from == null || from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = to.toFixed(digits);
    return;
  }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - (1 - k) ** 3;
    el.textContent = (from + (to - from) * e).toFixed(digits);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Replace an element's children, skipping null/false the way h() does. */
export function fill(el, ...children) {
  el.replaceChildren();
  return build(el, null, children, false);
}
