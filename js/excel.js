// Reads Excel workbooks in the browser (SheetJS, loaded only when needed).
//
// readGpsWorkbook: the GPS data dump ("Raw GPS", "Match Data", "GK Data"),
// following the same rules as the dashboard's own sync (sync/gps_sync.py):
// same sheets, same name aliases, and the same date repair – text dates are
// US month/day/year, and real date cells were often made by Excel reading a
// US date with day and month swapped, so each row's date is checked against
// its Week number (Week 1 starts on a Monday) and its Unix start time.
//
// readTestingWorkbook: a testing workbook – one sheet per test.

const XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs';
let XLSX = null;
async function lib() { return (XLSX ||= await import(XLSX_URL)); }

export const GPS_SHEETS = { 'Raw GPS': 'gps_train', 'Match Data': 'gps_match', 'GK Data': 'gps_gk' };
const DROP_COLS = new Set(['Team']);
export const ALIASES = { 'Josef Bursik': 'Joe Bursik', 'Finley Fraser': 'Finlay Fraser' };

const pad = (n) => String(n).padStart(2, '0');
const isoOf = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const validDate = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };
const addDaysISO = (iso, n) => { const t = new Date(iso + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const mondayOf = (iso) => { const t = new Date(iso + 'T00:00:00Z'); return addDaysISO(iso, -((t.getUTCDay() + 6) % 7)); };
const LONDON = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
const unixDate = (u) => { const n = Number(u); if (!isFinite(n) || n <= 0) return null; try { return LONDON.format(new Date(n * 1000)); } catch { return null; } };

export async function openWorkbook(file) {
  const X = await lib();
  return X.read(await file.arrayBuffer(), { type: 'array', cellDates: false, cellNF: true });
}

// A sheet as rows of typed values: numbers, strings, {date:{y,m,d}} for date
// cells and {secs} for time-of-day / duration cells.
function sheetMatrix(X, ws) {
  if (!ws || !ws['!ref']) return [];
  const r = X.utils.decode_range(ws['!ref']);
  const out = [];
  for (let R = r.s.r; R <= r.e.r; R++) {
    const row = [];
    let any = false;
    for (let C = r.s.c; C <= r.e.c; C++) {
      const c = ws[X.utils.encode_cell({ r: R, c: C })];
      let v = null;
      if (c && c.v !== undefined && c.v !== null && c.v !== '') {
        if (c.t === 'n' && c.z && X.SSF.is_date(c.z)) {
          const timeOnly = !/[dy]/i.test(String(c.z).replace(/\[[^\]]*\]/g, '')) || c.v < 1;
          if (timeOnly) v = { secs: Math.round(c.v * 86400) };
          else { const p = X.SSF.parse_date_code(c.v); v = { date: { y: p.y, m: p.m, d: p.d }, secs: Math.round((c.v % 1) * 86400) }; }
        } else if (c.t === 'd') { const t = new Date(c.v); v = { date: { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate() } }; }
        else if (c.t === 'b') v = c.v ? 1 : 0;
        else v = typeof c.v === 'string' ? c.v.trim() || null : c.v;
      }
      if (v !== null) any = true;
      row.push(v);
    }
    out.push(any ? row : null);
  }
  return out;
}

function dateCandidates(raw) {
  const out = [];
  if (raw && raw.date) {
    const { y, m, d } = raw.date;
    if (validDate(y, d, m)) out.push(isoOf(y, d, m)); // swapped by Excel
    if (validDate(y, m, d)) out.push(isoOf(y, m, d));
  } else if (typeof raw === 'string') {
    const p = raw.trim().replace(/-/g, '/').split('/');
    if (p.length === 3 && p.every((x) => /^\d+$/.test(x))) {
      let [a, b, y] = p.map(Number);
      if (p[0].length === 4) { [y, a, b] = [Number(p[0]), Number(p[1]), Number(p[2])]; if (validDate(y, a, b)) out.push(isoOf(y, a, b)); return out; }
      if (y < 100) y += 2000;
      if (validDate(y, a, b)) out.push(isoOf(y, a, b)); // US first
      if (validDate(y, b, a)) out.push(isoOf(y, b, a)); // then UK
    }
  }
  return out;
}

function cleanCell(v, col) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'object') {
    if (col === 'Score' && v.date) return `${v.date.d}-${v.date.m}`; // Excel turned "1-2" into 1 Feb
    if (v.date && !('secs' in v && col === 'Total Duration')) return isoOf(v.date.y, v.date.m, v.date.d);
    if ('secs' in v) return v.secs;
    return null;
  }
  if (typeof v === 'number') return Number.isInteger(v) ? v : Math.round(v * 100) / 100;
  return v;
}

function readSheetTable(X, ws) {
  const m = sheetMatrix(X, ws);
  const hi = m.findIndex((r) => r);
  if (hi < 0) return { hdr: [], rows: [] };
  const idx = [], hdr = [];
  m[hi].forEach((h, i) => { const s = h === null ? '' : String(typeof h === 'object' ? '' : h).trim(); if (s && !/^Column\d+$/.test(s)) { idx.push(i); hdr.push(s); } });
  const rows = [];
  for (const r of m.slice(hi + 1)) {
    if (!r || r[0] === null || String(r[0]).trim() === '') continue;
    rows.push(Object.fromEntries(hdr.map((h, k) => [h, r[idx[k]] ?? null])));
  }
  const used = hdr.filter((h) => h === 'Name' || h === 'Date' || rows.some((d) => d[h] !== null && d[h] !== ''));
  return { hdr: used, rows };
}

function inferWeek1(all) {
  const c = new Map();
  for (const r of all) {
    const w = r.Week, u = r['Unix Start Time'];
    if (typeof w === 'number' && u) {
      const d = unixDate(u);
      if (d) { const k = addDaysISO(mondayOf(d), -7 * (Math.trunc(w) - 1)); c.set(k, (c.get(k) || 0) + 1); }
    }
  }
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

function resolveDate(r, week1, warn) {
  const cands = dateCandidates(r.Date);
  const ud = r['Unix Start Time'] ? unixDate(r['Unix Start Time']) : null;
  if (week1 && typeof r.Week === 'number') {
    const lo = addDaysISO(week1, 7 * (Math.trunc(r.Week) - 1)), hi = addDaysISO(lo, 6);
    for (const c of [...cands, ...(ud ? [ud] : [])]) if (c >= lo && c <= hi) return c;
  }
  if (ud) return ud;
  if (cands.length) { warn.push(`Date for ${r.Name} (week ${r.Week}) did not match its week; used ${cands[0]}`); return cands[0]; }
  warn.push(`No usable date for ${r.Name}; row skipped`);
  return null;
}

// → { docs: [{path:'gps_train/2026-11-10', data:{d, cols, rows}}], summary, warnings, found }
export async function readGpsWorkbook(file) {
  const X = await lib();
  const wb = await openWorkbook(file);
  const found = Object.keys(GPS_SHEETS).filter((s) => wb.SheetNames.includes(s));
  if (!found.length) return { docs: [], summary: {}, warnings: [], found, sheetNames: wb.SheetNames };
  const sheets = Object.fromEntries(found.map((s) => [s, readSheetTable(X, wb.Sheets[s])]));
  const week1 = inferWeek1(Object.values(sheets).flatMap((s) => s.rows));
  const warn = [], docs = [], summary = {};
  for (const name of found) {
    const coll = GPS_SHEETS[name];
    const { hdr, rows } = sheets[name];
    const cols = hdr.filter((c) => !DROP_COLS.has(c) && c !== 'Date');
    const byDay = new Map();
    for (const r of rows) {
      const d = resolveDate(r, week1, warn);
      if (!d) continue;
      const nm = String(r.Name).trim();
      const row = { ...r, Name: ALIASES[nm] || nm };
      if (!byDay.has(d)) byDay.set(d, []);
      byDay.get(d).push(cols.map((c) => cleanCell(row[c], c)));
    }
    const days = [...byDay.keys()].sort();
    for (const d of days) docs.push({ path: `${coll}/${d}`, data: { d, cols, rows: byDay.get(d) } });
    summary[name] = { rows: rows.length, days: days.length, first: days[0] || null, last: days[days.length - 1] || null };
  }
  return { docs, summary, warnings: warn, found, week1 };
}

// Testing workbook / any sheet → arrays of rows (first row = header), with
// dates as yyyy-mm-dd. One entry per sheet: {sheet, rows}.
export async function readTableWorkbook(file) {
  const X = await lib();
  const wb = await openWorkbook(file);
  return wb.SheetNames.map((s) => ({
    sheet: s,
    rows: sheetMatrix(X, wb.Sheets[s]).filter(Boolean).map((r) => r.map((v) => (v && typeof v === 'object' ? (v.date ? isoOf(v.date.y, v.date.m, v.date.d) : v.secs) : v ?? ''))),
  })).filter((t) => t.rows.length > 1);
}
