// GPS metric definitions and the mapping from Catapult (or similar) export
// columns to the app's short metric keys.
import { num } from './util.js';

export const METRICS = [
  { k: 'dist', label: 'Total distance', short: 'Distance', unit: 'm', dp: 0, agg: 'sum' },
  { k: 'hsr', label: 'High-speed running', short: 'HSR', unit: 'm', dp: 0, agg: 'sum' },
  { k: 'sprint', label: 'Sprint distance', short: 'Sprint', unit: 'm', dp: 0, agg: 'sum' },
  { k: 'acc', label: 'Accelerations', short: 'Accels', unit: '', dp: 0, agg: 'sum' },
  { k: 'dec', label: 'Decelerations', short: 'Decels', unit: '', dp: 0, agg: 'sum' },
  { k: 'vmax', label: 'Max speed', short: 'Max speed', unit: 'm/s', dp: 2, agg: 'max' },
  { k: 'mpm', label: 'Metres per minute', short: 'm/min', unit: '', dp: 0, agg: 'avg' },
  { k: 'pl', label: 'Player load', short: 'Load', unit: '', dp: 0, agg: 'sum' },
  { k: 'dur', label: 'Duration', short: 'Mins', unit: 'min', dp: 0, agg: 'sum' },
  { k: 'vpct', label: '% of max speed', short: '% Vmax', unit: '%', dp: 0, agg: 'max' },
];
export const MET = Object.fromEntries(METRICS.map((m) => [m.k, m]));
export const KEY_METRICS = ['dist', 'hsr', 'sprint', 'acc', 'dec', 'vmax'];

// Column headers the importer recognises for each metric, best first.
export const COLUMN_GUESS = {
  name: ['Player Name', 'Name', 'Athlete', 'Player'],
  period: ['Period Name', 'Period', 'Drill Title', 'Split Name'],
  date: ['Date', 'Session Date', 'Start Date'],
  md: ['Session Type (MD)', 'MD', 'Match Day Code', 'Session Type'],
  theme: ['Session Theme', 'Session Title', 'Activity Name', 'Session Name'],
  dur: ['Total Duration', 'Duration', 'Field Time', 'Total Time'],
  dist: ['Total Distance', 'Distance', 'Total Distance (m)', 'Distance (m)'],
  hsr: ['Total High Speed Running (Absolute)', 'High Speed Running (Absolute)', 'HSR', 'High Speed Running', 'HSR Distance'],
  sprint: ['Sprint Distance (Absolute)', 'Sprint Distance', 'Sprint Distance (m)'],
  acc: ['Acceleration B2-3 Total Efforts (Gen 2)', 'High Accelerations', 'Accelerations', 'Accels'],
  dec: ['Deceleration B2-3 Total Efforts (Gen 2)', 'High Decelerations', 'Decelerations', 'Decels'],
  vmax: ['Maximum Velocity', 'Max Velocity', 'Max Speed', 'Top Speed'],
  mpm: ['Meterage Per Minute', 'Distance Per Min', 'Distance/min', 'm/min'],
  pl: ['Total Player Load', 'Player Load', 'PlayerLoad'],
  vpct: ['Max Vel (% Max)', '% Max Velocity'],
  opponent: ['Opponent'],
  competition: ['Competition'],
  score: ['Score'],
  result: ['Result'],
};

// Goalkeeper sheet ("GK Data") – kept separate from the outfield numbers.
export const GK_METRICS = [
  { k: 'dur', label: 'Duration', short: 'Mins', unit: 'min', dp: 0, col: ['Total Duration'] },
  { k: 'dist', label: 'Total distance', short: 'Distance', unit: 'm', dp: 0, col: ['Total Distance'] },
  { k: 'dives', label: 'Dives', short: 'Dives', unit: '', dp: 0, col: ['Total Dive Count'] },
  { k: 'dload', label: 'Dive load', short: 'Dive load', unit: '', dp: 0, col: ['Total Dive Load'] },
  { k: 'divl', label: 'Dives left', short: 'Left', unit: '', dp: 0, col: ['Dive Left Count'] },
  { k: 'divc', label: 'Dives centre', short: 'Centre', unit: '', dp: 0, col: ['Dive Centre Count'] },
  { k: 'divr', label: 'Dives right', short: 'Right', unit: '', dp: 0, col: ['Dive Right Count'] },
  { k: 'jumps', label: 'Jumps', short: 'Jumps', unit: '', dp: 0, col: ['Total Jump Count (GK)'] },
  { k: 'ttf', label: 'Average time to feet', short: 'Time to feet', unit: 's', dp: 2, col: ['Average Time To Feet'] },
  { k: 'expl', label: 'Explosive efforts', short: 'Explosive', unit: '', dp: 0, col: ['Explosive Efforts (GK)'] },
  { k: 'acc', label: 'Accelerations', short: 'Accels', unit: '', dp: 0, col: ['Accelerations', 'High Accelerations'] },
  { k: 'dec', label: 'Decelerations', short: 'Decels', unit: '', dp: 0, col: ['Decelerations', 'High Decelerations'] },
];
export const GK_MET = Object.fromEntries(GK_METRICS.map((m) => [m.k, m]));

// One whole-session row per keeper (Period Name "Session"), else the first row.
export function gkTotals(headers, rows) {
  const H = headers.map((h) => String(h).trim().toLowerCase());
  const at = (names) => { for (const n of names) { const i = H.indexOf(n.toLowerCase()); if (i >= 0) return i; } return -1; };
  const iN = at(['Name', 'Player Name']), iP = at(['Period Name']), iMd = at(['Session Type (MD)']), iTh = at(['Session Theme']);
  const by = new Map();
  for (const r of rows) {
    const name = iN >= 0 ? String(r[iN] ?? '').trim() : '';
    if (!name) continue;
    const whole = iP < 0 || String(r[iP] ?? '').trim().toLowerCase() === 'session';
    if (!by.has(name) || (whole && !by.get(name).whole)) by.set(name, { r, whole });
  }
  return [...by.entries()].map(([name, { r }]) => {
    const metrics = {};
    for (const m of GK_METRICS) { const i = at(m.col); const v = i >= 0 ? num(r[i]) : null; if (v !== null) metrics[m.k] = v; }
    if (metrics.dur !== undefined && metrics.dur > 400) metrics.dur = metrics.dur / 60;
    return { name, metrics, md: iMd >= 0 ? String(r[iMd] ?? '').trim() : '', theme: iTh >= 0 ? String(r[iTh] ?? '').trim() : '' };
  });
}

export function guessColumns(headers) {
  const norm = (s) => String(s).trim().toLowerCase();
  const H = headers.map(norm);
  const out = {};
  for (const [k, cands] of Object.entries(COLUMN_GUESS)) {
    let idx = -1;
    for (const c of cands) { idx = H.indexOf(norm(c)); if (idx >= 0) break; }
    out[k] = idx;
  }
  return out;
}

// Turn the rows of one export (one day) into one total per player.
// Rows whose period is "Session" (or period number 0) are whole-session
// totals; if a player has none, their periods are combined.
export function sessionTotals(headers, rows, map = guessColumns(headers)) {
  const byPlayer = new Map();
  const isWhole = (r) => {
    const p = map.period >= 0 ? String(r[map.period] ?? '').trim().toLowerCase() : 'session';
    return p === 'session' || p === 'all' || p === 'total' || p === '';
  };
  for (const r of rows) {
    const name = map.name >= 0 ? String(r[map.name] ?? '').trim() : '';
    if (!name) continue;
    if (!byPlayer.has(name)) byPlayer.set(name, { whole: null, parts: [] });
    const e = byPlayer.get(name);
    if (isWhole(r)) e.whole = r; else e.parts.push(r);
  }
  const pick = (r, k) => (map[k] >= 0 ? num(r[map[k]]) : null);
  const metricsOf = (r) => {
    const m = {};
    for (const def of METRICS) { const v = pick(r, def.k); if (v !== null) m[def.k] = v; }
    if (m.dur !== undefined) m.dur = m.dur > 400 ? m.dur / 60 : m.dur; // seconds → minutes
    return m;
  };
  const out = [];
  for (const [name, e] of byPlayer) {
    let metrics;
    const src = e.whole || e.parts[0];
    if (e.whole) metrics = metricsOf(e.whole);
    else {
      metrics = {};
      const parts = e.parts.map(metricsOf);
      for (const def of METRICS) {
        const vals = parts.map((p) => p[def.k]).filter((v) => v !== undefined);
        if (!vals.length) continue;
        metrics[def.k] = def.agg === 'max' ? Math.max(...vals) : def.agg === 'avg' ? vals.reduce((a, b) => a + b, 0) / vals.length : vals.reduce((a, b) => a + b, 0);
      }
      if (metrics.dur && metrics.dist) metrics.mpm = metrics.dist / metrics.dur;
    }
    const txt = (k) => (map[k] >= 0 && src ? String(src[map[k]] ?? '').trim() : '');
    out.push({
      name, metrics,
      md: txt('md'), theme: txt('theme'), date: txt('date'),
      opponent: txt('opponent'), competition: txt('competition'), score: txt('score'), result: txt('result'),
    });
  }
  return out;
}
