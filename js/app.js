// App shell: login, loading data, header + tabs, and routing between views.
import { CONFIG } from '../config.js';
import { createStore, TABLES, OPTIONAL } from './store.js';
import { esc, $, toast, initials } from './util.js';
import { index } from './data.js';
import { PLAYER_TABS, PLAYER_VIEWS } from './player.js';
import { STAFF_TABS, STAFF_VIEWS } from './staff.js';

const recovering = /type=recovery/.test(location.hash);
const app = $('#app');
const S = { store: null, me: null, cache: null, ix: null, mode: 'player', pid: null, tab: 'home', tabState: {} };

document.title = CONFIG.clubName || 'Player Hub';

function shell(inner) { app.innerHTML = inner; }

function avatar(p, cls = '') {
  return p?.photo ? `<img class="av ${cls}" src="${esc(S.ix.img(p.photo))}" alt="">` : `<span class="av ${cls}">${esc(initials(p?.name))}</span>`;
}

function brand() {
  const crest = (S.ix?.brand?.crest && S.ix.img(S.ix.brand.crest)) || CONFIG.logoUrl;
  return `<div class="brand">${crest ? `<img class="crest" src="${esc(crest)}" alt="">` : '<span class="crest-ph" aria-hidden="true"></span>'}<div><span class="kicker">${esc(CONFIG.clubTagline || 'Performance')}</span><h1>${esc(CONFIG.clubName || 'Player Hub')}</h1></div></div>`;
}

// ---------------------------------------------------------------- auth screens
function loginScreen(msg = '') {
  shell(`<div class="auth"><div class="authcard">${brand()}
    <form id="lf"><label>Email<input class="in" type="email" name="email" autocomplete="email" required></label>
    <label>Password<input class="in" type="password" name="password" autocomplete="current-password" minlength="8" required></label>
    <button class="btn pri big" type="submit">Log in</button>
    <div class="row between"><button class="lnk" type="button" id="su">First time? Create account</button><button class="lnk" type="button" id="fp">Forgot password</button></div>
    <p class="msg" role="status">${esc(msg)}</p></form></div></div>`);
  const f = $('#lf'); const out = (t) => { $('.msg', f).textContent = t; };
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); out('Logging in…');
    try { await S.store.signIn(f.email.value.trim(), f.password.value); await start(); } catch (err) { out(err.message || 'Could not log in.'); }
  });
  $('#su').addEventListener('click', async () => {
    if (!f.email.value || f.password.value.length < 8) { out('Enter your email and choose a password (8+ characters), then press Create account again.'); return; }
    try { const r = await S.store.signUp(f.email.value.trim(), f.password.value); if (r === 'signed-in') await start(); else out('Check your email and click the confirmation link, then log in here.'); }
    catch (err) { out(err.message); }
  });
  $('#fp').addEventListener('click', async () => {
    if (!f.email.value) { out('Type your email first.'); return; }
    try { await S.store.resetPassword(f.email.value.trim()); out('If that email has an account, a reset link is on its way.'); } catch (err) { out(err.message); }
  });
}

function recoveryScreen() {
  shell(`<div class="auth"><div class="authcard">${brand()}<form id="rf"><label>New password<input class="in" type="password" name="p" minlength="8" autocomplete="new-password" required></label><button class="btn pri big">Set password</button><p class="msg" role="status"></p></form></div></div>`);
  $('#rf').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await S.store.updatePassword(e.target.p.value); history.replaceState(null, '', location.pathname); await start(); } catch (err) { $('.msg').textContent = err.message; }
  });
}

async function demoScreen() {
  const players = (S.store.db.players || []).filter((p) => p.active !== false);
  shell(`<div class="auth"><div class="authcard wide">${brand()}
    <p class="demo-b">Demo mode</p>
    <p>This app isn’t connected to a database yet, so it’s showing <b>made-up sample data</b> stored only in this browser. Follow the README to connect it to Supabase; then real logins replace this screen.</p>
    <div class="row wrap"><button class="btn pri big" id="ds">Enter as staff</button></div>
    <div class="row wrap"><select class="in" id="dp" aria-label="Player">${players.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select><button class="btn big" id="dpg">Enter as this player</button></div>
    <p><button class="lnk" id="dr">Reset demo data</button></p></div></div>`);
  $('#ds').addEventListener('click', () => { S.store.enterAs({ staff: true }); start(); });
  $('#dpg').addEventListener('click', () => { S.store.enterAs({ player_id: $('#dp').value }); start(); });
  $('#dr').addEventListener('click', () => { if (confirm('Reset all demo data?')) { S.store.reset(); demoScreen(); } });
}

function notLinked() {
  shell(`<div class="auth"><div class="authcard">${brand()}<h2>Almost there</h2><p>You’re logged in as <b>${esc(S.store.user()?.email)}</b>, but this email isn’t linked to a player or staff member yet.</p><p>Ask a member of staff to add this email to your player profile, then reload.</p><div class="row"><button class="btn pri" id="rl">Reload</button><button class="btn" id="so">Log out</button></div></div></div>`);
  $('#rl').addEventListener('click', () => start());
  $('#so').addEventListener('click', signOut);
}

async function signOut() { await S.store.signOut(); S.cache = null; S.tabState = {}; location.hash = ''; start(); }

// ---------------------------------------------------------------- data
async function load() {
  const want = S.me.staff ? TABLES : TABLES.filter((t) => t !== 'player_logins' && t !== 'staff');
  const res = await Promise.all(want.map((t) => (OPTIONAL.has(t) ? S.store.all(t).catch(() => []) : S.store.all(t))));
  S.cache = Object.fromEntries(TABLES.map((t) => [t, []]));
  want.forEach((t, i) => { S.cache[t] = res[i]; });
  S.ix = index(S.cache);
  // Images: opponent badges + club branding live in the "media" bucket.
  const [logos, branding] = await Promise.all([S.store.listMedia('logos'), S.store.listMedia('branding')]).catch(() => [[], []]);
  const base = (p) => p.split('/').pop().replace(/\.[a-z0-9]+$/i, '');
  S.ix.img = (path) => S.store.mediaUrl(path);
  S.ix.logos = new Map(logos.map((p) => [base(p), p]));
  S.ix.brand = Object.fromEntries(branding.map((p) => [base(p), p]));
}

// The signed-in player can only ever see themself; only staff can switch.
function lockPid() { if (!S.me?.staff) S.pid = S.me?.player_id || null; }

// ---------------------------------------------------------------- main UI
function tabs() { return S.mode === 'staff' ? STAFF_TABS : PLAYER_TABS; }

function readHash() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (!h) return;
  const [mode, tab] = h.includes('/') ? h.split('/') : ['player', h];
  if (mode === 'staff' && S.me.staff) S.mode = 'staff';
  else if (mode === 'player') S.mode = 'player';
  if (tabs().some(([k]) => k === tab)) S.tab = tab;
}

function setTab(tab, mode = S.mode) {
  S.mode = mode; S.tab = tab;
  history.replaceState(null, '', `#${S.mode}/${tab}`);
  render();
  window.scrollTo({ top: 0 });
}

function header() {
  const me = S.ix.pById.get(S.pid);
  const staffBar = S.me.staff ? `<div class="modes"><button class="mode${S.mode === 'staff' ? ' on' : ''}" data-mode="staff">Staff hub</button><button class="mode${S.mode === 'player' ? ' on' : ''}" data-mode="player">Preview as player</button>${S.mode === 'player' ? `<select class="pv" id="pvsel" aria-label="Previewing player">${S.ix.players.map((p) => `<option value="${esc(p.id)}"${p.id === S.pid ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select><span class="pvnote">Only staff see this switcher</span>` : ''}</div>` : '';
  const hero = S.ix.brand?.hero ? ` style="--hero:url('${esc(S.ix.img(S.ix.brand.hero))}')"` : '';
  return `<header class="band${hero ? ' hasimg' : ''}"${hero}><div class="wrap bandin">${brand()}
    <div class="who">${S.store.mode === 'demo' ? '<span class="demo-b sm">Demo</span>' : ''}${!S.me.staff && me ? avatar(me, 'sm') : ''}<span class="em">${esc(S.me.staff ? 'Staff' : me?.name || '')}</span><button class="fsbtn" id="theme" aria-label="Switch to ${document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'} mode">${document.documentElement.dataset.theme === 'dark' ? '☀ Light' : '☾ Dark'}</button><button class="lnk light" id="so">Log out</button></div></div>
    <div class="wrap">${staffBar}<nav class="tabs" aria-label="Sections">${tabs().map(([k, l]) => `<button class="tab" data-tab="${k}"${k === S.tab ? ' aria-current="page"' : ''}>${esc(l)}</button>`).join('')}</nav></div></header>
    <main class="wrap" id="main"></main>`;
}

function ctx() {
  lockPid();
  const key = `${S.mode}:${S.tab}`;
  S.tabState[key] ||= {};
  return {
    cache: S.cache, ix: S.ix, pid: S.pid, store: S.store, state: S.tabState[key],
    rerender: renderMain,
    reload: async () => { await load(); if (!S.ix.pById.has(S.pid)) S.pid = S.ix.players[0]?.id || null; render(); },
    save: (t, rows) => S.store.upsert(t, rows),
    del: (t, match) => S.store.remove(t, match),
    viewAs: (pid) => { if (!S.me.staff) return; S.pid = pid; setTab('home', 'player'); },
  };
}

function renderMain() {
  const main = $('#main');
  const views = S.mode === 'staff' ? STAFF_VIEWS : PLAYER_VIEWS;
  if (S.mode === 'player' && !S.pid) { main.innerHTML = '<div class="empty"><p>Add players first (Staff hub → Players).</p></div>'; return; }
  try {
    const c = ctx();
    const v = views[S.tab](c);
    main.innerHTML = v.html;
    v.bind?.(main);
    // On narrow screens, scroll each week strip so today is in view.
    main.querySelectorAll('.week').forEach((w) => { const t = w.querySelector('.today'); if (t && w.scrollWidth > w.clientWidth) w.scrollLeft = t.offsetLeft - w.offsetLeft - 8; });
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="empty"><p>Something went wrong showing this page.</p><pre>${esc(e.message)}</pre></div>`;
  }
}

function render() {
  app.innerHTML = header();
  $('#so').addEventListener('click', signOut);
  $('#theme').addEventListener('click', () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('ph-theme', t); render(); });
  app.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
  app.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.mode === 'staff' ? 'overview' : 'home', b.dataset.mode)));
  $('#pvsel')?.addEventListener('change', (e) => { if (!S.me.staff) return; S.pid = e.target.value; S.tabState = Object.fromEntries(Object.entries(S.tabState).filter(([k]) => k.startsWith('staff:'))); render(); });
  const main = $('#main');
  // Shared click handling for player views: tab links, list selection, metric chips.
  main.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) {
      const target = nav.dataset.nav;
      const mode = PLAYER_VIEWS[target] && S.mode === 'player' ? 'player' : S.mode;
      if (nav.dataset.sel) (S.tabState[`${mode}:${target}`] ||= {}).sel = nav.dataset.sel;
      setTab(target, mode); return;
    }
    if (S.mode !== 'player') return;
    const st = S.tabState[`player:${S.tab}`] ||= {};
    const sel = e.target.closest('[data-sel]');
    if (sel) { st.sel = sel.dataset.sel; renderMain(); if (innerWidth < 860) $('.col', main)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const m = e.target.closest('[data-metric]');
    if (m) { st.metric = m.dataset.metric; renderMain(); }
  });
  renderMain();
}

// ---------------------------------------------------------------- boot
async function start() {
  shell('<div class="loading" role="status">Loading…</div>');
  try {
    if (!S.store) S.store = await createStore();
    if (S.store.mode === 'live' && recovering && S.store.user()) { recoveryScreen(); return; }
    if (!S.store.user()) { if (S.store.mode === 'demo') demoScreen(); else loginScreen(); return; }
    S.me = await S.store.whoami();
    if (!S.me.staff && !S.me.player_id) { notLinked(); return; }
    await load();
    S.mode = S.me.staff ? 'staff' : 'player';
    S.tab = S.me.staff ? 'overview' : 'home';
    S.pid = S.me.player_id || S.ix.players.find((p) => p.active !== false)?.id || null;
    lockPid();
    readHash();
    render();
  } catch (e) {
    console.error(e);
    shell(`<div class="auth"><div class="authcard">${brand()}<h2>Couldn’t start</h2><p>${esc(e.message || e)}</p><p class="hint">If you’ve just set the app up, check the Supabase URL and key in <code>config.js</code> and that <code>schema.sql</code> has been run.</p><button class="btn pri" onclick="location.reload()">Try again</button></div></div>`);
  }
}

window.addEventListener('hashchange', () => { if (S.cache) { readHash(); render(); } });
start();
export { toast };
