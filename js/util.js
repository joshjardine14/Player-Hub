// Small shared helpers: escaping, formatting, dates, CSV, tiny SVG charts.

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function fmt(v, dp = 0) {
  if (v === null || v === undefined || v === '' || Number.isNaN(+v)) return '–';
  return (+v).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
}

export const avg = (arr) => {
  const a = arr.filter((x) => x !== null && x !== undefined && !Number.isNaN(+x)).map(Number);
  return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
};
export const sum = (arr) => arr.reduce((s, x) => s + (+x || 0), 0);

// ---- dates (all as 'YYYY-MM-DD' strings, local time) ----
export const iso = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
export const today = () => iso(new Date());
export const parseD = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return iso(d); };
export const weekStart = (s) => { const d = parseD(s); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return iso(d); };
export const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const dayName = (s) => parseD(s).toLocaleDateString('en-GB', { weekday: 'short' });
export const nice = (s, opts = { day: 'numeric', month: 'short' }) => (s ? parseD(s).toLocaleDateString('en-GB', opts) : '–');
export const niceLong = (s) => nice(s, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

// Accepts 2026-11-16, 16/11/2026, 16/11/26, 16-11-2026
export function toISODate(v) {
  if (!v) return null;
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  return null;
}

export const slug = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

// ---- CSV ----
export function parseCSV(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ''));
}

export const num = (v) => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim().replace(/,/g, '');
  if (!s) return null;
  if (/^\d+:\d{2}(:\d{2})?$/.test(s)) { // hh:mm:ss or mm:ss → seconds
    const p = s.split(':').map(Number);
    return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1];
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

// ---- toast ----
let toastT;
export function toast(msg, bad = false) {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.className = bad ? 'toast bad' : 'toast'; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3500);
}

// ---- tiny SVG charts (values escaped; colours via CSS classes) ----

// series: [{label, v}] ; opts: {ref, unit, dp, hi}
export function barChart(series, opts = {}) {
  const W = 640, H = 200, pl = 44, pr = 10, pt = 14, pb = 30;
  const vals = series.map((s) => +s.v || 0);
  const max = Math.max(1, ...vals, opts.ref || 0) * 1.1;
  const bw = (W - pl - pr) / Math.max(1, series.length);
  const y = (v) => pt + (H - pt - pb) * (1 - v / max);
  const ticks = [0, max / 2, max].map((t) => `<line class="gl" x1="${pl}" x2="${W - pr}" y1="${y(t)}" y2="${y(t)}"/><text class="ax" x="${pl - 6}" y="${y(t) + 4}" text-anchor="end">${esc(fmt(t))}</text>`).join('');
  const bars = series.map((s, i) => {
    const x = pl + i * bw + bw * 0.18, w = bw * 0.64, v = +s.v || 0;
    const cls = s.hi ? 'bar hi' : 'bar';
    const lbl = series.length <= 16 || i % Math.ceil(series.length / 12) === 0 ? `<text class="ax" x="${x + w / 2}" y="${H - 10}" text-anchor="middle">${esc(s.label)}</text>` : '';
    return `<rect class="${cls}" x="${x}" y="${y(v)}" width="${w}" height="${Math.max(0, H - pb - y(v))}" rx="2"><title>${esc(s.label)}: ${esc(fmt(v, opts.dp || 0))} ${esc(opts.unit || '')}</title></rect>${lbl}`;
  }).join('');
  const ref = opts.ref ? `<line class="ref" x1="${pl}" x2="${W - pr}" y1="${y(opts.ref)}" y2="${y(opts.ref)}"/><text class="reft" x="${W - pr}" y="${y(opts.ref) - 4}" text-anchor="end">${esc(opts.refLabel || 'Squad avg')} ${esc(fmt(opts.ref, opts.dp || 0))}</text>` : '';
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.aria || 'Bar chart')}">${ticks}${bars}${ref}</svg>`;
}

// series: [{label, v}] ; second optional series for comparison
export function lineChart(series, opts = {}) {
  const W = 640, H = 200, pl = 44, pr = 14, pt = 14, pb = 30;
  const all = [...series.map((s) => s.v), ...(opts.compare || []).map((s) => s.v)].filter((v) => v !== null && v !== undefined).map(Number);
  if (!all.length) return '<p class="muted">No data yet.</p>';
  let lo = Math.min(...all), hi = Math.max(...all);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.15; lo -= pad; hi += pad;
  const n = Math.max(2, series.length);
  const x = (i) => pl + (W - pl - pr) * (i / (n - 1));
  const y = (v) => pt + (H - pt - pb) * (1 - (v - lo) / (hi - lo));
  const path = (ser) => ser.map((s, i) => (s.v === null || s.v === undefined ? null : `${x(i)},${y(+s.v)}`)).filter(Boolean).join(' ');
  const ticks = [lo, (lo + hi) / 2, hi].map((t) => `<line class="gl" x1="${pl}" x2="${W - pr}" y1="${y(t)}" y2="${y(t)}"/><text class="ax" x="${pl - 6}" y="${y(t) + 4}" text-anchor="end">${esc(fmt(t, opts.dp || 0))}</text>`).join('');
  const labels = series.map((s, i) => (series.length <= 10 || i % Math.ceil(series.length / 8) === 0 || i === series.length - 1 ? `<text class="ax" x="${x(i)}" y="${H - 10}" text-anchor="middle">${esc(s.label)}</text>` : '')).join('');
  const cmp = opts.compare ? `<polyline class="line cmp" points="${path(opts.compare)}"/>` : '';
  const dots = series.map((s, i) => (s.v === null || s.v === undefined ? '' : `<circle class="dot" cx="${x(i)}" cy="${y(+s.v)}" r="3.5"><title>${esc(s.label)}: ${esc(fmt(s.v, opts.dp || 0))} ${esc(opts.unit || '')}</title></circle>`)).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.aria || 'Trend chart')}">${ticks}${cmp}<polyline class="line" points="${path(series)}"/>${dots}${labels}</svg>`;
}
