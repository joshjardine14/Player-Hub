// Staff hub views. Each returns { html, bind? }. All writes go through ctx.save / ctx.del.
import { esc, fmt, nice, niceLong, today, weekStart, addDays, DOW, parseCSV, toISODate, num, toast, $, $$ } from './util.js';
import { METRICS, MET, COLUMN_GUESS, sessionTotals } from './metrics.js';
import { readDashboardExport, planImport, IMPORT_GROUPS, readGpsCsv, readTestsTable, readFilesExport, photoPlan, b64ToBlob } from './importer.js';
import { totals, nameOf } from './data.js';
import { readGpsWorkbook, readTableWorkbook } from './excel.js';
import { scheduleStrip, avatar } from './player.js';

export const STAFF_TABS = [
  ['overview', 'Overview'], ['players', 'Players'], ['import', 'Import from dashboard'], ['gps', 'GPS upload'],
  ['gym', 'Gym programmes'], ['gymplan', 'Gym planner'], ['schedule', 'Schedule'], ['matches', 'Matches'], ['tests', 'Testing'],
  ['nutrition', 'Nutrition'], ['reports', 'Weekly comments'], ['access', 'Staff access'],
];

const playerOptions = (ix, sel, { squad = false, blank = false } = {}) =>
  `${blank ? '<option value="">Choose a player…</option>' : ''}${squad ? `<option value=""${!sel ? ' selected' : ''}>Whole squad</option>` : ''}${ix.players.map((p) => `<option value="${esc(p.id)}"${p.id === sel ? ' selected' : ''}>${esc(p.name)}${p.active === false ? ' (inactive)' : ''}</option>`).join('')}`;
const val = (root, sel) => $(sel, root)?.value?.trim() ?? '';
const busy = async (btn, fn) => { if (btn) { btn.disabled = true; btn.dataset.t = btn.textContent; btn.textContent = 'Saving…'; } try { await fn(); } catch (e) { console.error(e); toast(e.message || String(e), true); } finally { if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = btn.dataset.t; } } };

// ------------------------------------------------------------ Overview
export function overview(ctx) {
  const { cache, ix } = ctx;
  const lastGps = ix.gps[ix.gps.length - 1];
  const linked = new Set(cache.player_logins.map((l) => l.player_id));
  const active = ix.players.filter((p) => p.active !== false);
  const noLogin = active.filter((p) => !linked.has(p.id));
  const ws = weekStart(today());
  const hasSched = cache.schedule.some((s) => s.week_start === ws);
  return {
    html: `<section class="stats">
      <div><b>${active.length}</b><span>Active players</span></div>
      <div><b>${active.length - noLogin.length}</b><span>With app login</span></div>
      <div><b>${fmt(new Set(ix.gps.map((g) => g.date)).size)}</b><span>GPS days</span></div>
      <div><b>${cache.gym_programmes.length}</b><span>Gym programmes</span></div>
      <div><b>${cache.tests.length}</b><span>Test results</span></div>
    </section>
    <div class="grid2">
      <section class="card"><h3>To do</h3><ul class="todo">
        <li class="${lastGps ? 'ok' : ''}">Latest GPS: ${lastGps ? `<b>${esc(niceLong(lastGps.date))}</b>` : 'none yet'} – <button class="lnk" data-nav="gps">upload</button> or <button class="lnk" data-nav="import">import from dashboard</button></li>
        <li class="${hasSched ? 'ok' : ''}">This week's schedule: ${hasSched ? 'published' : '<b>not published</b>'} – <button class="lnk" data-nav="schedule">edit</button></li>
        <li class="${noLogin.length ? '' : 'ok'}">${noLogin.length ? `<b>${noLogin.length}</b> players have no login email yet` : 'Every active player has a login email'} – <button class="lnk" data-nav="players">manage</button></li>
      </ul></section>
      <section class="card"><h3>See what a player sees</h3><p class="hint">Opens the player app exactly as that player sees it.</p>
        <div class="row"><select id="pv">${playerOptions(ix, null, { blank: true })}</select><button class="btn pri" id="pvgo">Open player view</button></div></section>
    </div>
    <section class="card"><h3>This week</h3>${scheduleStrip(cache.schedule.find((s) => s.week_start === ws))}</section>`,
    bind(root) { $('#pvgo', root).addEventListener('click', () => { const id = val(root, '#pv'); if (id) ctx.viewAs(id); else toast('Choose a player first.', true); }); },
  };
}

// ------------------------------------------------------------ Players
export function players(ctx) {
  const { cache, ix } = ctx;
  const login = new Map(cache.player_logins.map((l) => [l.player_id, l.email]));
  const row = (p) => `<tr data-id="${esc(p.id)}"><td><label class="phup" title="Change photo">${avatar(ix, p, 'sm')}<input type="file" data-f="photo" accept="image/*" aria-label="Photo for ${esc(p.name)}"></label></td><td><input class="in" data-f="number" type="number" value="${esc(p.number ?? '')}" aria-label="Squad number" style="width:64px"></td>
    <td><input class="in" data-f="name" value="${esc(p.name)}" aria-label="Name"></td>
    <td><input class="in" data-f="position" value="${esc(p.position ?? '')}" aria-label="Position" style="width:80px"></td>
    <td><input class="in" data-f="email" type="email" value="${esc(login.get(p.id) || '')}" placeholder="login email" aria-label="Login email"></td>
    <td><label class="tg"><input type="checkbox" data-f="active"${p.active !== false ? ' checked' : ''}> Active</label></td>
    <td class="acts"><button class="btn sm" data-act="save">Save</button><button class="btn sm" data-act="view">View</button><button class="btn sm warn" data-act="del" aria-label="Delete ${esc(p.name)}">Delete</button></td></tr>`;
  return {
    html: `<section class="card"><div class="ch"><h3>Squad</h3><span>${ix.players.length} players</span></div>
      <p class="hint">A player logs in with the <b>login email</b> you set here. They create their own password the first time (“Create account” on the login screen). Until you add their email, they can’t see anything.</p>
      <div class="tblw"><table class="tbl edit"><thead><tr><th>Photo</th><th>No.</th><th>Name</th><th>Pos.</th><th>Login email</th><th></th><th></th></tr></thead><tbody>${ix.players.map(row).join('')}</tbody></table></div>
      <h4>Add a player</h4>
      <div class="row wrap"><input class="in" id="np-num" type="number" placeholder="No." style="width:70px" aria-label="Number"><input class="in" id="np-name" placeholder="Full name (as in your GPS export)" aria-label="Name"><input class="in" id="np-pos" placeholder="Position" style="width:100px" aria-label="Position"><input class="in" id="np-email" type="email" placeholder="Login email (optional)" aria-label="Login email"><button class="btn pri" id="np-add">Add player</button></div>
      <p class="hint">Use exactly the same spelling as your GPS and testing exports so imports match up.</p></section>`,
    bind(root) {
      $('#np-add', root).addEventListener('click', (e) => busy(e.target, async () => {
        const name = val(root, '#np-name'); if (!name) throw new Error('Enter a name.');
        if (ix.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) throw new Error('A player with that name already exists.');
        const [p] = await ctx.save('players', [{ name, number: num(val(root, '#np-num')), position: val(root, '#np-pos') || null, active: true }]);
        const email = val(root, '#np-email').toLowerCase();
        if (email) await ctx.save('player_logins', [{ player_id: p.id, email }]);
        toast(`${name} added.`); await ctx.reload();
      }));
      $$('tr[data-id]', root).forEach((tr) => {
        const id = tr.dataset.id; const p = ix.pById.get(id);
        const f = (k) => tr.querySelector(`[data-f=${k}]`);
        tr.querySelector('[data-act=save]').addEventListener('click', (e) => busy(e.target, async () => {
          const name = f('name').value.trim(); if (!name) throw new Error('Name cannot be empty.');
          await ctx.save('players', [{ id, name, number: num(f('number').value), position: f('position').value.trim() || null, active: f('active').checked }]);
          const email = f('email').value.trim().toLowerCase();
          if (email) await ctx.save('player_logins', [{ player_id: id, email }]);
          else if (login.has(id)) await ctx.del('player_logins', { player_id: id });
          toast('Saved.'); await ctx.reload();
        }));
        f('photo').addEventListener('change', async (e) => {
          const file = e.target.files[0]; if (!file) return;
          try {
            const ext = (file.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
            const path = `players/${p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.${ext}`;
            await ctx.store.uploadMedia(path, file, file.type);
            await ctx.save('players', [{ id, name: p.name, photo: `${path}?v=${Date.now()}` }]);
            toast('Photo updated.'); await ctx.reload();
          } catch (err) { toast(err.message, true); }
        });
        tr.querySelector('[data-act=view]').addEventListener('click', () => ctx.viewAs(id));
        tr.querySelector('[data-act=del]').addEventListener('click', (e) => {
          if (!confirm(`Delete ${p.name} and ALL their GPS, testing, gym and nutrition data from this app? This cannot be undone. (To just hide them, untick Active instead.)`)) return;
          busy(e.target, async () => { await ctx.del('players', { id }); toast('Deleted.'); await ctx.reload(); });
        });
      });
    },
  };
}

// ------------------------------------------------------------ Import from the dashboard
export function importer(ctx) {
  const st = ctx.state;
  const p = st.parsed;
  const counts = p && {
    gps: p.gps.filter((g) => g.kind === 'train').length, match: p.gps.filter((g) => g.kind === 'match').length + ' rows / ' + p.matches.length + ' matches', gk: p.gps.filter((g) => g.kind === 'gk').length,
    gym: p.gym.length, tests: p.tests.length, body: p.body.length, nutrition: p.nutrition.length, schedule: p.schedule.length, numbers: Object.keys(p.numbers).length,
    library: `${p.library.filter((g) => !g.name).length} squad + ${p.library.filter((g) => g.name).length} individual`,
    photos: `${Object.keys(p.photos).length} player photos, ${Object.keys(p.logos).length} badges${st.files ? '' : ' (needs the photos file too)'}`,
  };
  const known = new Set(ctx.ix.players.map((x) => x.name.toLowerCase()));
  const newNames = p ? [...p.names].filter((n) => !known.has(n.toLowerCase())).sort() : [];
  return {
    html: `<section class="card"><h3>Import from the Sport Science & Medical dashboard</h3>
      <ol class="steps"><li>In the dashboard, open the export screen (add <code>#export-standalone</code> to the end of the dashboard’s address) and press <b>1. Download data</b>.</li>
      <li>Choose that <code>ssm-export-data-….json</code> file below.</li>
      <li><b>For photos:</b> also press <b>2. Download photos</b> in the dashboard and choose that <code>ssm-export-files-….json</code> file in the second box.</li>
      <li>Tick what to bring across and press Import. Re-importing is safe – existing rows are updated, not duplicated.</li></ol>
      <div class="safe"><b>Medical data is never imported.</b> Only GPS, match GPS, gym programmes, testing, skinfolds, food preferences, supplements, schedules, squad numbers, player photos and opponent badges are read. Injuries, availability, rehab, readiness and medical notes are ignored, and no other images are uploaded.</div>
      <div class="row wrap"><label class="file btn pri">1. Choose data file<input type="file" id="imp-file" accept=".json,application/json"></label> ${st.fileName ? `<span class="muted">${esc(st.fileName)}</span>` : ''}
      <label class="file btn">2. Choose photos file (optional)<input type="file" id="imp-files" accept=".json,application/json"></label> ${st.filesName ? `<span class="muted">${esc(st.filesName)}</span>` : ''}</div>
    </section>
    <section class="card"><h3>Club crest & header photo</h3><p class="hint">Shown on the login screen and at the top of every page. The header photo is also brought across automatically from the dashboard photos file.</p>
      <div class="row wrap"><label class="file btn">Upload crest<input type="file" id="br-crest" accept="image/*"></label><label class="file btn">Upload header photo<input type="file" id="br-hero" accept="image/*"></label></div></section>
    ${p ? `<section class="card"><h3>What will be imported</h3>
      <p class="hint">${p.ignored} records in the file were skipped because they are not on the allow-list.</p>
      <div class="checks">${IMPORT_GROUPS.map((g) => `<label class="ck"><input type="checkbox" data-g="${g.k}"${(st.groups || IMPORT_GROUPS.map((x) => x.k)).includes(g.k) ? ' checked' : ''}><span><b>${esc(g.label)}</b><small>${esc(String(counts[g.k]))} found · from <code>${esc(g.from)}</code></small></span></label>`).join('')}</div>
      ${newNames.length ? `<p class="warnbox"><b>${newNames.length} new player${newNames.length === 1 ? '' : 's'} will be created:</b> ${newNames.map(esc).join(', ')}.<br><small>If any of these are the same person as an existing player with a different spelling, rename the existing player on the Players tab first so they match.</small></p>` : ''}
      <button class="btn pri" id="imp-go">Import now</button> <span id="imp-msg" class="muted" role="status"></span></section>` : ''}`,
    bind(root) {
      $('#imp-file', root).addEventListener('change', async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { st.parsed = readDashboardExport(JSON.parse(await f.text())); st.fileName = f.name; ctx.rerender(); }
        catch (err) { toast(err.message || 'Could not read that file.', true); }
      });
      $('#imp-files', root).addEventListener('change', async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { st.files = readFilesExport(JSON.parse(await f.text())); st.filesName = f.name; ctx.rerender(); }
        catch (err) { toast(err.message || 'Could not read that file.', true); }
      });
      for (const [id, name] of [['#br-crest', 'crest'], ['#br-hero', 'hero']]) {
        $(id, root).addEventListener('change', async (e) => {
          const f = e.target.files[0]; if (!f) return;
          try {
            const ext = (f.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg');
            for (const old of await ctx.store.listMedia('branding')) if (old.split('/').pop().startsWith(name + '.')) await ctx.store.removeMedia(old);
            await ctx.store.uploadMedia(`branding/${name}.${ext}`, f, f.type);
            toast(name === 'crest' ? 'Crest updated.' : 'Header photo updated.'); await ctx.reload();
          } catch (err) { toast(err.message, true); }
        });
      }
      $('#imp-go', root)?.addEventListener('click', (e) => busy(e.target, async () => {
        const groups = $$('[data-g]', root).filter((c) => c.checked).map((c) => c.dataset.g);
        st.groups = groups;
        const plan = planImport(st.parsed, ctx.cache, groups);
        const msg = $('#imp-msg', root);
        const order = ['players', 'gps', 'matches', 'gym_programmes', 'tests', 'nutrition', 'schedule'];
        const done = [];
        for (const t of order) {
          if (!plan[t].length) continue;
          msg.textContent = `Saving ${t.replace('_', ' ')} (${plan[t].length})…`;
          await ctx.save(t, plan[t]);
          done.push(`${plan[t].length} ${t.replace('_', ' ')}`);
        }
        for (const id of plan.removeGym) await ctx.del('gym_programmes', { id });
        if (plan.removeGym.length) done.push(`${plan.removeGym.length} deleted programme${plan.removeGym.length === 1 ? '' : 's'} removed`);
        if (groups.includes('photos') && st.files) {
          const ids = new Map([...ctx.cache.players, ...plan.players].map((x) => [x.name.toLowerCase(), x]));
          const items = photoPlan(st.parsed, st.files);
          const stamp = Date.now();
          const photoRows = [];
          let n = 0;
          for (const it of items) {
            msg.textContent = `Uploading images (${++n}/${items.length})…`;
            const f = st.files.get(it.id);
            await ctx.store.uploadMedia(it.path, b64ToBlob(f.b64, f.type), f.type);
            if (it.kind === 'player' && ids.has(it.name.toLowerCase())) { const pl = ids.get(it.name.toLowerCase()); photoRows.push({ id: pl.id, name: pl.name, photo: `${it.path}?v=${stamp}` }); }
          }
          if (photoRows.length) await ctx.save('players', photoRows);
          if (items.length) done.push(`${items.length} images`);
        }
        st.parsed = null; st.fileName = null; st.files = null; st.filesName = null;
        toast(done.length ? `Imported: ${done.join(', ')}.` : 'Nothing to import.');
        await ctx.reload();
      }));
    },
  };
}

// ------------------------------------------------------------ GPS upload (Excel database or CSV)
// Rows to save from the GPS workbook, limited to the chosen sheets and start date.
function xlPlanFor(ctx, xl) {
  const groups = xl.kinds.map((k) => (k === 'train' ? 'gps' : k));
  const plan = planImport(xl.parsed, ctx.cache, groups);
  if (xl.from) {
    plan.gps = plan.gps.filter((g) => g.date >= xl.from);
    plan.matches = plan.matches.filter((m) => m.date >= xl.from);
    const used = new Set(plan.gps.map((g) => g.player_id));
    plan.players = plan.players.filter((p) => used.has(p.id));
  }
  return plan;
}

export function gps(ctx) {
  const st = ctx.state;
  const up = st.upload;
  const known = new Map(ctx.ix.players.map((p) => [p.name.toLowerCase(), p]));
  let preview = [];
  if (up) {
    preview = sessionTotals(up.headers, up.rows, up.map);
  }
  const days = [...ctx.ix.byDay.keys()].sort().reverse().slice(0, 30);
  const sel = (k) => `<select class="in" data-map="${k}"><option value="-1">— none —</option>${up.headers.map((h, i) => `<option value="${i}"${up.map[k] === i ? ' selected' : ''}>${esc(h)}</option>`).join('')}</select>`;
  const dateCol = up && up.map.date >= 0 ? toISODate(up.rows[0]?.[up.map.date]) : null;
  const xl = st.xl;
  const xlPlan = xl ? xlPlanFor(ctx, xl) : null;
  const KLAB = { train: 'Training', match: 'Match', gk: 'Goalkeeper' };
  return {
    html: `<section class="card"><h3>Upload the GPS database (Excel)</h3>
      <p class="hint">Choose your <b>GPS DATABASE.xlsx</b> data dump. It reads the <b>Raw GPS</b> (training), <b>Match Data</b> and <b>GK Data</b> sheets the same way your dashboard does, including its date fixes. Days already here are updated, so you can upload the whole file every time.</p>
      <label class="file btn pri">Choose Excel file<input type="file" id="gx-file" accept=".xlsx,.xlsm,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label> ${xl ? `<span class="muted">${esc(xl.fileName)}</span>` : ''}
      ${xl ? `<div class="tblw"><table class="tbl compact"><thead><tr><th>Sheet</th><th class="n">Rows</th><th class="n">Days</th><th>From</th><th>To</th></tr></thead><tbody>
        ${Object.keys({ 'Raw GPS': 1, 'Match Data': 1, 'GK Data': 1 }).map((s) => { const v = xl.summary[s]; return `<tr><th>${esc(s)}</th>${v ? `<td class="n">${v.rows}</td><td class="n">${v.days}</td><td>${esc(v.first ? nice(v.first) : '–')}</td><td>${esc(v.last ? nice(v.last) : '–')}</td>` : '<td colspan="4" class="muted">Sheet not found</td>'}</tr>`; }).join('')}
      </tbody></table></div>
      <div class="form"><label>Import days from<input class="in" type="date" id="gx-from" value="${esc(xl.from || '')}"></label>
        <label class="ck"><input type="checkbox" data-gx="train"${xl.kinds.includes('train') ? ' checked' : ''}><span>Training</span></label>
        <label class="ck"><input type="checkbox" data-gx="match"${xl.kinds.includes('match') ? ' checked' : ''}><span>Matches &amp; results</span></label>
        <label class="ck"><input type="checkbox" data-gx="gk"${xl.kinds.includes('gk') ? ' checked' : ''}><span>Goalkeepers</span></label></div>
      <p class="hint">Leave the date empty to import everything. ${xlPlan.gps.length} player-sessions and ${xlPlan.matches.length} match results will be saved.${xlPlan.players.length ? ` <b>${xlPlan.players.length} new name(s)</b> will be added as players: ${esc(xlPlan.players.map((p) => p.name).join(', '))}.` : ''}</p>
      ${xl.warnings.length ? `<details class="map"><summary>${xl.warnings.length} date note(s)</summary><ul class="hint">${xl.warnings.slice(0, 30).map((w) => `<li>${esc(w)}</li>`).join('')}</ul></details>` : ''}
      <div class="row wrap"><button class="btn pri" id="gx-save"${xlPlan.gps.length ? '' : ' disabled'}>Import GPS</button> <button class="btn" id="gx-cancel">Cancel</button> <span class="muted" id="gx-msg"></span></div>` : ''}
    </section>
    <section class="card"><h3>Or upload a single GPS export (CSV)</h3>
      <p class="hint">Works with a Catapult OpenField CSV export (the same columns your dashboard uses), and most other GPS CSVs – you can match the columns below. Upload one day at a time.</p>
      <label class="file btn pri">Choose CSV<input type="file" id="gps-file" accept=".csv,text/csv"></label> ${up ? `<span class="muted">${esc(up.fileName)} · ${up.rows.length} rows</span>` : ''}
    </section>
    ${up ? `<section class="card"><h3>Session details</h3>
      <div class="form">
        <label>Date<input class="in" type="date" id="gps-date" value="${esc(st.date || dateCol || today())}"></label>
        <label>Type<select class="in" id="gps-kind"><option value="train"${st.kind !== 'match' ? ' selected' : ''}>Training</option><option value="match"${st.kind === 'match' ? ' selected' : ''}>Match</option></select></label>
        <label>Session code (MD)<input class="in" id="gps-md" placeholder="e.g. MD-4" value="${esc(st.md ?? preview[0]?.md ?? '')}"></label>
        <label>Title<input class="in" id="gps-title" placeholder="e.g. Training / Opponent" value="${esc(st.title ?? preview[0]?.theme ?? '')}"></label>
      </div>
      <div class="form match-only"${st.kind === 'match' ? '' : ' hidden'}>
        <label>Opponent<input class="in" id="m-opp" value="${esc(preview[0]?.opponent || '')}"></label>
        <label>Competition<input class="in" id="m-comp" value="${esc(preview[0]?.competition || '')}"></label>
        <label>Score (us-them)<input class="in" id="m-score" placeholder="2-1" value="${esc(preview[0]?.score || '')}"></label>
        <label>Result<select class="in" id="m-res"><option value="">–</option>${['W', 'D', 'L'].map((r) => `<option${preview[0]?.result?.toUpperCase().startsWith(r) ? ' selected' : ''}>${r}</option>`).join('')}</select></label>
      </div>
      <details class="map"><summary>Column matching</summary><div class="form">${['name', 'period', 'date', 'md', ...METRICS.map((m) => m.k)].map((k) => `<label>${esc(MET[k]?.label || { name: 'Player name', period: 'Period / drill', date: 'Date', md: 'Session code' }[k])}${sel(k)}</label>`).join('')}</div>
        <p class="hint">Rows where the period is “Session” are used as whole-session totals; otherwise a player’s periods are added together.</p></details>
    </section>
    <section class="card"><div class="ch"><h3>Preview</h3><span>${preview.length} players</span></div>
      <div class="tblw"><table class="tbl"><thead><tr><th>Player</th>${['dur', 'dist', 'hsr', 'sprint', 'acc', 'dec', 'vmax'].map((k) => `<th class="n">${esc(MET[k].short)}</th>`).join('')}</tr></thead><tbody>
      ${preview.map((r) => `<tr><th>${esc(r.name)} ${known.has(r.name.toLowerCase()) ? '' : '<span class="pill new">new player</span>'}</th>${['dur', 'dist', 'hsr', 'sprint', 'acc', 'dec', 'vmax'].map((k) => `<td class="n">${fmt(r.metrics[k], MET[k].dp)}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div>
      <button class="btn pri" id="gps-save">Save ${preview.length} players’ data</button> <button class="btn" id="gps-cancel">Cancel</button>
    </section>` : ''}
    <section class="card"><h3>Recent GPS days</h3>${days.length ? `<table class="tbl compact"><thead><tr><th>Date</th><th>Type</th><th class="n">Players</th><th class="n">Avg distance</th><th></th></tr></thead><tbody>
      ${days.map((k) => { const [d, kind] = k.split('|'); const rows = ctx.ix.byDay.get(k) || []; const t = totals(rows); return `<tr><th>${esc(niceLong(d))}</th><td>${KLAB[kind] || kind} ${esc(rows[0]?.md || '')}</td><td class="n">${rows.length}</td><td class="n">${fmt(t.dist / rows.length)}</td><td class="acts"><button class="btn sm warn" data-delday="${esc(k)}">Delete</button></td></tr>`; }).join('')}
      </tbody></table>` : '<p class="muted">None yet.</p>'}</section>`,
    bind(root) {
      $('#gx-file', root).addEventListener('change', async (e) => {
        const f = e.target.files[0]; if (!f) return;
        const lab = e.target.closest('label'); lab.classList.add('dis'); const t0 = lab.firstChild.textContent; lab.firstChild.textContent = 'Reading…';
        try {
          const r = await readGpsWorkbook(f);
          if (!r.found.length) throw new Error(`No "Raw GPS", "Match Data" or "GK Data" sheet in this file (found: ${(r.sheetNames || []).join(', ') || 'none'}).`);
          const parsed = readDashboardExport({ format: 'ssm-export', version: 1, docs: r.docs });
          st.xl = { fileName: f.name, parsed, summary: r.summary, warnings: r.warnings, from: '', kinds: ['train', 'match', 'gk'] };
          ctx.rerender();
        } catch (err) { console.error(err); toast(/Failed to fetch|import/i.test(err.message) && !/sheet/i.test(err.message) ? 'Could not load the Excel reader – check your internet connection and try again.' : err.message, true); }
        finally { if (lab.isConnected) { lab.classList.remove('dis'); lab.firstChild.textContent = t0; } }
      });
      if (xl) {
        const keepX = () => { xl.from = val(root, '#gx-from'); xl.kinds = $$('[data-gx]', root).filter((c) => c.checked).map((c) => c.dataset.gx); };
        $('#gx-from', root).addEventListener('change', () => { keepX(); ctx.rerender(); });
        $$('[data-gx]', root).forEach((c) => c.addEventListener('change', () => { keepX(); ctx.rerender(); }));
        $('#gx-cancel', root).addEventListener('click', () => { st.xl = null; ctx.rerender(); });
        $('#gx-save', root).addEventListener('click', (e) => busy(e.target, async () => {
          keepX();
          const plan = xlPlanFor(ctx, xl);
          if (plan.players.length && !confirm(`${plan.players.length} name(s) don’t match an existing player and will be added as new players:\n${plan.players.map((p) => p.name).join(', ')}\n\nContinue?`)) return;
          const msg = $('#gx-msg', root);
          for (const t of ['players', 'gps', 'matches']) {
            if (!plan[t].length) continue;
            msg.textContent = `Saving ${t} (${plan[t].length})…`;
            await ctx.save(t, plan[t]);
          }
          st.xl = null; toast(`Imported ${plan.gps.length} player-sessions${plan.matches.length ? ` and ${plan.matches.length} match results` : ''}.`); await ctx.reload();
        }));
      }
      $('#gps-file', root).addEventListener('change', async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { const r = readGpsCsv(parseCSV(await f.text())); st.upload = { ...r, fileName: f.name }; st.date = null; st.md = null; st.title = null; ctx.rerender(); }
        catch (err) { toast(err.message, true); }
      });
      if (up) {
        const keep = () => { st.date = val(root, '#gps-date'); st.kind = val(root, '#gps-kind'); st.md = val(root, '#gps-md'); st.title = val(root, '#gps-title'); };
        $('#gps-kind', root).addEventListener('change', () => { keep(); ctx.rerender(); });
        $$('[data-map]', root).forEach((s) => s.addEventListener('change', () => { keep(); up.map[s.dataset.map] = +s.value; ctx.rerender(); }));
        $('#gps-cancel', root).addEventListener('click', () => { st.upload = null; ctx.rerender(); });
        $('#gps-save', root).addEventListener('click', (e) => busy(e.target, async () => {
          keep();
          const date = st.date; if (!date) throw new Error('Choose the session date.');
          const kind = st.kind || 'train';
          const newP = preview.filter((r) => !known.has(r.name.toLowerCase())).map((r) => ({ name: r.name, active: true }));
          if (newP.length && !confirm(`${newP.length} name(s) don’t match an existing player and will be added as new players:\n${newP.map((p) => p.name).join(', ')}\n\nContinue?`)) return;
          if (newP.length) for (const p of await ctx.save('players', newP)) known.set(p.name.toLowerCase(), p);
          await ctx.save('gps', preview.map((r) => ({ player_id: known.get(r.name.toLowerCase()).id, date, kind, md: kind === 'match' ? 'MD' : st.md || null, title: kind === 'match' ? val(root, '#m-opp') || 'Match' : st.title || 'Training', metrics: r.metrics })));
          if (kind === 'match' && val(root, '#m-opp')) await ctx.save('matches', [{ date, opponent: val(root, '#m-opp'), competition: val(root, '#m-comp') || null, score: val(root, '#m-score') || null, result: val(root, '#m-res') || null }]);
          st.upload = null; toast(`Saved GPS for ${preview.length} players.`); await ctx.reload();
        }));
      }
      $$('[data-delday]', root).forEach((b) => b.addEventListener('click', () => {
        const [date, kind] = b.dataset.delday.split('|');
        if (!confirm(`Delete all ${kind} GPS for ${niceLong(date)}?`)) return;
        busy(b, async () => { await ctx.del('gps', { date, kind }); toast('Deleted.'); await ctx.reload(); });
      }));
    },
  };
}

// ------------------------------------------------------------ Gym programmes
export function gymStaff(ctx) {
  const st = ctx.state;
  const list = [...ctx.cache.gym_programmes].sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  const ed = st.edit;
  const exRow = (e = {}) => `<tr class="exr"><td><input class="in" data-e="n" value="${esc(e.n || '')}" placeholder="Exercise" aria-label="Exercise"></td><td><input class="in" data-e="s" value="${esc(e.s || '')}" placeholder="Sets" aria-label="Sets" style="width:60px"></td><td><input class="in" data-e="r" value="${esc(e.r || '')}" placeholder="Reps / time" aria-label="Reps" style="width:100px"></td><td><input class="in" data-e="l" value="${esc(e.l || '')}" placeholder="Load" aria-label="Load" style="width:90px"></td><td><input class="in" data-e="note" value="${esc(e.note || '')}" placeholder="Coaching note" aria-label="Note"></td><td><button class="btn sm" data-x="ex" aria-label="Remove exercise">✕</button></td></tr>`;
  const dayBox = (d = {}) => `<div class="dbox"><div class="row wrap"><label>Date <input class="in" type="date" data-d="date" value="${esc(d.date || '')}"></label><label>or label <input class="in" data-d="label" value="${esc(d.label || '')}" placeholder="e.g. Day A · Lower"></label><label>Focus <input class="in" data-d="focus" value="${esc(d.focus || '')}" placeholder="lower / upper / iso" style="width:120px"></label><button class="btn sm warn" data-x="day">Remove day</button></div>
    <table class="tbl edit"><tbody>${(d.ex?.length ? d.ex : [{}]).map(exRow).join('')}</tbody></table><button class="btn sm" data-add="ex">+ Exercise</button>
    <label class="full">Day note<input class="in" data-d="note" value="${esc(d.note || '')}"></label></div>`;
  return {
    html: ed ? `<section class="card"><div class="ch"><h3>${ed.id ? 'Edit programme' : 'New programme'}</h3><button class="lnk" id="g-back">← Back to list</button></div>
      <div class="form"><label>For<select class="in" id="g-for">${playerOptions(ctx.ix, ed.player_id, { squad: true })}</select></label>
        <label>Title<input class="in" id="g-title" value="${esc(ed.title || '')}" placeholder="e.g. In-season strength"></label>
        <label>Start date<input class="in" type="date" id="g-start" value="${esc(ed.start_date || '')}"></label></div>
      <label class="full">Notes for the player<textarea class="in" id="g-notes" rows="2">${esc(ed.notes || '')}</textarea></label>
      <div id="g-days">${(ed.days?.length ? ed.days : [{}]).map(dayBox).join('')}</div>
      <button class="btn" id="g-addday">+ Add day</button>
      <div class="row wrap end"><button class="btn pri" id="g-save">Save programme</button>${ed.id ? '<button class="btn" id="g-copy">Copy to other players…</button><button class="btn warn" id="g-del">Delete</button>' : ''}</div>
      <div id="g-copybox" hidden class="copybox"><p class="hint">Tick players to give each of them their own copy (which you can then adjust).</p><div class="checks">${ctx.ix.players.filter((p) => p.active !== false).map((p) => `<label class="ck"><input type="checkbox" value="${esc(p.id)}"><span>${esc(p.name)}</span></label>`).join('')}</div><button class="btn pri" id="g-copygo">Create copies</button></div>
    </section>`
      : `<section class="card"><div class="ch"><h3>Gym programmes</h3><button class="btn pri" id="g-new">+ New programme</button></div>
      ${list.length ? `<table class="tbl"><thead><tr><th>Programme</th><th>For</th><th class="n">Days</th><th>Updated</th><th></th></tr></thead><tbody>${list.map((g) => `<tr><th>${esc(g.title)}</th><td>${g.player_id ? esc(nameOf(ctx.ix, g.player_id)) : '<b>Whole squad</b>'}</td><td class="n">${(g.days || []).length}</td><td>${esc(g.updated_at ? nice(g.updated_at.slice(0, 10)) : '')}</td><td class="acts"><button class="btn sm" data-edit="${esc(g.id)}">Edit</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted">No programmes yet. Import them from the dashboard or create one.</p>'}</section>`,
    bind(root) {
      if (!ed) {
        $('#g-new', root).addEventListener('click', () => { st.edit = { days: [{}] }; ctx.rerender(); });
        $$('[data-edit]', root).forEach((b) => b.addEventListener('click', () => { st.edit = structuredClone(list.find((g) => g.id === b.dataset.edit)); ctx.rerender(); }));
        return;
      }
      const read = () => ({
        ...ed, player_id: val(root, '#g-for') || null, title: val(root, '#g-title'), start_date: val(root, '#g-start') || null, notes: val(root, '#g-notes'),
        days: $$('.dbox', root).map((b) => ({
          date: $('[data-d=date]', b).value || null, label: $('[data-d=label]', b).value.trim(), focus: $('[data-d=focus]', b).value.trim(), note: $('[data-d=note]', b).value.trim(),
          ex: $$('.exr', b).map((r) => Object.fromEntries(['n', 's', 'r', 'l', 'note'].map((k) => [k, $(`[data-e=${k}]`, r).value.trim()]))).filter((e) => e.n),
        })).filter((d) => d.ex.length || d.note),
      });
      root.addEventListener('click', (e) => {
        const t = e.target;
        if (t.dataset.add === 'ex') { t.previousElementSibling.querySelector('tbody').insertAdjacentHTML('beforeend', exRow()); }
        if (t.dataset.x === 'ex') t.closest('tr').remove();
        if (t.dataset.x === 'day') t.closest('.dbox').remove();
      });
      $('#g-addday', root).addEventListener('click', () => $('#g-days', root).insertAdjacentHTML('beforeend', dayBox()));
      $('#g-back', root).addEventListener('click', () => { st.edit = null; ctx.rerender(); });
      $('#g-save', root).addEventListener('click', (e) => busy(e.target, async () => {
        const g = read(); if (!g.title) throw new Error('Give the programme a title.');
        if (!g.days.length) throw new Error('Add at least one exercise.');
        g.days.sort((a, b) => (a.date && b.date ? a.date.localeCompare(b.date) : 0));
        g.updated_at = new Date().toISOString();
        await ctx.save('gym_programmes', [g]); st.edit = null; toast('Programme saved.'); await ctx.reload();
      }));
      $('#g-del', root)?.addEventListener('click', (e) => { if (confirm('Delete this programme?')) busy(e.target, async () => { await ctx.del('gym_programmes', { id: ed.id }); st.edit = null; toast('Deleted.'); await ctx.reload(); }); });
      $('#g-copy', root)?.addEventListener('click', () => { $('#g-copybox', root).hidden = false; });
      $('#g-copygo', root)?.addEventListener('click', (e) => busy(e.target, async () => {
        const ids = $$('#g-copybox input:checked', root).map((c) => c.value);
        if (!ids.length) throw new Error('Tick at least one player.');
        const g = read();
        await ctx.save('gym_programmes', ids.map((pid) => ({ ...g, id: undefined, src: null, player_id: pid, updated_at: new Date().toISOString() })));
        toast(`Created ${ids.length} cop${ids.length === 1 ? 'y' : 'ies'}.`); st.edit = null; await ctx.reload();
      }));
    },
  };
}

// ------------------------------------------------------------ Gym planner: who does which programme on which day
function gymPlanner(ctx) {
  const st = ctx.state;
  st.ws ||= weekStart(today());
  const ws = st.ws;
  const dates = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const progs = [...ctx.cache.gym_programmes].sort((a, b) => (a.kind === 'activation') - (b.kind === 'activation') || String(a.title).localeCompare(String(b.title)));
  const pById = new Map(progs.map((p) => [p.id, p]));
  const asg = (ctx.cache.gym_assign || []).filter((a) => a.date >= ws && a.date <= dates[6] && pById.has(a.programme_id));
  const cell = new Map();
  for (const a of asg) { const k = `${a.player_id}|${a.date}`; if (!cell.has(k)) cell.set(k, []); cell.get(k).push(a); }
  const players = ctx.ix.players.filter((p) => p.active !== false);
  const sch = ctx.cache.schedule.find((s) => s.week_start === ws);
  const label = (p) => `${p.title}${p.kind === 'activation' ? ' (activation)' : ''}`;
  const optsFor = (pid) => {
    const mine = progs.filter((p) => p.player_id === pid), squad = progs.filter((p) => !p.player_id);
    const grp = (lab, list) => (list.length ? `<optgroup label="${esc(lab)}">${list.map((p) => `<option value="${esc(p.id)}">${esc(label(p))}</option>`).join('')}</optgroup>` : '');
    return `<option value="">+ Add</option>${pid ? grp('Their programmes', mine) : ''}${grp('Squad programmes', squad)}`;
  };
  const chip = (a) => { const p = pById.get(a.programme_id); return `<span class="gchip${p.kind === 'activation' ? ' act' : ''}" title="${esc(label(p))}">${esc(p.title)}<button class="x" data-unasg="${esc(a.id)}" aria-label="Remove ${esc(p.title)}">×</button></span>`; };
  const total = asg.length;
  return {
    html: `<section class="card"><div class="ch"><h3>Gym planner</h3><span>${total} session${total === 1 ? '' : 's'} assigned this week</span></div>
      <p class="hint">Pick a programme for each player on each day. Players see it on their Home screen that day and in their Gym tab. Use the <b>Whole squad</b> row to give everyone the same session.</p>
      <div class="row wrap"><button class="btn" id="gp-prev">← Previous week</button><b class="wkl">w/c ${esc(niceLong(ws))}</b><button class="btn" id="gp-next">Next week →</button><button class="btn" id="gp-today">This week</button><span class="grow"></span><button class="btn" id="gp-copy">Copy previous week</button><button class="btn warn" id="gp-clear"${total ? '' : ' disabled'}>Clear week</button></div>
      ${progs.length ? `<div class="tblw gpw"><table class="tbl gplan"><thead><tr><th>Player</th>${dates.map((d, i) => { const day = sch?.days?.[i]; return `<th><span class="dn">${DOW[i]} ${esc(nice(d))}</span>${day?.md || day?.title ? `<small>${esc([day.md, day.title].filter(Boolean).join(' · '))}</small>` : ''}</th>`; }).join('')}</tr></thead><tbody>
        <tr class="squad"><th>Whole squad</th>${dates.map((d) => `<td><select class="in sm" data-squad="${d}" aria-label="Give the whole squad a programme on ${esc(nice(d))}">${optsFor(null)}</select>${asg.some((a) => a.date === d) ? `<button class="lnk sm" data-clearday="${d}">Clear day</button>` : ''}</td>`).join('')}</tr>
        ${players.map((p) => `<tr><th>${esc(p.name)}</th>${dates.map((d) => `<td>${(cell.get(`${p.id}|${d}`) || []).map(chip).join('')}<select class="in sm" data-asg="${esc(p.id)}|${d}" aria-label="Add a programme for ${esc(p.name)} on ${esc(nice(d))}">${optsFor(p.id)}</select></td>`).join('')}</tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">No gym programmes yet. Import them from the dashboard or create one under Gym programmes first.</p>'}
    </section>`,
    bind(root) {
      const go = (w) => { st.ws = w; ctx.rerender(); };
      $('#gp-prev', root).addEventListener('click', () => go(addDays(ws, -7)));
      $('#gp-next', root).addEventListener('click', () => go(addDays(ws, 7)));
      $('#gp-today', root).addEventListener('click', () => go(weekStart(today())));
      const friendly = (e) => { throw new Error(/gym_assign|relation|schema cache/i.test(e.message) ? 'The database isn’t ready for the gym planner yet – run supabase/update-3-gym-assign.sql in the Supabase SQL Editor.' : e.message); };
      const add = async (rows) => {
        const have = new Set((ctx.cache.gym_assign || []).map((a) => `${a.player_id}|${a.date}|${a.programme_id}`));
        rows = rows.filter((r) => !have.has(`${r.player_id}|${r.date}|${r.programme_id}`));
        if (!rows.length) { toast('Already assigned.'); return; }
        const saved = await ctx.save('gym_assign', rows).catch(friendly);
        (ctx.cache.gym_assign ||= []).push(...saved);
        ctx.rerender();
        return saved.length;
      };
      const drop = async (list) => {
        for (const a of list) await ctx.del('gym_assign', { id: a.id }).catch(friendly);
        const ids = new Set(list.map((a) => a.id));
        ctx.cache.gym_assign = ctx.cache.gym_assign.filter((a) => !ids.has(a.id));
        ctx.rerender();
      };
      $$('[data-asg]', root).forEach((s) => s.addEventListener('change', () => {
        if (!s.value) return;
        const [player_id, date] = s.dataset.asg.split('|');
        busy(null, () => add([{ player_id, date, programme_id: s.value }]));
      }));
      $$('[data-squad]', root).forEach((s) => s.addEventListener('change', () => {
        if (!s.value) return;
        const date = s.dataset.squad;
        busy(null, async () => { const n = await add(players.map((p) => ({ player_id: p.id, date, programme_id: s.value }))); if (n) toast(`${pById.get(s.value).title} given to ${n} player${n === 1 ? '' : 's'} on ${nice(date)}.`); });
      }));
      $$('[data-unasg]', root).forEach((b) => b.addEventListener('click', () => busy(null, () => drop(asg.filter((a) => a.id === b.dataset.unasg)))));
      $$('[data-clearday]', root).forEach((b) => b.addEventListener('click', () => { if (confirm(`Remove every gym session on ${niceLong(b.dataset.clearday)}?`)) busy(null, () => drop(asg.filter((a) => a.date === b.dataset.clearday))); }));
      $('#gp-clear', root).addEventListener('click', () => { if (confirm('Remove every gym session this week?')) busy(null, () => drop(asg)); });
      $('#gp-copy', root).addEventListener('click', () => busy(null, async () => {
        const prev = (ctx.cache.gym_assign || []).filter((a) => a.date >= addDays(ws, -7) && a.date < ws && pById.has(a.programme_id));
        if (!prev.length) throw new Error('Nothing was assigned the week before.');
        const n = await add(prev.map((a) => ({ player_id: a.player_id, date: addDays(a.date, 7), programme_id: a.programme_id })));
        if (n) toast(`Copied ${n} session${n === 1 ? '' : 's'} from last week.`);
      }));
    },
  };
}

// ------------------------------------------------------------ Schedule
// Weekly schedule editor – modelled on the dashboard's week planner:
// a card per day, a type dropdown, pick-lists and time pickers, rows you
// can reorder, sensible defaults, MD codes worked out from the match day.
const SESSION_TYPES = ['Tactical / speed', 'Activation & set pieces', 'Strength & conditioning', 'Hybrid', 'Match prep', 'Recovery', 'Top-up', 'Testing', 'Individual'];
const REST_TYPES = ['Rest and recovery', 'Day off', 'Recovery session', 'Travel'];
const LEVELS = ['', 'Low', 'Moderate', 'High'];
const ITEM_LABELS = ['Report time', 'Breakfast', 'Team meeting', 'Video analysis', 'Activation', 'Training', 'Gym', 'Recovery', 'Lunch', 'Travel', 'Depart', 'Pre-match meal', 'Kick-off', 'Pool'];
const DEFAULT_ITEMS = () => [{ t: '09:30', lab: 'Report time' }, { t: '09:30', lab: 'Breakfast' }, { t: '10:00', lab: 'Team meeting' }, { t: '10:15', lab: 'Activation' }, { t: '11:00', lab: 'Training' }, { t: '12:30', lab: 'Gym' }, { t: '13:00', lab: 'Lunch' }];
const MEALS = /breakfast|lunch|dinner|meal|snack/i;
function mdCodes(days) {
  const m = days.map((d, i) => (d.mode === 'match' ? i : -1)).filter((i) => i >= 0);
  return days.map((d, i) => {
    if (d.mode === 'match') return 'MD';
    if (d.mode === 'rest' || !m.length) return '';
    const next = m.find((x) => x > i), prev = [...m].reverse().find((x) => x < i);
    if (next !== undefined && (prev === undefined || next - i <= i - prev)) return `MD-${next - i}`;
    return prev !== undefined ? `MD+${i - prev}` : '';
  });
}
function fillDay(d, md) {
  // derive what players see (title/sub/items) from the editor fields
  const out = { ...d, items: (d.items || []).filter((x) => x.lab || x.t) };
  if (d.mode === 'match') { out.title = d.opp ? `v ${d.opp}${d.venue ? ` (${d.venue === 'Home' ? 'H' : 'A'})` : ''}` : 'Match'; out.sub = [d.ko && `${d.ko} K/O`, d.comp].filter(Boolean).join(' · '); }
  else if (d.mode === 'session') { out.title = d.phys || 'Training'; out.sub = [d.int && `${d.int} intensity`, d.vol && `${d.vol} volume`].filter(Boolean).join(' · '); }
  else { out.title = d.phys || 'Rest'; out.sub = ''; out.items = []; }
  out.md = d.mdManual ? d.md : md;
  return out;
}
const opts = (list, cur) => list.map((o) => `<option${o === cur ? ' selected' : ''} value="${esc(o)}">${esc(o || '–')}</option>`).join('');
export function schedule(ctx) {
  const st = ctx.state;
  const ws = st.week || weekStart(today());
  const cur = ctx.cache.schedule.find((s) => s.week_start === ws);
  const prev = ctx.cache.schedule.filter((s) => s.week_start < ws).sort((a, b) => b.week_start.localeCompare(a.week_start))[0];
  // editor state: work on a draft copy; older saved weeks get editor fields recovered from title/sub
  const toDraft = (src, note, dirty) => ({ week_start: ws, note: note || '', dirty, days: structuredClone(src).map((d) => {
      d = d || { mode: 'rest' };
      if (d.mode === 'session' && d.phys === undefined) { d.phys = d.title || ''; const s = d.sub || ''; d.int = (s.match(/(Low|Moderate|High) intensity/) || [])[1] || ''; d.vol = (s.match(/(Low|Moderate|High) volume/) || [])[1] || ''; }
      if (d.mode === 'match' && d.opp === undefined) { const t = String(d.title || '').replace(/^GAME\s*/i, ''); d.opp = t.replace(/^(v|vs|@)\.?\s+/i, '').replace(/\s*\((H|A)\).*$/, '').replace(/^Match$/, ''); d.venue = /\(A\)/.test(t) ? 'Away' : /\(H\)/.test(t) ? 'Home' : ''; d.ko = (String(d.sub || '').match(/(\d{1,2}[:.]\d{2}\s*(am|pm)?)/i) || [])[1] || ''; }
      if (d.mode !== 'session' && d.mode !== 'match' && d.phys === undefined) d.phys = d.title || 'Rest and recovery';
      d.items = d.items || [];
      return d;
    }) });
  if (st.draft?.week_start !== ws) st.draft = toDraft(cur?.days || Array.from({ length: 7 }, () => ({ mode: 'rest', phys: 'Rest and recovery' })), cur?.note, false);
  const D = st.draft;
  const codes = mdCodes(D.days);
  const pub = D.days.map((d, i) => fillDay(d, codes[i]));
  const dayCard = (d, i) => {
    const date = addDays(ws, i);
    const items = d.items.map((it, j) => `<div class="wsit${MEALS.test(it.lab) ? ' meal' : ''}" data-j="${j}">
        <span class="ord"><button type="button" data-a="up" aria-label="Move up"${j ? '' : ' disabled'}>▲</button><button type="button" data-a="dn" aria-label="Move down"${j < d.items.length - 1 ? '' : ' disabled'}>▼</button></span>
        <input type="time" class="wst" data-f="t" value="${esc(/^\d{1,2}:\d{2}$/.test(it.t) ? it.t.padStart(5, '0') : '')}" aria-label="Time">
        <input class="wsl" data-f="lab" list="ws-labels" value="${esc(it.lab)}" aria-label="Activity" placeholder="Activity">
        <button type="button" class="x" data-a="del" aria-label="Remove ${esc(it.lab || 'row')}">×</button></div>`).join('');
    return `<div class="wscard ws-${d.mode}${date === today() ? ' today' : ''}" data-i="${i}">
      <div class="wsch"><b>${DOW[i]}</b><small>${esc(nice(date))}</small><span class="mdt">${codes[i] && !d.mdManual ? esc(codes[i]) : esc(d.mdManual ? d.md : '')}</span></div>
      <select data-f="mode" aria-label="${DOW[i]} type"><option value="session"${d.mode === 'session' ? ' selected' : ''}>Training</option><option value="match"${d.mode === 'match' ? ' selected' : ''}>Match</option><option value="rest"${d.mode !== 'session' && d.mode !== 'match' ? ' selected' : ''}>Rest / off</option></select>
      ${d.mode === 'session' ? `<label>Session<select data-f="phys">${opts(SESSION_TYPES.includes(d.phys) || !d.phys ? SESSION_TYPES : [d.phys, ...SESSION_TYPES], d.phys)}</select></label>
        <div class="two"><label>Intensity<select data-f="int">${opts(LEVELS, d.int || '')}</select></label><label>Volume<select data-f="vol">${opts(LEVELS, d.vol || '')}</select></label></div>`
      : d.mode === 'match' ? `<label>Opponent<input data-f="opp" value="${esc(d.opp || '')}" placeholder="e.g. Barnsley"></label>
        <div class="two"><label>Venue<select data-f="venue">${opts(['', 'Home', 'Away'], d.venue || '')}</select></label><label>Kick-off<input data-f="ko" value="${esc(d.ko || '')}" placeholder="3:00pm"></label></div>`
      : `<label>Label<select data-f="phys">${opts(REST_TYPES.includes(d.phys) || !d.phys ? REST_TYPES : [d.phys, ...REST_TYPES], d.phys)}</select></label>`}
      ${d.mode !== 'rest' ? `<div class="wsits">${items}</div><button type="button" class="btn sm" data-a="add">+ Add</button>` : ''}
    </div>`;
  };
  return {
    html: `<section class="card"><div class="ch"><h3>Weekly schedule</h3>
      <div class="row"><button class="btn sm" id="s-prev" aria-label="Previous week">←</button><input class="in" type="date" id="s-week" value="${esc(ws)}" aria-label="Week"><button class="btn sm" id="s-next" aria-label="Next week">→</button></div></div>
      <p class="hint">Week commencing ${esc(niceLong(ws))} · ${cur ? (D.dirty ? '<b>Unsaved changes</b>' : 'Published – players can see it.') : '<b>Not published yet.</b>'}
        ${prev ? ` <button class="lnk" id="s-copy">Copy w/c ${esc(nice(prev.week_start))}</button>` : ''} · <button class="lnk" id="s-std">Fill a standard week</button></p>
      <datalist id="ws-labels">${ITEM_LABELS.map((l) => `<option value="${esc(l)}">`).join('')}</datalist>
      <div class="wsscroll"><div class="wsgrid">${D.days.map(dayCard).join('')}</div></div>
      <label class="full">Note to the squad<input class="in" id="s-note" value="${esc(D.note || '')}" placeholder="Optional – shows under the week"></label>
      <div class="row end">${cur ? '<button class="btn warn" id="s-del">Unpublish</button>' : ''}<button class="btn pri" id="s-save">${cur ? 'Save changes' : 'Publish week'}</button></div></section>
      <section class="card"><h3>What players see</h3><div id="s-prev-strip">${scheduleStrip({ week_start: ws, days: pub, note: D.note })}</div></section>`,
    bind(root) {
      const touch = (full) => { D.dirty = true; if (full) ctx.rerender(); else { const c2 = mdCodes(D.days); $('#s-prev-strip', root).innerHTML = scheduleStrip({ week_start: ws, days: D.days.map((d, i) => fillDay(d, c2[i])), note: D.note }); } };
      const go = (w) => { if (D.dirty && !confirm('Discard unsaved changes to this week?')) return; st.week = weekStart(w); st.draft = null; ctx.rerender(); };
      $('#s-prev', root).addEventListener('click', () => go(addDays(ws, -7)));
      $('#s-next', root).addEventListener('click', () => go(addDays(ws, 7)));
      $('#s-week', root).addEventListener('change', (e) => e.target.value && go(e.target.value));
      $('#s-copy', root)?.addEventListener('click', () => { st.draft = toDraft(prev.days, prev.note, true); ctx.rerender(); });
      $('#s-std', root).addEventListener('click', () => { const days = Array.from({ length: 7 }, (_, i) => (i === 5 ? { mode: 'match', opp: '', venue: '', ko: '3:00pm', items: [{ t: '13:30', lab: 'Report time' }] } : i === 6 ? { mode: 'rest', phys: 'Day off', items: [] } : i === 2 ? { mode: 'rest', phys: 'Rest and recovery', items: [] } : { mode: 'session', phys: i === 4 ? 'Activation & set pieces' : i === 3 ? 'Tactical / speed' : 'Strength & conditioning', int: i === 4 ? 'Low' : 'High', vol: i === 4 ? 'Low' : 'Moderate', items: DEFAULT_ITEMS() })); D.days = days; touch(true); });
      $('#s-note', root).addEventListener('input', (e) => { D.note = e.target.value; touch(false); });
      $$('.wscard', root).forEach((card) => {
        const d = D.days[+card.dataset.i];
        card.addEventListener('change', (e) => {
          const f = e.target.dataset.f; if (!f) return;
          if (f === 'mode') {
            d.mode = e.target.value;
            if (d.mode === 'session') { if (!d.items?.length) d.items = DEFAULT_ITEMS(); if (!SESSION_TYPES.includes(d.phys)) d.phys = SESSION_TYPES[0]; d.int ||= 'Moderate'; d.vol ||= 'Moderate'; }
            else if (d.mode === 'match') { d.items = d.items?.length && d.items.some((x) => /report/i.test(x.lab)) ? d.items.filter((x) => /report|meal|depart|kick/i.test(x.lab)) : [{ t: '13:30', lab: 'Report time' }]; d.ko ||= '3:00pm'; }
            else { d.phys = REST_TYPES[0]; }
            touch(true); return;
          }
          const row = e.target.closest('.wsit');
          if (row) { d.items[+row.dataset.j][f] = e.target.value; if (f === 'lab') row.classList.toggle('meal', MEALS.test(e.target.value)); touch(false); return; }
          d[f] = e.target.value; touch(false);
        });
        card.addEventListener('input', (e) => { const f = e.target.dataset.f; if (!f || e.target.tagName === 'SELECT') return; const row = e.target.closest('.wsit'); if (row) d.items[+row.dataset.j][f] = e.target.value; else d[f] = e.target.value; touch(false); });
        card.addEventListener('click', (e) => {
          const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
          if (a === 'add') { const last = d.items[d.items.length - 1]; d.items.push({ t: last?.t || '', lab: '' }); touch(true); setTimeout(() => { const c = $(`.wscard[data-i="${card.dataset.i}"] .wsit:last-child .wsl`, root.ownerDocument); c?.focus(); }, 0); return; }
          const j = +e.target.closest('.wsit').dataset.j;
          if (a === 'del') d.items.splice(j, 1);
          if (a === 'up' && j > 0) [d.items[j - 1], d.items[j]] = [d.items[j], d.items[j - 1]];
          if (a === 'dn' && j < d.items.length - 1) [d.items[j + 1], d.items[j]] = [d.items[j], d.items[j + 1]];
          touch(true);
        });
      });
      $('#s-save', root).addEventListener('click', (e) => busy(e.target, async () => {
        const c2 = mdCodes(D.days);
        await ctx.save('schedule', [{ week_start: ws, days: D.days.map((d, i) => fillDay(d, c2[i])), note: D.note || null }]);
        st.draft = null; toast('Schedule published – players can see it.'); await ctx.reload();
      }));
      $('#s-del', root)?.addEventListener('click', (e) => { if (confirm('Unpublish this week? Players will no longer see it.')) busy(e.target, async () => { await ctx.del('schedule', { week_start: ws }); st.draft = null; toast('Unpublished.'); await ctx.reload(); }); });
    },
  };
}

// ------------------------------------------------------------ Matches
export function matchesStaff(ctx) {
  const list = [...ctx.cache.matches].sort((a, b) => b.date.localeCompare(a.date));
  const row = (m = {}) => `<tr data-id="${esc(m.id || '')}"><td><input class="in" type="date" data-f="date" value="${esc(m.date || '')}" aria-label="Date"></td><td><input class="in" data-f="opponent" value="${esc(m.opponent || '')}" placeholder="Opponent" aria-label="Opponent"></td><td><input class="in" data-f="competition" value="${esc(m.competition || '')}" placeholder="Competition" aria-label="Competition"></td>
    <td><select class="in" data-f="venue" aria-label="Venue"><option value="">–</option>${['Home', 'Away', 'Neutral'].map((v) => `<option${m.venue === v ? ' selected' : ''}>${v}</option>`).join('')}</select></td><td><input class="in" data-f="score" value="${esc(m.score || '')}" placeholder="2-1" style="width:70px" aria-label="Score"></td>
    <td><select class="in" data-f="result" aria-label="Result"><option value="">–</option>${['W', 'D', 'L'].map((v) => `<option${m.result === v ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
    <td class="acts"><button class="btn sm${m.id ? '' : ' pri'}" data-act="save">${m.id ? 'Save' : 'Add'}</button>${m.id ? '<button class="btn sm warn" data-act="del">Delete</button>' : ''}</td></tr>`;
  return {
    html: `<section class="card"><h3>Matches</h3><p class="hint">Match GPS is added from the GPS upload or dashboard import; use this to fix or add results.</p>
      <div class="tblw"><table class="tbl edit"><thead><tr><th>Date</th><th>Opponent</th><th>Competition</th><th>Venue</th><th>Score</th><th>Result</th><th></th></tr></thead><tbody>${row()}${list.map(row).join('')}</tbody></table></div></section>`,
    bind(root) {
      $$('tr[data-id]', root).forEach((tr) => {
        const f = (k) => tr.querySelector(`[data-f=${k}]`).value.trim();
        tr.querySelector('[data-act=save]').addEventListener('click', (e) => busy(e.target, async () => {
          if (!f('date') || !f('opponent')) throw new Error('Date and opponent are needed.');
          await ctx.save('matches', [{ date: f('date'), opponent: f('opponent'), competition: f('competition') || null, venue: f('venue') || null, score: f('score') || null, result: f('result') || null }]);
          if (tr.dataset.id) { const old = list.find((m) => m.id === tr.dataset.id); if (old && old.date !== f('date')) await ctx.del('matches', { id: old.id }); }
          toast('Saved.'); await ctx.reload();
        }));
        tr.querySelector('[data-act=del]')?.addEventListener('click', (e) => { if (confirm('Delete this match result? (GPS data stays.)')) busy(e.target, async () => { await ctx.del('matches', { id: tr.dataset.id }); await ctx.reload(); }); });
      });
    },
  };
}

// ------------------------------------------------------------ Testing
export function testsStaff(ctx) {
  const st = ctx.state;
  const recent = [...ctx.cache.tests].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60);
  const testNames = [...new Set(ctx.cache.tests.map((t) => t.test))].sort();
  const byName = new Map(ctx.ix.players.map((p) => [p.name.toLowerCase(), p.id]));
  const tp = st.tparsed;
  const tRows = tp ? tp.rows.map((r) => ({ ...r, test: r.test || st.tname || '' })) : [];
  const tpOk = tRows.filter((r) => byName.has(r.name.toLowerCase()));
  const tpMiss = [...new Set(tRows.filter((r) => !byName.has(r.name.toLowerCase())).map((r) => r.name))];
  const tpTests = [...tpOk.reduce((m, r) => m.set(r.test, [...(m.get(r.test) || []), r]), new Map())];
  return {
    html: `<section class="card"><h3>Add a result</h3>
      <div class="form"><label>Player<select class="in" id="t-p">${playerOptions(ctx.ix, st.p, { blank: true })}</select></label><label>Date<input class="in" type="date" id="t-d" value="${esc(today())}"></label>
        <label>Test<input class="in" id="t-t" list="t-names" placeholder="e.g. CMJ"><datalist id="t-names">${testNames.map((n) => `<option value="${esc(n)}">`).join('')}</datalist></label></div>
      <label class="full">Results – one per line as <code>Measure = value</code><textarea class="in" id="t-m" rows="3" placeholder="Jump Height (cm) = 41.2&#10;RSI-modified = 0.62"></textarea></label>
      <button class="btn pri" id="t-add">Save result</button></section>
    <section class="card"><h3>Upload testing data (CSV or Excel)</h3><p class="hint">Upload a CSV, or your testing database workbook (one sheet per test – the sheet name is used as the test name). It needs a <code>Name</code> and a <code>Date</code> column; a <code>Test</code> column is used if there is one, and every other column becomes a result. VALD exports work as they are. Results already saved for the same player, date and test are updated.</p>
      <div class="row wrap"><input class="in" id="t-csvname" placeholder="Test name (CSV without a Test column)" value="${esc(st.tname || '')}"><label class="file btn pri">Choose file<input type="file" id="t-csv" accept=".csv,text/csv,.xlsx,.xlsm,.xls"></label></div>
      ${tp ? `<p class="muted">${esc(tp.fileName)}</p>
        <div class="tblw"><table class="tbl compact"><thead><tr><th>Test</th><th class="n">Results</th><th class="n">Players</th><th>Dates</th></tr></thead><tbody>
        ${tpTests.map(([t, rs]) => { const ds = rs.map((r) => r.date).sort(); return `<tr><th>${esc(t || '— no test name —')}</th><td class="n">${rs.length}</td><td class="n">${new Set(rs.map((r) => r.name)).size}</td><td>${esc(nice(ds[0]))}${ds[0] !== ds[ds.length - 1] ? ` – ${esc(nice(ds[ds.length - 1]))}` : ''}</td></tr>`; }).join('')}
        </tbody></table></div>
        ${tp.errors.length ? `<p class="hint warn">Skipped: ${esc(tp.errors.join(' · '))}</p>` : ''}
        ${tpMiss.length ? `<p class="hint">Not in the squad (skipped): ${esc(tpMiss.join(', '))}</p>` : ''}
        ${tpOk.some((r) => !r.test) ? '<p class="hint warn">Some rows have no test name – type one above before saving.</p>' : ''}
        <div class="row wrap"><button class="btn pri" id="t-save"${tpOk.length ? '' : ' disabled'}>Save ${tpOk.length} results</button> <button class="btn" id="t-cancel">Cancel</button></div>` : ''}
    </section>
    <section class="card"><h3>Recent results</h3>${recent.length ? `<div class="tblw"><table class="tbl compact"><thead><tr><th>Date</th><th>Player</th><th>Test</th><th>Results</th><th></th></tr></thead><tbody>${recent.map((t) => `<tr><td>${esc(nice(t.date))}</td><th>${esc(nameOf(ctx.ix, t.player_id))}</th><td>${esc(t.test)}</td><td class="wrapcell">${Object.entries(t.metrics).slice(0, 4).map(([k, v]) => `${esc(k)}: <b>${esc(typeof v === 'number' ? fmt(v, v % 1 ? 2 : 0) : v)}</b>`).join(' · ')}</td><td class="acts"><button class="btn sm warn" data-del="${esc(t.id)}">Delete</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">None yet.</p>'}</section>`,
    bind(root) {
      $('#t-add', root).addEventListener('click', (e) => busy(e.target, async () => {
        const pid = val(root, '#t-p'), date = val(root, '#t-d'), test = val(root, '#t-t');
        if (!pid || !date || !test) throw new Error('Choose player, date and test.');
        const metrics = {};
        val(root, '#t-m').split('\n').forEach((l) => { const i = l.indexOf('='); if (i > 0) { const k = l.slice(0, i).trim(); const v = l.slice(i + 1).trim(); if (k && v) metrics[k] = num(v) ?? v; } });
        if (!Object.keys(metrics).length) throw new Error('Add at least one "Measure = value" line.');
        st.p = pid;
        await ctx.save('tests', [{ player_id: pid, date, test, metrics }]); toast('Saved.'); await ctx.reload();
      }));
      $('#t-csvname', root).addEventListener('change', () => { st.tname = val(root, '#t-csvname'); if (tp) ctx.rerender(); });
      $('#t-csv', root).addEventListener('change', (e) => {
        const f = e.target.files[0]; if (!f) return;
        st.tname = val(root, '#t-csvname');
        busy(null, async () => {
          const rows = [], errors = [];
          if (/\.(xlsx|xlsm|xls)$/i.test(f.name)) {
            for (const t of await readTableWorkbook(f)) {
              try { rows.push(...readTestsTable(t.rows, t.sheet.trim())); } catch (err) { errors.push(`${t.sheet} (${err.message.replace(/^“[^”]*”: /, '')})`); }
            }
          } else rows.push(...readTestsTable(parseCSV(await f.text()), ''));
          if (!rows.length) throw new Error(errors.length ? `Nothing could be read: ${errors.join(' · ')}` : 'No results found in this file.');
          st.tparsed = { fileName: f.name, rows, errors }; ctx.rerender();
        });
      });
      $('#t-cancel', root)?.addEventListener('click', () => { st.tparsed = null; ctx.rerender(); });
      $('#t-save', root)?.addEventListener('click', (e) => busy(e.target, async () => {
        st.tname = val(root, '#t-csvname');
        const ok = tp.rows.map((r) => ({ ...r, test: r.test || st.tname })).filter((r) => byName.has(r.name.toLowerCase()) && r.test);
        if (!ok.length) throw new Error('No rows with a test name. Type the test name first.');
        await ctx.save('tests', ok.map((r) => ({ player_id: byName.get(r.name.toLowerCase()), date: r.date, test: r.test, metrics: r.metrics })));
        st.tparsed = null; toast(`Saved ${ok.length} results.`); await ctx.reload();
      }));
      $$('[data-del]', root).forEach((b) => b.addEventListener('click', () => busy(b, async () => { await ctx.del('tests', { id: b.dataset.del }); await ctx.reload(); })));
    },
  };
}

// ------------------------------------------------------------ Nutrition
export function nutritionStaff(ctx) {
  const st = ctx.state;
  const pid = st.p || ctx.ix.players[0]?.id;
  const items = ctx.cache.nutrition.filter((n) => n.player_id === pid).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const KINDS = { plan: 'Plan / targets', supplements: 'Supplements', preferences: 'Food preferences', body_comp: 'Body composition', note: 'Note' };
  const desc = (n) => n.kind === 'supplements' ? (n.data?.items || []).join(', ') : n.kind === 'body_comp' ? `Skinfolds ${fmt(n.data?.sum8, 1)} mm${n.data?.mass ? ` · ${fmt(n.data.mass, 1)} kg` : ''}` : n.kind === 'preferences' ? [n.data?.dislike && `Dislikes: ${n.data.dislike}`, n.data?.note].filter(Boolean).join(' · ') : n.data?.text || '';
  return {
    html: `<section class="card"><div class="ch"><h3>Nutrition</h3><select class="in" id="n-p" aria-label="Player">${playerOptions(ctx.ix, pid)}</select></div>
      ${items.length ? `<table class="tbl compact"><thead><tr><th>Type</th><th>Date</th><th>Details</th><th></th></tr></thead><tbody>${items.map((n) => `<tr><th>${esc(KINDS[n.kind] || n.kind)}</th><td>${esc(n.date ? nice(n.date) : '–')}</td><td class="wrapcell">${esc(desc(n)).slice(0, 220)}</td><td class="acts"><button class="btn sm warn" data-del="${esc(n.id)}">Delete</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Nothing yet for this player.</p>'}
    </section>
    <section class="card"><h3>Add for ${esc(nameOf(ctx.ix, pid))}</h3>
      <div class="form"><label>Type<select class="in" id="n-k">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}"${st.k === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label><label>Date<input class="in" type="date" id="n-d" value="${esc(today())}"></label><label>Title<input class="in" id="n-t" placeholder="optional"></label></div>
      <div class="nk" data-for="plan note"><label class="full">Text<textarea class="in" id="n-text" rows="4" placeholder="Targets, meal plan, advice…"></textarea></label></div>
      <div class="nk" data-for="supplements"><label class="full">Supplements – one per line<textarea class="in" id="n-items" rows="3" placeholder="Creatine 5 g daily"></textarea></label></div>
      <div class="nk" data-for="preferences"><div class="form"><label>Dislikes<input class="in" id="n-dis"></label><label>Other notes<input class="in" id="n-pn"></label></div></div>
      <div class="nk" data-for="body_comp"><div class="form"><label>Sum of skinfolds (mm)<input class="in" id="n-sum" inputmode="decimal"></label><label>Body mass (kg)<input class="in" id="n-mass" inputmode="decimal"></label></div></div>
      <button class="btn pri" id="n-save">Save</button></section>`,
    bind(root) {
      const showK = () => { const k = val(root, '#n-k'); $$('.nk', root).forEach((d) => { d.hidden = !d.dataset.for.split(' ').includes(k); }); };
      showK();
      $('#n-k', root).addEventListener('change', () => { st.k = val(root, '#n-k'); showK(); });
      $('#n-p', root).addEventListener('change', (e) => { st.p = e.target.value; ctx.rerender(); });
      $('#n-save', root).addEventListener('click', (e) => busy(e.target, async () => {
        const kind = val(root, '#n-k');
        const data = kind === 'supplements' ? { items: val(root, '#n-items').split('\n').map((s) => s.trim()).filter(Boolean) }
          : kind === 'preferences' ? { dislike: val(root, '#n-dis'), note: val(root, '#n-pn') }
          : kind === 'body_comp' ? { sum8: num(val(root, '#n-sum')), mass: num(val(root, '#n-mass')) }
          : { text: val(root, '#n-text') };
        const empty = kind === 'supplements' ? !data.items.length : kind === 'body_comp' ? data.sum8 === null && data.mass === null : kind === 'preferences' ? !data.dislike && !data.note : !data.text;
        if (empty) throw new Error('Fill in the details first.');
        await ctx.save('nutrition', [{ player_id: pid, kind, date: kind === 'supplements' || kind === 'preferences' ? null : val(root, '#n-d') || null, title: val(root, '#n-t') || null, data }]);
        toast('Saved.'); await ctx.reload();
      }));
      $$('[data-del]', root).forEach((b) => b.addEventListener('click', () => { if (confirm('Delete this entry?')) busy(b, async () => { await ctx.del('nutrition', { id: b.dataset.del }); await ctx.reload(); }); }));
    },
  };
}

// ------------------------------------------------------------ Weekly comments
export function reports(ctx) {
  const st = ctx.state;
  const ws = st.week || weekStart(addDays(today(), -7));
  const end = addDays(ws, 7);
  const get = (pid) => ctx.cache.reports.find((r) => (r.player_id ?? null) === pid && r.week_start === ws)?.body || '';
  const act = ctx.ix.players.filter((p) => p.active !== false);
  return {
    html: `<section class="card"><div class="ch"><h3>Weekly comments</h3><div class="row"><button class="btn sm" id="r-prev" aria-label="Previous week">←</button><input class="in" type="date" id="r-week" value="${esc(ws)}" aria-label="Week"><button class="btn sm" id="r-next" aria-label="Next week">→</button></div></div>
      <p class="hint">Week commencing ${esc(niceLong(ws))}. Players see these on their Weekly and Home pages. Leave blank for no comment.</p>
      <label class="full"><b>Message to the whole squad</b><textarea class="in" data-pid="" rows="2">${esc(get(null))}</textarea></label>
      <div class="tblw"><table class="tbl edit"><thead><tr><th>Player</th><th class="n">Sessions</th><th class="n">Distance</th><th class="n">HSR</th><th>Comment</th></tr></thead><tbody>
      ${act.map((p) => { const t = totals(ctx.ix.gps.filter((g) => g.player_id === p.id && g.date >= ws && g.date < end)); return `<tr><th>${esc(p.name)}</th><td class="n">${t.sessions}</td><td class="n">${fmt(t.dist)}</td><td class="n">${fmt(t.hsr)}</td><td style="min-width:280px"><textarea class="in" data-pid="${esc(p.id)}" rows="1" aria-label="Comment for ${esc(p.name)}">${esc(get(p.id))}</textarea></td></tr>`; }).join('')}
      </tbody></table></div><div class="row end"><button class="btn pri" id="r-save">Save comments</button></div></section>`,
    bind(root) {
      const go = (w) => { st.week = weekStart(w); ctx.rerender(); };
      $('#r-prev', root).addEventListener('click', () => go(addDays(ws, -7)));
      $('#r-next', root).addEventListener('click', () => go(addDays(ws, 7)));
      $('#r-week', root).addEventListener('change', (e) => e.target.value && go(e.target.value));
      $('#r-save', root).addEventListener('click', (e) => busy(e.target, async () => {
        const save = [], del = [];
        $$('textarea[data-pid]', root).forEach((t) => {
          const pid = t.dataset.pid || null; const body = t.value.trim(); const had = get(pid);
          if (body && body !== had) save.push({ player_id: pid, week_start: ws, body });
          else if (!body && had) del.push(pid);
        });
        if (save.length) await ctx.save('reports', save);
        for (const pid of del) await ctx.del('reports', { player_id: pid, week_start: ws });
        toast(save.length || del.length ? 'Comments saved.' : 'No changes.'); await ctx.reload();
      }));
    },
  };
}

// ------------------------------------------------------------ Staff access
export function access(ctx) {
  const demo = ctx.store.mode === 'demo';
  return {
    html: `<section class="card"><h3>Staff access</h3>
      <p class="hint">Anyone whose login email is on this list can see every player and change everything. Players can only ever read their own data (plus squad GPS, matches and schedules).</p>
      ${demo ? '<p class="warnbox">You are in demo mode – staff access is managed once the app is connected to your database (see README).</p>' : ''}
      <table class="tbl compact"><tbody>${ctx.cache.staff.map((s) => `<tr><th>${esc(s.email)}</th><td class="acts"><button class="btn sm warn" data-del="${esc(s.email)}">Remove</button></td></tr>`).join('') || '<tr><td class="muted">No staff listed.</td></tr>'}</tbody></table>
      <div class="row wrap"><input class="in" id="a-email" type="email" placeholder="colleague@club.com" aria-label="Staff email"><button class="btn pri" id="a-add">Add staff member</button></div>
      <p class="hint">They then sign up on the login screen with that email (“Create account”).</p></section>`,
    bind(root) {
      $('#a-add', root).addEventListener('click', (e) => busy(e.target, async () => {
        const email = val(root, '#a-email').toLowerCase(); if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Enter a valid email.');
        await ctx.save('staff', [{ email }]); toast('Added.'); await ctx.reload();
      }));
      $$('[data-del]', root).forEach((b) => b.addEventListener('click', () => {
        if (ctx.cache.staff.length <= 1) { toast('You can’t remove the last staff member.', true); return; }
        if (confirm(`Remove staff access for ${b.dataset.del}?`)) busy(b, async () => { await ctx.del('staff', { email: b.dataset.del }); await ctx.reload(); });
      }));
    },
  };
}

export const STAFF_VIEWS = { overview, players, import: importer, gps, gym: gymStaff, gymplan: gymPlanner, schedule, matches: matchesStaff, tests: testsStaff, nutrition: nutritionStaff, reports, access };
export { COLUMN_GUESS };
