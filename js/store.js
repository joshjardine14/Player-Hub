// Data layer. Two interchangeable back ends with the same methods:
//   LiveStore – Supabase (real logins, row-level security)
//   DemoStore – browser localStorage with sample data, for trying the app
import { CONFIG } from '../config.js';
import { makeDemoData } from './demo.js';

export const TABLES = ['players', 'player_logins', 'staff', 'gps', 'matches', 'schedule', 'gym_programmes', 'gym_assign', 'tests', 'nutrition', 'reports'];
// Tables added in later updates: if their SQL hasn't been run yet the app still loads.
export const OPTIONAL = new Set(['gym_assign']);

// Conflict keys used when saving (must match the unique keys in schema.sql)
export const KEYS = {
  players: 'name', player_logins: 'player_id', staff: 'email', gps: 'player_id,date,kind',
  matches: 'date', schedule: 'week_start', gym_programmes: 'id', tests: 'player_id,date,test',
  nutrition: 'id', reports: 'player_id,week_start', gym_assign: 'player_id,date,programme_id',
};

const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36));

// Remove rows that share a conflict key (keeps the last), so one save
// never contains the same row twice.
export function dedupe(table, rows) {
  const keys = (KEYS[table] || 'id').split(',');
  const m = new Map();
  for (const r of rows) m.set(keys.map((k) => String(r[k] ?? '')).join('|') || uid(), r);
  return [...m.values()];
}

// ------------------------------------------------------------------ Live
class LiveStore {
  mode = 'live';
  async init() {
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
    this.sb = createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
    const { data } = await this.sb.auth.getSession();
    this.session = data.session;
    this.sb.auth.onAuthStateChange((_e, s) => { this.session = s; });
  }
  user() { return this.session?.user ? { email: this.session.user.email } : null; }
  async signIn(email, password) {
    const { error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    this.session = (await this.sb.auth.getSession()).data.session;
  }
  async signUp(email, password) {
    const { data, error } = await this.sb.auth.signUp({ email, password, options: { emailRedirectTo: location.href.split('#')[0] } });
    if (error) throw error;
    return data.session ? 'signed-in' : 'check-email';
  }
  async resetPassword(email) {
    const { error } = await this.sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split('#')[0] });
    if (error) throw error;
  }
  async updatePassword(password) { const { error } = await this.sb.auth.updateUser({ password }); if (error) throw error; }
  async signOut() { await this.sb.auth.signOut(); this.session = null; }
  async whoami() {
    const { data, error } = await this.sb.rpc('whoami');
    if (error) throw error;
    return { staff: !!data.staff, player_id: data.player_id || null };
  }
  async all(table) {
    const out = []; const page = 1000;
    for (let from = 0; ; from += page) {
      const { data, error } = await this.sb.from(table).select('*').range(from, from + page - 1);
      if (error) throw new Error(/permission denied/i.test(error.message) ? `The database refused access to “${table}”. Re-run supabase/schema.sql in the Supabase SQL Editor (it adds the access grants).` : `${table}: ${error.message}`);
      out.push(...data);
      if (data.length < page) break;
    }
    return out;
  }
  async upsert(table, rows) {
    // Rows matched on another key never send an id (so an update can't change it);
    // rows matched on id always carry one.
    if (['gps', 'tests', 'matches', 'reports', 'gym_assign'].includes(table)) rows = rows.map(({ id, ...r }) => r);
    if (['gym_programmes', 'nutrition', 'players'].includes(table)) rows = rows.map((r) => (r.id ? r : { ...r, id: uid() }));
    rows = dedupe(table, rows);
    const saved = [];
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500);
      const { data, error } = await this.sb.from(table).upsert(chunk, { onConflict: KEYS[table], defaultToNull: false }).select();
      if (error) throw new Error(`${table}: ${error.message}`);
      saved.push(...data);
    }
    return saved;
  }
  // ---- images (Supabase Storage bucket "media") ----
  mediaUrl(path) {
    if (!path) return '';
    const [p, q] = String(path).split('?');
    return `${CONFIG.supabaseUrl}/storage/v1/object/public/media/${p}${q ? '?' + q : ''}`;
  }
  async uploadMedia(path, blob, contentType) {
    const { error } = await this.sb.storage.from('media').upload(path, blob, { upsert: true, contentType: contentType || blob.type, cacheControl: '300' });
    if (error) throw new Error(/row-level|not allowed|bucket/i.test(error.message) ? 'Image upload was refused – run supabase/update-2-images-and-gym.sql in the Supabase SQL Editor.' : error.message);
    return path;
  }
  async listMedia(folder) {
    const { data, error } = await this.sb.storage.from('media').list(folder, { limit: 1000 });
    return error ? [] : data.map((f) => `${folder}/${f.name}`);
  }
  async removeMedia(path) { await this.sb.storage.from('media').remove([path]); }
  async remove(table, match) {
    let q = this.sb.from(table).delete();
    for (const [k, v] of Object.entries(match)) q = v === null ? q.is(k, null) : q.eq(k, v);
    const { error } = await q;
    if (error) throw error;
  }
}

// ------------------------------------------------------------------ Demo
const DEMO_KEY = 'player-app-demo-v1';
class DemoStore {
  mode = 'demo';
  async init() {
    try { this.db = JSON.parse(localStorage.getItem(DEMO_KEY)); } catch { this.db = null; }
    if (!this.db || !this.db.players) { this.db = makeDemoData(); this.save(); }
    this.as = JSON.parse(sessionStorage.getItem(DEMO_KEY + '-as') || 'null');
  }
  save() { try { localStorage.setItem(DEMO_KEY, JSON.stringify(this.db)); } catch { /* storage full: keep in memory */ } }
  reset() { this.db = makeDemoData(); this.save(); }
  user() { return this.as ? { email: this.as.staff ? 'staff@demo' : 'player@demo' } : null; }
  enterAs(who) { this.as = who; sessionStorage.setItem(DEMO_KEY + '-as', JSON.stringify(who)); }
  async signOut() { this.as = null; sessionStorage.removeItem(DEMO_KEY + '-as'); }
  async whoami() { return { staff: !!this.as?.staff, player_id: this.as?.player_id || null }; }
  // Mimic the security rules so demo mode shows exactly what a player would see.
  async all(table) {
    const rows = (this.db[table] || []).map((r) => ({ ...r }));
    if (this.as?.staff) return rows;
    const me = this.as?.player_id;
    if (!me) return [];
    if (['players', 'gps', 'matches', 'schedule'].includes(table)) return rows;
    if (['tests', 'nutrition', 'gym_assign'].includes(table)) return rows.filter((r) => r.player_id === me);
    if (['gym_programmes', 'reports'].includes(table)) return rows.filter((r) => r.player_id === me || r.player_id == null);
    return [];
  }
  async upsert(table, rows) {
    if (!this.as?.staff) throw new Error('Only staff can save.');
    rows = dedupe(table, rows);
    const list = (this.db[table] ||= []);
    const keys = KEYS[table].split(',');
    const keyOf = (r) => keys.map((k) => String(r[k] ?? '')).join('|');
    const index = new Map(list.map((r, i) => [keyOf(r), i]));
    const saved = [];
    for (const r0 of rows) {
      const r = { ...r0 };
      if (!r.id && table !== 'player_logins' && table !== 'staff' && table !== 'schedule') r.id = uid();
      const k = keyOf(r);
      if (index.has(k)) { const i = index.get(k); list[i] = { ...list[i], ...r, id: list[i].id ?? r.id }; saved.push(list[i]); }
      else { list.push(r); index.set(k, list.length - 1); saved.push(r); }
    }
    this.save();
    return saved;
  }
  // images kept as data URLs in the demo (browser storage only)
  mediaUrl(path) { return path ? this.db.media?.[String(path).split('?')[0]] || '' : ''; }
  async uploadMedia(path, blob) {
    if (!this.as?.staff) throw new Error('Only staff can upload.');
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
    (this.db.media ||= {})[path] = url; this.save(); return path;
  }
  async listMedia(folder) { return Object.keys(this.db.media || {}).filter((k) => k.startsWith(folder + '/')); }
  async removeMedia(path) { delete this.db.media?.[path]; this.save(); }
  async remove(table, match) {
    if (!this.as?.staff) throw new Error('Only staff can delete.');
    const list = this.db[table] || [];
    const hit = (r) => Object.entries(match).every(([k, v]) => (v === null ? r[k] == null : r[k] === v));
    const gone = list.filter(hit);
    this.db[table] = list.filter((r) => !hit(r));
    if (table === 'players') for (const p of gone) for (const t of TABLES) if (t !== 'players') this.db[t] = (this.db[t] || []).filter((r) => r.player_id !== p.id);
    if (table === 'gym_programmes') { const ids = new Set(gone.map((g) => g.id)); this.db.gym_assign = (this.db.gym_assign || []).filter((a) => !ids.has(a.programme_id)); }
    this.save();
  }
}

export const isConfigured = () => !!(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey && !CONFIG.forceDemo);
export async function createStore() {
  const s = isConfigured() ? new LiveStore() : new DemoStore();
  await s.init();
  return s;
}
export { uid };
