// Derived numbers used by both views: squad averages, weekly totals, etc.
import { METRICS, MET } from './metrics.js';
import { avg, weekStart, today, addDays } from './util.js';

export function index(cache) {
  const players = [...cache.players].sort((a, b) => (a.number ?? 999) - (b.number ?? 999) || a.name.localeCompare(b.name));
  const pById = new Map(players.map((p) => [p.id, p]));
  const all = [...cache.gps].sort((a, b) => a.date.localeCompare(b.date));
  // Goalkeeper-sheet rows are kept apart so they never mix into outfield averages.
  const gps = all.filter((g) => g.kind !== 'gk');
  const gk = all.filter((g) => g.kind === 'gk');
  const byDay = new Map(); // date|kind -> rows
  for (const g of all) { const k = `${g.date}|${g.kind}`; if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(g); }
  return { players, pById, gps, gk, byDay };
}

export const nameOf = (ix, id) => ix.pById.get(id)?.name || 'Unknown player';

// Average of each metric over a set of gps rows
export function avgMetrics(rows) {
  const out = {};
  for (const m of METRICS) out[m.k] = avg(rows.map((r) => r.metrics?.[m.k]));
  return out;
}

// Squad average for one session (same date and kind). For matches, only
// players with 60+ minutes count, so subs don't drag the average down.
export function squadAvg(ix, date, kind) {
  let rows = ix.byDay.get(`${date}|${kind}`) || [];
  if (kind === 'match') { const full = rows.filter((r) => (r.metrics?.dur || 0) >= 60); if (full.length >= 3) rows = full; }
  return avgMetrics(rows);
}

// Totals for a set of rows: sums, except max for max-type metrics.
export function totals(rows) {
  const out = { sessions: rows.length };
  for (const m of METRICS) {
    const v = rows.map((r) => r.metrics?.[m.k]).filter((x) => x !== undefined && x !== null).map(Number);
    if (!v.length) { out[m.k] = null; continue; }
    out[m.k] = m.agg === 'max' ? Math.max(...v) : m.agg === 'avg' ? avg(v) : v.reduce((a, b) => a + b, 0);
  }
  return out;
}

export function weeksOf(rows) {
  const m = new Map();
  for (const r of rows) { const w = weekStart(r.date); if (!m.has(w)) m.set(w, []); m.get(w).push(r); }
  return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
}

// Squad average of weekly totals (players with at least one session that week)
export function squadWeekAvg(ix, ws) {
  const end = addDays(ws, 7);
  const rows = ix.gps.filter((g) => g.date >= ws && g.date < end);
  const per = new Map();
  for (const r of rows) { if (!per.has(r.player_id)) per.set(r.player_id, []); per.get(r.player_id).push(r); }
  const t = [...per.values()].map(totals);
  const out = {};
  for (const m of METRICS) out[m.k] = avg(t.map((x) => x[m.k]));
  return out;
}

export function rangeRows(ix, period) {
  const t = today();
  const ws = weekStart(t);
  if (period === 'week') return ix.gps.filter((g) => g.date >= ws);
  if (period === 'lastweek') return ix.gps.filter((g) => g.date >= addDays(ws, -7) && g.date < ws);
  if (period === '28') return ix.gps.filter((g) => g.date > addDays(t, -28));
  return ix.gps;
}

export function pctDiff(a, b) {
  if (a === null || a === undefined || !b) return null;
  return ((a - b) / b) * 100;
}

export function diffBadge(a, b, label = 'vs squad') {
  const p = pctDiff(a, b);
  if (p === null) return '';
  const cls = Math.abs(p) < 5 ? 'eq' : p > 0 ? 'up' : 'dn';
  return `<span class="diff ${cls}" title="${label}">${p > 0 ? '+' : ''}${Math.round(p)}% <small>${label}</small></span>`;
}

export { MET };
