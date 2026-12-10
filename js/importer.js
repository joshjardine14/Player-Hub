// Reads the export file made by the Sport Science & Medical dashboard
// (its "Export for the standalone app" screen, file ssm-export-data-*.json)
// and turns it into rows for this app.
//
// SAFETY: this is an ALLOW-LIST. Only the collections named in READERS are
// ever read. Injury, availability, rehab, readiness, medical notes and
// anything else in the export are ignored completely.
import { guessColumns, sessionTotals } from './metrics.js';
import { toISODate, slug, addDays, num } from './util.js';

export const IMPORT_GROUPS = [
  { k: 'gps', label: 'Training GPS', from: 'gps_train' },
  { k: 'match', label: 'Match GPS & results', from: 'gps_match' },
  { k: 'library', label: 'Gym library – squad & individual programmes', from: 'gym_prog' },
  { k: 'gym', label: 'Dated gym plans (per player, by day)', from: 'gym_plans' },
  { k: 'tests', label: 'Testing (CMJ, 2km TT, ISO, body weight…)', from: 'tests' },
  { k: 'body', label: 'Skinfolds / body composition', from: 'skinfolds' },
  { k: 'nutrition', label: 'Food preferences & supplements', from: 'nut_diet, nut_supp' },
  { k: 'schedule', label: 'Weekly schedules', from: 'wk_sched' },
  { k: 'numbers', label: 'Squad numbers', from: 'squad' },
  { k: 'photos', label: 'Player photos & opponent badges', from: 'squad/photos, opp_logos + the photos file' },
];
const ALLOWED = new Set(['gps_train', 'gps_match', 'gym_plans', 'gym_prog', 'tests', 'skinfolds', 'nut_diet', 'nut_supp', 'nut_cfg', 'wk_sched', 'squad', 'opp_logos']);

// The dashboard's photo used behind its headers.
export const HERO_BLOB = 'f3fccab6d33630fd6250edd7dfab6b94';

// Reads "2. Download photos and files" → Map(id → {type, b64}). Nothing is
// uploaded from it unless the data file says it's a player photo, an
// opponent badge or the header photo (see photoPlan).
export function readFilesExport(json) {
  const list = json && (json.blobs || json.files || json.assets);
  if (!list || typeof list !== 'object') throw new Error('This is not the dashboard’s photos file (ssm-export-files-….json).');
  const entries = Array.isArray(list) ? list.map((b) => [b && (b.id || b.hash || b.key), b]) : Object.entries(list);
  const out = new Map();
  for (const [id, b] of entries) {
    if (!id || !b) continue;
    let type = '', b64 = '';
    const raw = typeof b === 'string' ? b : b.b64 || b.base64 || b.data || b.dataUrl || b.url || '';
    const m = /^data:([^;,]+);base64,(.*)$/s.exec(raw);
    if (m) { type = m[1]; b64 = m[2]; } else { b64 = raw; type = (typeof b === 'object' && (b.type || b.mime || b.contentType)) || ''; }
    if (b64) out.set(String(id), { type, b64 });
  }
  if (!out.size) throw new Error('No photos found in that file.');
  return out;
}
export function b64ToBlob(b64, type) {
  const bin = atob(b64); const a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type });
}
const IMG_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg' };
// Which blobs to upload, and where. Only images, only allow-listed ids.
export function photoPlan(parsed, files) {
  const out = [];
  const add = (id, path, kind, name) => { const f = files.get(id); if (f && IMG_EXT[f.type]) out.push({ id, path: `${path}.${IMG_EXT[f.type]}`, kind, name, type: f.type }); };
  for (const [name, id] of Object.entries(parsed.photos)) add(id, `players/${slug(name)}`, 'player', name);
  for (const [name, id] of Object.entries(parsed.logos)) add(id, `logos/${slug(name)}`, 'logo', name);
  add(HERO_BLOB, 'branding/hero', 'hero', 'Header photo');
  return out;
}

const cleanName = (n) => String(n || '').replace(/\s+/g, ' ').trim();

export function readDashboardExport(json) {
  if (!json || json.format !== 'ssm-export' || !Array.isArray(json.docs)) {
    throw new Error('This is not a dashboard export file. In the dashboard, open the "Export for the standalone app" screen and use "1. Download data".');
  }
  const coll = {};
  let ignored = 0;
  for (const d of json.docs) {
    const [c, ...rest] = String(d.path || '').split('/');
    if (!ALLOWED.has(c)) { ignored++; continue; } // never touch anything else
    (coll[c] ||= []).push({ id: rest.join('/'), data: d.data || {} });
  }
  const out = { names: new Set(), gps: [], matches: [], gym: [], library: [], librarySrcs: [], tests: [], body: [], nutrition: [], schedule: [], numbers: {}, photos: {}, logos: {}, ignored };

  // ---- Gym library: programme templates; `player` set = individual ----
  for (const { id, data } of coll.gym_prog || []) {
    if (id.startsWith('_') || !data) continue;
    out.librarySrcs.push(`dash:gym_prog/${id}`);
    if (data.deleted || !Array.isArray(data.blocks)) continue;
    const exOf = (e) => {
      const hold = e.hold ? `${e.hold}s hold` : '';
      return { n: String(e.n || '').trim(), s: e.sets || '', r: [e.reps, hold].filter(Boolean).join(' · '), l: e.load || '', note: [e.note, e.rest && `Rest ${e.rest}`].filter(Boolean).join(' · ') };
    };
    const days = data.blocks.map((b) => ({ label: b.title || data.name || 'Session', focus: data.focus || '', note: '', ex: (b.ex || []).map(exOf).filter((e) => e.n) })).filter((d) => d.ex.length);
    if (!days.length) continue;
    const player = cleanName(data.player);
    if (player) out.names.add(player);
    out.library.push({ src: `dash:gym_prog/${id}`, name: player || null, title: String(data.name || 'Programme').trim(), kind: data.kind === 'activation' ? 'activation' : 'gym', notes: data.notes || '', days });
  }

  // ---- Photos and opponent badges (ids of files in the photos export) ----
  const photoDoc = (coll.squad || []).find((d) => d.id === 'photos')?.data || {};
  for (const [n, id] of Object.entries(photoDoc)) if (/^[0-9a-f]{32}$/.test(String(id))) out.photos[cleanName(n)] = id;
  for (const { data } of coll.opp_logos || []) if (data?.name && /^[0-9a-f]{32}$/.test(String(data.id))) out.logos[String(data.name).trim()] = data.id;

  // ---- GPS (training + match): one doc per day, raw Catapult rows ----
  for (const [c, kind] of [['gps_train', 'train'], ['gps_match', 'match']]) {
    for (const { id, data } of coll[c] || []) {
      if (!Array.isArray(data.cols) || !Array.isArray(data.rows)) continue;
      const date = toISODate(data.d || id);
      if (!date) continue;
      const totals = sessionTotals(data.cols, data.rows);
      for (const t of totals) {
        const name = cleanName(t.name);
        out.names.add(name);
        out.gps.push({ name, date, kind, md: kind === 'match' ? 'MD' : t.md || null, title: kind === 'match' ? (t.opponent || 'Match') : (t.theme || 'Training'), metrics: t.metrics });
      }
      if (kind === 'match' && totals.length) {
        const t = totals[0];
        const res = String(t.result || '').trim().toUpperCase().slice(0, 1);
        const opp = String(t.opponent || 'Match');
        const venue = /\(H\)/.test(opp) ? 'Home' : /\(A\)/.test(opp) ? 'Away' : null;
        out.matches.push({ date, opponent: opp.replace(/\s*\((H|A)\)\s*$/, ''), competition: t.competition || null, venue, score: t.score || null, result: ['W', 'D', 'L'].includes(res) ? res : null });
      }
    }
  }

  // ---- Gym plans: one doc per player, days keyed by date ----
  for (const { id, data } of coll.gym_plans || []) {
    const name = cleanName(data.name);
    if (!name || !data.days) continue;
    out.names.add(name);
    const dates = Object.keys(data.days).sort();
    const days = dates.map((d) => {
      const v = data.days[d] || {};
      return { date: d, focus: v.focus || '', note: v.note || '', ex: (v.ex || []).map((e) => ({ n: e.n || '', s: e.s || '', r: e.r || '', l: e.l || '', note: e.note || '' })) };
    }).filter((d) => d.ex.length || d.note);
    if (!days.length) continue;
    out.gym.push({ src: `dash:gym_plans/${id}`, name, title: 'Gym programme', start_date: dates[0] || null, notes: '', days });
  }

  // ---- Tests: one doc per month, table with __date/__type/Name ----
  for (const { data } of coll.tests || []) {
    if (!Array.isArray(data.cols) || !Array.isArray(data.rows)) continue;
    const ci = (k) => data.cols.indexOf(k);
    const iD = ci('__date'), iT = ci('__type'), iN = ci('Name');
    if (iD < 0 || iT < 0 || iN < 0) continue;
    for (const r of data.rows) {
      const name = cleanName(r[iN]); const date = toISODate(r[iD]); const test = String(r[iT] || '').trim();
      if (!name || !date || !test) continue;
      const metrics = {};
      data.cols.forEach((c, i) => {
        if (i === iD || i === iT || i === iN || c === 'Time' || c === 'Meso') return; // 'Time' = upload time-of-day
        const v = r[i];
        if (v === null || v === undefined || v === '') return;
        const n = num(v);
        metrics[c] = n === null ? String(v) : n;
      });
      if (!Object.keys(metrics).length) continue;
      out.names.add(name);
      out.tests.push({ name, date, test, metrics });
    }
  }

  // ---- Skinfolds → body composition ----
  for (const { id, data } of coll.skinfolds || []) {
    const name = cleanName(data.n); const date = toISODate(data.d);
    if (!name || !date || !data.s) continue;
    const sites = {};
    let total = 0, count = 0;
    for (const [site, vals] of Object.entries(data.s)) {
      const v = (Array.isArray(vals) ? vals : [vals]).map(num).filter((x) => x !== null);
      if (!v.length) continue;
      const sorted = [...v].sort((a, b) => a - b);
      const med = sorted[Math.floor(sorted.length / 2)];
      sites[site] = med; total += med; count++;
    }
    if (!count) continue;
    out.names.add(name);
    out.body.push({ src: `dash:skinfolds/${id}`, name, date, kind: 'body_comp', title: 'Skinfolds', data: { sum8: +total.toFixed(1), sites, mass: num(data.mass) } });
  }

  // ---- Nutrition: preferences + supplements ----
  const prefs = (coll.nut_diet || []).find((d) => d.id === 'players')?.data?.p || {};
  for (const [n, v] of Object.entries(prefs)) {
    const name = cleanName(n);
    if (!v || (!v.dislike && !v.note)) continue;
    out.names.add(name);
    out.nutrition.push({ src: `dash:nut_diet/${slug(name)}`, name, date: null, kind: 'preferences', title: 'Food preferences', data: { dislike: v.dislike || '', note: v.note || '' } });
  }
  // Supplement names live in nut_cfg; find any {id, name} pairs in it.
  const suppNames = {};
  const walk = (o) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (typeof o.id === 'string' && (o.name || o.n || o.label)) suppNames[o.id] = o.name || o.n || o.label;
    Object.values(o).forEach(walk);
  };
  (coll.nut_cfg || []).forEach((d) => walk(d.data));
  const supp = (coll.nut_supp || []).find((d) => d.id === 'players')?.data?.p || {};
  for (const [n, v] of Object.entries(supp)) {
    const name = cleanName(n);
    const items = Object.entries(v || {}).filter(([, on]) => on).map(([k]) => suppNames[k]).filter(Boolean);
    if (!items.length) continue;
    out.names.add(name);
    out.nutrition.push({ src: `dash:nut_supp/${slug(name)}`, name, date: null, kind: 'supplements', title: 'Supplements', data: { items } });
  }

  // ---- Weekly schedule (Mon-first, 7 days) ----
  for (const { id, data } of coll.wk_sched || []) {
    const ws = toISODate(id);
    if (!ws || !Array.isArray(data.days)) continue;
    out.schedule.push({
      week_start: ws,
      days: data.days.slice(0, 7).map((d) => {
        d = d || {};
        if (d.mode === 'match') {
          const g1 = String(d.g1 || '').replace(/^GAME\s*/i, '');
          const opp = g1.replace(/^v\s+/i, '').replace(/\s*\((H|A)\)\s*$/, '').trim();
          const venue = /\(A\)/.test(g1) ? 'Away' : /\(H\)/.test(g1) ? 'Home' : '';
          const ko = String(d.g3 || '').replace(/\s*K\/?O\s*$/i, '').trim();
          return { mode: 'match', opp, venue, ko, comp: d.g2 || '', title: opp ? `v ${opp}${venue ? ` (${venue[0]})` : ''}` : 'Match', sub: [ko && `${ko} K/O`, d.g2].filter(Boolean).join(' · '), items: d.report && d.report !== 'TBC' ? [{ t: d.report, lab: 'Report time' }] : [] };
        }
        if (d.mode === 'sess') return { mode: 'session', phys: d.phys || '', int: d.int || '', vol: d.vol || '', title: d.phys || 'Training', sub: [d.int && `${d.int} intensity`, d.vol && `${d.vol} volume`].filter(Boolean).join(' · '), items: (d.items || []).map((i) => ({ t: i.t || '', lab: i.lab || '' })) };
        return { mode: 'rest', phys: d.restLab || d.phys || 'Rest', title: d.restLab || d.phys || 'Rest' };
      }),
    });
  }

  // ---- Squad numbers (keyed by surname in the dashboard) ----
  const nums = (coll.squad || []).find((d) => d.id === 'numbers')?.data || {};
  for (const [k, v] of Object.entries(nums)) if (num(v) !== null) out.numbers[k.toLowerCase()] = num(v);

  return out;
}

// Turn parsed data into database rows, creating any missing players.
// `cache` holds the current tables (to reuse ids). Returns {plan, summary}.
export function planImport(parsed, cache, groups) {
  const byName = new Map(cache.players.map((p) => [p.name.toLowerCase(), p]));
  const newPlayers = [];
  const pid = (name) => {
    const k = name.toLowerCase();
    if (!byName.has(k)) {
      const sur = name.split(' ').slice(-1)[0].toLowerCase();
      const p = { id: crypto.randomUUID ? crypto.randomUUID() : `p-${Date.now()}-${Math.random()}`, name, number: parsed.numbers[sur] ?? null, position: null, active: true };
      byName.set(k, p); newPlayers.push(p);
    }
    return byName.get(k).id;
  };
  const srcId = (table, src) => cache[table].find((r) => r.src === src)?.id;
  const plan = { players: [], gps: [], matches: [], gym_programmes: [], tests: [], nutrition: [], schedule: [], removeGym: [] };
  const on = (k) => groups.includes(k);

  if (on('library')) {
    plan.gym_programmes.push(...parsed.library.map((g) => ({ id: srcId('gym_programmes', g.src), src: g.src, player_id: g.name ? pid(g.name) : null, title: g.title, kind: g.kind, start_date: null, notes: g.notes, days: g.days, updated_at: new Date().toISOString() })));
    // programmes deleted in the dashboard → remove here too
    const live = new Set(parsed.library.map((g) => g.src));
    if (parsed.librarySrcs.length) plan.removeGym = cache.gym_programmes.filter((g) => String(g.src || '').startsWith('dash:gym_prog/') && !live.has(g.src)).map((g) => g.id);
  }

  if (on('gps')) plan.gps.push(...parsed.gps.filter((g) => g.kind === 'train').map((g) => ({ player_id: pid(g.name), date: g.date, kind: g.kind, md: g.md, title: g.title, metrics: g.metrics })));
  if (on('match')) {
    plan.gps.push(...parsed.gps.filter((g) => g.kind === 'match').map((g) => ({ player_id: pid(g.name), date: g.date, kind: g.kind, md: g.md, title: g.title, metrics: g.metrics })));
    plan.matches.push(...parsed.matches);
  }
  if (on('gym')) plan.gym_programmes.push(...parsed.gym.map((g) => ({ id: srcId('gym_programmes', g.src), src: g.src, player_id: pid(g.name), title: g.title, start_date: g.start_date, notes: g.notes, days: g.days, updated_at: new Date().toISOString() })));
  if (on('tests')) plan.tests.push(...parsed.tests.map((t) => ({ player_id: pid(t.name), date: t.date, test: t.test, metrics: t.metrics })));
  if (on('body')) plan.nutrition.push(...parsed.body.map((b) => ({ id: srcId('nutrition', b.src), src: b.src, player_id: pid(b.name), date: b.date, kind: b.kind, title: b.title, data: b.data })));
  if (on('nutrition')) plan.nutrition.push(...parsed.nutrition.map((b) => ({ id: srcId('nutrition', b.src), src: b.src, player_id: pid(b.name), date: b.date, kind: b.kind, title: b.title, data: b.data })));
  if (on('schedule')) plan.schedule.push(...parsed.schedule);
  if (on('numbers')) {
    for (const p of cache.players) {
      const sur = p.name.split(' ').slice(-1)[0].toLowerCase();
      if (parsed.numbers[sur] !== undefined && p.number !== parsed.numbers[sur]) plan.players.push({ ...p, number: parsed.numbers[sur] });
    }
  }
  plan.players.unshift(...newPlayers);
  return plan;
}

// ---- GPS CSV upload (Catapult / STATSports style) ----
// Finds the header row (the first row with a name column and a distance column).
export function readGpsCsv(rows) {
  let hi = rows.findIndex((r) => { const g = guessColumns(r); return g.name >= 0 && g.dist >= 0; });
  if (hi < 0) throw new Error('Could not find a header row with a player name and a total distance column.');
  const headers = rows[hi].map((h) => String(h).trim());
  const body = rows.slice(hi + 1).filter((r) => r.length >= Math.min(3, headers.length));
  return { headers, rows: body, map: guessColumns(headers) };
}

// ---- Testing CSV: Name, Date, Test, then any metric columns ----
export function readTestsCsv(rows) {
  const headers = rows[0].map((h) => String(h).trim());
  const low = headers.map((h) => h.toLowerCase());
  const iN = low.findIndex((h) => ['name', 'player', 'player name', 'athlete'].includes(h));
  const iD = low.findIndex((h) => ['date', 'test date'].includes(h));
  const iT = low.findIndex((h) => ['test', 'test type', 'type'].includes(h));
  if (iN < 0 || iD < 0) throw new Error('The CSV needs at least "Name" and "Date" columns (plus "Test", or choose one).');
  return rows.slice(1).map((r) => {
    const metrics = {};
    headers.forEach((h, i) => { if (i === iN || i === iD || i === iT) return; const v = r[i]; if (v === undefined || String(v).trim() === '') return; const n = num(v); metrics[h] = n === null ? String(v).trim() : n; });
    return { name: cleanName(r[iN]), date: toISODate(r[iD]), test: iT >= 0 ? String(r[iT] || '').trim() : '', metrics };
  }).filter((t) => t.name && t.date && Object.keys(t.metrics).length);
}

export { addDays };
