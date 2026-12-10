// Player-facing views. Each returns { html, bind? }.
import { esc, fmt, nice, niceLong, today, weekStart, addDays, DOW, parseD, initials, barChart, lineChart, avg, $$ } from './util.js';
import { METRICS, MET, KEY_METRICS, GK_MET } from './metrics.js';
import { squadAvg, totals, weeksOf, squadWeekAvg, rangeRows, diffBadge, nameOf, avgMetrics } from './data.js';

export const PLAYER_TABS = [
  ['home', 'Home'], ['sessions', 'Sessions'], ['weekly', 'Weekly'], ['matches', 'Matches'],
  ['gym', 'Gym'], ['nutrition', 'Nutrition'], ['testing', 'Testing'], ['squad', 'Squad'],
];

const tile = (m, v, cmp, cmpLabel) => `<div class="tile"><span>${esc(MET[m].label)}</span><b>${fmt(v, MET[m].dp)}<small>${esc(MET[m].unit)}</small></b>${cmp !== undefined ? diffBadge(v, cmp, cmpLabel) : ''}${cmp !== undefined && cmp !== null ? `<em>${esc(cmpLabel === 'vs squad' ? 'Squad avg' : cmpLabel === 'vs team' ? 'Team avg' : 'Compare')} ${fmt(cmp, MET[m].dp)}</em>` : ''}</div>`;
const mdTag = (md) => (md ? `<span class="md md-${esc(String(md).replace(/\+/g, 'p').replace(/[^a-z0-9]/gi, '').toLowerCase())}">${esc(md)}</span>` : '');
const empty = (msg) => `<div class="empty"><p>${esc(msg)}</p></div>`;
const slugOf = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export function avatar(ix, p, cls = '') {
  return p?.photo && ix.img ? `<img class="av ${cls}" src="${esc(ix.img(p.photo))}" alt="" loading="lazy">` : `<span class="av ${cls}">${esc(initials(p?.name))}</span>`;
}
export function oppLogo(ix, name, cls = '') {
  const path = ix.logos?.get(slugOf(String(name || '').replace(/\s*\((H|A)\)\s*$/, '')));
  return path ? `<img class="badge ${cls}" src="${esc(ix.img(path))}" alt="" loading="lazy">` : '';
}

function myGps(ctx) { return ctx.ix.gps.filter((g) => g.player_id === ctx.pid); }
function currentSchedule(ctx) {
  const ws = weekStart(today());
  const all = [...ctx.cache.schedule].sort((a, b) => b.week_start.localeCompare(a.week_start));
  return all.find((s) => s.week_start === ws) || null;
}

export function scheduleStrip(sched, compact = false) {
  if (!sched) return empty('No schedule has been published for this week yet.');
  const t = today();
  return `<div class="week${compact ? ' compact' : ''}">${(sched.days || []).slice(0, 7).map((d, i) => {
    const date = addDays(sched.week_start, i);
    d = d || {};
    return `<div class="day ${esc(d.mode || 'rest')}${date === t ? ' today' : ''}">
      <header><b>${DOW[i]}</b><small>${esc(nice(date))}</small>${mdTag(d.md)}</header>
      <p class="dt">${esc(d.title || (d.mode === 'rest' ? 'Rest' : ''))}</p>
      ${d.sub ? `<p class="ds">${esc(d.sub)}</p>` : ''}
      ${(d.items || []).length ? `<ul>${d.items.map((it) => `<li>${it.t ? `<time>${esc(it.t)}</time>` : ''}${esc(it.lab)}</li>`).join('')}</ul>` : ''}
    </div>`;
  }).join('')}</div>${sched.note ? `<p class="note">${esc(sched.note)}</p>` : ''}`;
}

// ------------------------------------------------------------ Home
export function home(ctx) {
  const me = ctx.ix.pById.get(ctx.pid);
  const mine = myGps(ctx);
  const last = mine[mine.length - 1];
  const ws = weekStart(today());
  const thisWeek = totals(mine.filter((g) => g.date >= ws));
  const lastWeek = totals(mine.filter((g) => g.date >= addDays(ws, -7) && g.date < ws));
  const sa = last ? squadAvg(ctx.ix, last.date, last.kind) : null;
  const msgs = ctx.cache.reports.filter((r) => (r.player_id === ctx.pid || r.player_id == null) && r.body).sort((a, b) => b.week_start.localeCompare(a.week_start)).slice(0, 2);
  const todayGym = gymToday(ctx);
  return {
    html: `
    <section class="hero">
      ${avatar(ctx.ix, me)}
      <div><span class="kick">${me?.number ? '#' + esc(me.number) + ' · ' : ''}${esc(me?.position || 'Player')}</span><h2>${esc(me?.name || 'Player')}</h2><span class="sub">${esc(niceLong(today()))}</span></div>
      <div class="hstats"><div><b>${fmt(thisWeek.dist)}</b><span>m this week</span></div><div><b>${fmt(thisWeek.hsr)}</b><span>HSR this week</span></div><div><b>${fmt(thisWeek.sessions)}</b><span>sessions</span></div></div>
    </section>
    ${msgs.length ? `<section class="card msgs">${msgs.map((m) => `<div class="msg"><span>${m.player_id ? 'From staff to you' : 'To the squad'} · week of ${esc(nice(m.week_start))}</span><p>${esc(m.body)}</p></div>`).join('')}</section>` : ''}
    <section class="card"><div class="ch"><h3>This week</h3><button class="lnk" data-nav="squad">Squad view →</button></div>${scheduleStrip(currentSchedule(ctx))}</section>
    <div class="grid2">
      <section class="card"><div class="ch"><h3>Latest session</h3>${last ? `<button class="lnk" data-nav="${last.kind === 'match' ? 'matches' : 'sessions'}" data-sel="${esc(last.date)}">Details →</button>` : ''}</div>
        ${last ? `<p class="meta">${esc(niceLong(last.date))} ${mdTag(last.md)} ${esc(last.title || '')}</p><div class="tiles">${KEY_METRICS.map((k) => tile(k, last.metrics[k], sa[k], 'vs squad')).join('')}</div>` : empty('No GPS sessions yet.')}
      </section>
      <section class="card"><div class="ch"><h3>Week so far vs last week</h3><button class="lnk" data-nav="weekly">Weekly report →</button></div>
        <div class="tiles">${['dist', 'hsr', 'sprint', 'acc', 'dec', 'vmax'].map((k) => tile(k, thisWeek[k], lastWeek[k], 'vs last wk')).join('')}</div>
      </section>
    </div>
    <section class="card"><div class="ch"><h3>Today in the gym</h3><button class="lnk" data-nav="gym">All programmes →</button></div>${todayGym}</section>`,
  };
}

// Programmes staff have assigned to this player on a date (Gym planner).
function assignedOn(ctx, date) {
  const byId = new Map(ctx.cache.gym_programmes.map((p) => [p.id, p]));
  return (ctx.cache.gym_assign || []).filter((a) => a.player_id === ctx.pid && a.date === date && byId.has(a.programme_id))
    .map((a) => byId.get(a.programme_id)).sort((a, b) => (a.kind !== 'activation') - (b.kind !== 'activation'));
}
const progBody = (p) => `${p.notes ? `<p class="note">${esc(p.notes)}</p>` : ''}<div class="gdays">${(p.days || []).map((d) => `<div class="gday"><header><b>${esc(d.label || (d.date ? niceLong(d.date) : 'Session'))}</b>${d.focus ? `<span class="focus">${esc(d.focus)}</span>` : ''}</header>${exTable(d)}</div>`).join('')}</div>`;

function gymToday(ctx) {
  const t = today();
  const assigned = assignedOn(ctx, t);
  const progs = ctx.cache.gym_programmes.filter((g) => g.player_id === ctx.pid || g.player_id == null);
  const hits = [];
  for (const p of progs) for (const d of p.days || []) if (d.date === t) hits.push([p, d]);
  if (!assigned.length && !hits.length) return empty(progs.length ? 'No gym session set for today – check your programmes on the Gym tab.' : 'No gym programme yet.');
  return assigned.map((p) => `<h4>${esc(p.title)}${p.kind === 'activation' ? ' <span class="pill">Activation</span>' : ''}</h4>${progBody(p)}`).join('')
    + hits.map(([p, d]) => `<h4>${esc(p.title)}</h4>${exTable(d)}`).join('');
}

function exTable(d) {
  if (!(d.ex || []).length) return d.note ? `<p class="note">${esc(d.note)}</p>` : '';
  return `<ol class="ex">${d.ex.map((e) => `<li><span class="exn">${esc(e.n)}${e.note ? `<small>${esc(e.note)}</small>` : ''}</span><span class="exd">${e.s ? `<b>${esc(e.s)}</b> × ` : ''}${esc(e.r)}${e.l ? ` <em>${esc(e.l)}</em>` : ''}</span></li>`).join('')}</ol>${d.note ? `<p class="note">${esc(d.note)}</p>` : ''}`;
}

// ------------------------------------------------------------ Sessions
// Goalkeeper sheet data (only shown to keepers who have some).
function gkCard(ctx) {
  const rows = (ctx.ix.gk || []).filter((g) => g.player_id === ctx.pid).slice().reverse();
  if (!rows.length) return '';
  const keys = ['dur', 'dist', 'dives', 'dload', 'divl', 'divc', 'divr', 'jumps', 'ttf', 'expl'].filter((k) => rows.some((r) => r.metrics?.[k] !== undefined));
  const recent = rows.filter((r) => r.date > addDays(today(), -28));
  const av = Object.fromEntries(keys.map((k) => [k, avg(recent.map((r) => r.metrics?.[k]))]));
  return `<section class="card"><div class="ch"><h3>Goalkeeper sessions</h3><span>${rows.length} recorded</span></div>
    <div class="tblw"><table class="tbl compact"><thead><tr><th>Date</th><th>Session</th>${keys.map((k) => `<th class="n" title="${esc(GK_MET[k].label)}">${esc(GK_MET[k].short)}</th>`).join('')}</tr></thead><tbody>
    ${recent.length ? `<tr class="avg"><th colspan="2">Your 4-week average</th>${keys.map((k) => `<td class="n">${fmt(av[k], GK_MET[k].dp)}</td>`).join('')}</tr>` : ''}
    ${rows.slice(0, 20).map((r) => `<tr><th>${esc(nice(r.date))}</th><td>${mdTag(r.md)} ${esc(r.title || '')}</td>${keys.map((k) => `<td class="n">${fmt(r.metrics?.[k], GK_MET[k].dp)}</td>`).join('')}</tr>`).join('')}
    </tbody></table></div></section>`;
}

export function sessions(ctx) {
  const st = ctx.state;
  const mine = myGps(ctx).filter((g) => g.kind === 'train').reverse();
  const gk = gkCard(ctx);
  if (!mine.length) return { html: gk || empty('No training sessions recorded yet.') };
  const sel = mine.find((g) => g.date === st.sel) || mine[0];
  const sa = squadAvg(ctx.ix, sel.date, 'train');
  const prev = mine.filter((g) => g.date < sel.date && g.date >= addDays(sel.date, -28) && (!sel.md || g.md === sel.md));
  const my4 = avgMetrics(prev);
  const metric = st.metric || 'dist';
  const trend = [...mine].slice(0, 14).reverse();
  return {
    html: `<div class="split">
      <aside class="list">${mine.map((g) => `<button class="li${g === sel ? ' on' : ''}" data-sel="${esc(g.date)}"><b>${esc(nice(g.date))}</b><span>${esc(parseD(g.date).toLocaleDateString('en-GB', { weekday: 'long' }))}</span>${mdTag(g.md)}<i>${fmt(g.metrics.dist)} m</i></button>`).join('')}</aside>
      <div class="col">
        <section class="card"><div class="ch"><h3>${esc(niceLong(sel.date))}</h3><span>${mdTag(sel.md)} ${esc(sel.title || '')}</span></div>
          <div class="tiles">${METRICS.map((m) => tile(m.k, sel.metrics[m.k], sa[m.k], 'vs squad')).join('')}</div>
          <p class="hint">Compared with the squad average for this session${prev.length ? `. Your average for ${sel.md ? esc(sel.md) + ' sessions' : 'sessions'} over the previous 4 weeks: ${fmt(my4.dist)} m distance, ${fmt(my4.hsr)} m HSR.` : '.'}</p>
        </section>
        <section class="card"><div class="ch"><h3>Your trend</h3>${metricChips(metric)}</div>
          ${lineChart(trend.map((g) => ({ label: nice(g.date), v: g.metrics[metric] ?? null })), { compare: trend.map((g) => ({ v: squadAvg(ctx.ix, g.date, 'train')[metric] })), dp: MET[metric].dp, unit: MET[metric].unit, aria: `${MET[metric].label} over recent sessions` })}
          <p class="legend"><i class="lk me"></i>You <i class="lk sq"></i>Squad average</p>
        </section>
      </div></div>${gk}`,
  };
}

function metricChips(cur, keys = KEY_METRICS) {
  return `<div class="chips">${keys.map((k) => `<button class="chip" data-metric="${k}" aria-pressed="${k === cur}">${esc(MET[k].short)}</button>`).join('')}</div>`;
}

// ------------------------------------------------------------ Weekly
export function weekly(ctx) {
  const st = ctx.state;
  const weeks = weeksOf(myGps(ctx));
  if (!weeks.length) return { html: empty('No weekly data yet.') };
  const [ws, rows] = weeks.find(([w]) => w === st.sel) || weeks[0];
  const t = totals(rows);
  const prevRows = weeks.find(([w]) => w === addDays(ws, -7))?.[1] || [];
  const pt = totals(prevRows);
  const sq = squadWeekAvg(ctx.ix, ws);
  const comment = ctx.cache.reports.find((r) => r.player_id === ctx.pid && r.week_start === ws);
  const squadMsg = ctx.cache.reports.find((r) => r.player_id == null && r.week_start === ws);
  const days = Array.from({ length: 7 }, (_, i) => { const d = addDays(ws, i); const r = rows.filter((x) => x.date === d); return { label: DOW[i], v: r.reduce((s, x) => s + (x.metrics.dist || 0), 0), hi: r.some((x) => x.kind === 'match') }; });
  return {
    html: `<div class="split">
      <aside class="list">${weeks.map(([w, r]) => `<button class="li${w === ws ? ' on' : ''}" data-sel="${esc(w)}"><b>w/c ${esc(nice(w))}</b><span>${r.length} session${r.length === 1 ? '' : 's'}</span><i>${fmt(totals(r).dist)} m</i></button>`).join('')}</aside>
      <div class="col">
        <section class="card"><div class="ch"><h3>Week commencing ${esc(niceLong(ws))}</h3><span>${t.sessions} sessions</span></div>
          <div class="tiles">${['dist', 'hsr', 'sprint', 'acc', 'dec', 'vmax', 'pl', 'dur'].map((k) => tile(k, t[k], sq[k], 'vs squad')).join('')}</div>
          <table class="tbl compact"><thead><tr><th></th>${KEY_METRICS.map((k) => `<th class="n">${esc(MET[k].short)}</th>`).join('')}</tr></thead><tbody>
            <tr><th>This week</th>${KEY_METRICS.map((k) => `<td class="n"><b>${fmt(t[k], MET[k].dp)}</b></td>`).join('')}</tr>
            <tr><th>Previous week</th>${KEY_METRICS.map((k) => `<td class="n">${fmt(pt[k], MET[k].dp)}</td>`).join('')}</tr>
            <tr><th>Squad average</th>${KEY_METRICS.map((k) => `<td class="n">${fmt(sq[k], MET[k].dp)}</td>`).join('')}</tr>
          </tbody></table>
        </section>
        <section class="card"><div class="ch"><h3>Distance by day</h3><span class="legend"><i class="lk me"></i>Training <i class="lk hi"></i>Match</span></div>${barChart(days, { unit: 'm', aria: 'Distance each day this week' })}</section>
        ${comment || squadMsg ? `<section class="card msgs"><h3>Staff comments</h3>${comment ? `<div class="msg"><span>For you</span><p>${esc(comment.body)}</p></div>` : ''}${squadMsg ? `<div class="msg"><span>To the squad</span><p>${esc(squadMsg.body)}</p></div>` : ''}</section>` : ''}
      </div></div>`,
  };
}

// ------------------------------------------------------------ Matches
export function matches(ctx) {
  const st = ctx.state;
  const dates = new Set([...ctx.cache.matches.map((m) => m.date), ...ctx.ix.gps.filter((g) => g.kind === 'match').map((g) => g.date)]);
  const list = [...dates].sort().reverse().map((d) => ({ date: d, m: ctx.cache.matches.find((x) => x.date === d) || { date: d, opponent: ctx.ix.gps.find((g) => g.kind === 'match' && g.date === d)?.title || 'Match' } }));
  if (!list.length) return { html: empty('No matches yet.') };
  const sel = list.find((x) => x.date === st.sel) || list[0];
  const rows = (ctx.ix.byDay.get(`${sel.date}|match`) || []).slice().sort((a, b) => (b.metrics.dist || 0) - (a.metrics.dist || 0));
  const mine = rows.find((r) => r.player_id === ctx.pid);
  const ta = squadAvg(ctx.ix, sel.date, 'match');
  const m = sel.m;
  const res = (r) => (r ? `<span class="res res-${esc(r)}">${esc(r)}</span>` : '');
  return {
    html: `<div class="split">
      <aside class="list">${list.map(({ date, m: x }) => `<button class="li${x === m ? ' on' : ''}" data-sel="${esc(date)}"><b>${esc(nice(date))}</b><span>${oppLogo(ctx.ix, x.opponent, 'xs')}${esc(x.opponent)}</span>${res(x.result)}<i>${esc(x.score || '')}</i></button>`).join('')}</aside>
      <div class="col">
        <section class="card mhead">${oppLogo(ctx.ix, m.opponent, 'lg')}<span class="kick">${esc(m.competition || 'Match')}${m.venue ? ' · ' + esc(m.venue) : ''} · ${esc(niceLong(sel.date))}</span><h2>${esc(m.opponent)} ${m.score ? `<span class="score">${esc(m.score)}</span>` : ''} ${res(m.result)}</h2></section>
        <section class="card"><div class="ch"><h3>Your match</h3><span>Team average = players with 60+ minutes</span></div>
          ${mine ? `<div class="tiles">${['dur', ...KEY_METRICS, 'mpm'].map((k) => tile(k, mine.metrics[k], ta[k], 'vs team')).join('')}</div>` : empty('You have no GPS data for this match.')}
        </section>
        <section class="card"><div class="ch"><h3>Team physical output</h3></div>
          ${rows.length ? `<div class="tblw"><table class="tbl"><thead><tr><th>Player</th>${['dur', 'dist', 'hsr', 'sprint', 'acc', 'dec', 'vmax'].map((k) => `<th class="n">${esc(MET[k].short)}</th>`).join('')}</tr></thead><tbody>
            ${rows.map((r) => `<tr class="${r.player_id === ctx.pid ? 'me' : ''}"><th>${esc(nameOf(ctx.ix, r.player_id))}</th>${['dur', 'dist', 'hsr', 'sprint', 'acc', 'dec', 'vmax'].map((k) => `<td class="n">${fmt(r.metrics[k], MET[k].dp)}</td>`).join('')}</tr>`).join('')}
            <tr class="avg"><th>Team average</th>${['dur', 'dist', 'hsr', 'sprint', 'acc', 'dec', 'vmax'].map((k) => `<td class="n">${fmt(ta[k], MET[k].dp)}</td>`).join('')}</tr></tbody></table></div>` : empty('No team GPS for this match.')}
        </section>
      </div></div>`,
  };
}

// ------------------------------------------------------------ Gym
const isLib = (p) => String(p.src || '').startsWith('dash:gym_prog/') || (p.days || []).every((d) => !d.date);
const exCount = (p) => (p.days || []).reduce((s, d) => s + (d.ex || []).length, 0);
function libCard(p, open) {
  return `<details class="card gym lib"${open ? ' open' : ''}><summary><div><span class="kick">${p.player_id ? 'Your programme' : 'Squad'} · ${p.kind === 'activation' ? 'Activation' : 'Gym'}</span><h3>${esc(p.title)}</h3></div><span class="cnt">${exCount(p)} exercise${exCount(p) === 1 ? '' : 's'}</span></summary>
    ${p.notes ? `<p class="note">${esc(p.notes)}</p>` : ''}
    <div class="gdays">${(p.days || []).map((d) => `<div class="gday"><header><b>${esc(d.label || 'Session')}</b>${d.focus ? `<span class="focus">${esc(d.focus)}</span>` : ''}</header>${exTable(d)}</div>`).join('')}</div></details>`;
}
// The player's gym week from the planner: pick a day to see its session.
function gymWeek(ctx) {
  const st = ctx.state;
  const t = today();
  const ws = st.gws || weekStart(t);
  const dates = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const per = dates.map((d) => assignedOn(ctx, d));
  const any = (ctx.cache.gym_assign || []).some((a) => a.player_id === ctx.pid);
  if (!any) return '';
  const sel = dates.includes(st.gday) ? st.gday : dates.includes(t) && per[dates.indexOf(t)].length ? t : dates[per.findIndex((x) => x.length)] || (dates.includes(t) ? t : dates[0]);
  const si = dates.indexOf(sel);
  return `<section class="card gymwk"><div class="ch"><h3>Your gym week</h3><span><button class="lnk" data-gw="${addDays(ws, -7)}" aria-label="Previous week">←</button> w/c ${esc(nice(ws))} <button class="lnk" data-gw="${addDays(ws, 7)}" aria-label="Next week">→</button></span></div>
    <div class="gwk">${dates.map((d, i) => `<button class="gwd${d === sel ? ' on' : ''}${d === t ? ' today' : ''}${per[i].length ? '' : ' none'}" data-gd="${d}"><span>${DOW[i]}</span><b>${esc(nice(d))}</b><i>${per[i].length ? per[i].map((p) => esc(p.title)).join('<br>') : 'No gym'}</i></button>`).join('')}</div>
    ${per[si].length ? per[si].map((p) => `<div class="gwsel"><div class="ch"><h3>${esc(p.title)}</h3><span>${esc(niceLong(sel))}${p.kind === 'activation' ? ' · Activation' : ''}</span></div>${progBody(p)}</div>`).join('') : `<p class="muted">No gym session on ${esc(niceLong(sel))}.</p>`}
  </section>`;
}

export function gym(ctx) {
  const all = ctx.cache.gym_programmes.filter((g) => g.player_id === ctx.pid || g.player_id == null);
  if (!all.length) return { html: empty('No gym programme has been set for you yet.') };
  const week = gymWeek(ctx);
  const lib = all.filter(isLib);
  const progs = all.filter((p) => !isLib(p))
    .sort((a, b) => (a.player_id == null) - (b.player_id == null) || String(b.start_date || '').localeCompare(String(a.start_date || '')));
  const mineLib = lib.filter((p) => p.player_id);
  const squadLib = lib.filter((p) => !p.player_id).sort((a, b) => (a.kind === 'activation') - (b.kind === 'activation') || a.title.localeCompare(b.title));
  const t = today();
  const showAll = ctx.state.all;
  const section = (title, sub, list, open) => list.length ? `<div class="ch gsec"><h3>${esc(title)}</h3><span>${esc(sub)}</span></div>${list.map((p) => libCard(p, open)).join('')}` : '';
  return {
    html: week + section('Your programmes', 'Set just for you', mineLib, !week) + progs.map((p) => {
      const dated = (p.days || []).filter((d) => d.date);
      const undated = (p.days || []).filter((d) => !d.date);
      const upcoming = dated.filter((d) => d.date >= addDays(t, -1));
      const past = dated.filter((d) => d.date < addDays(t, -1));
      const shown = [...undated, ...(showAll ? dated : upcoming.length ? upcoming : dated.slice(-3))];
      return `<section class="card gym"><div class="gyh"><div><span class="kick">${p.player_id ? 'Your programme' : 'Squad programme'}${p.start_date ? ' · from ' + esc(nice(p.start_date)) : ''}</span><h3>${esc(p.title)}</h3></div></div>
        ${p.notes ? `<p class="note">${esc(p.notes)}</p>` : ''}
        <div class="gdays">${shown.map((d) => `<div class="gday${d.date === t ? ' today' : ''}"><header><b>${esc(d.label || (d.date ? niceLong(d.date) : 'Session'))}</b>${d.date === t ? '<span class="pill">Today</span>' : ''}${d.focus ? `<span class="focus">${esc(d.focus)}</span>` : ''}</header>${exTable(d)}</div>`).join('') || empty('No sessions in this programme.')}</div>
        ${!showAll && past.length && upcoming.length ? `<button class="lnk" data-act="gymall">Show ${past.length} earlier session${past.length === 1 ? '' : 's'}</button>` : ''}
      </section>`;
    }).join('') + section('Squad programmes', 'Tap a programme to open it', squadLib.filter((p) => p.kind !== 'activation'), false)
      + section('Activation & prep', 'Tap to open', squadLib.filter((p) => p.kind === 'activation'), false),
    bind(root) {
      root.querySelector('[data-act=gymall]')?.addEventListener('click', () => { ctx.state.all = true; ctx.rerender(); });
      $$('[data-gd]', root).forEach((b) => b.addEventListener('click', () => { ctx.state.gday = b.dataset.gd; ctx.rerender(); }));
      $$('[data-gw]', root).forEach((b) => b.addEventListener('click', () => { ctx.state.gws = b.dataset.gw; ctx.state.gday = null; ctx.rerender(); }));
    },
  };
}

// ------------------------------------------------------------ Nutrition
export function nutrition(ctx) {
  const items = ctx.cache.nutrition.filter((n) => n.player_id === ctx.pid);
  if (!items.length) return { html: empty('No nutrition information has been added for you yet.') };
  const by = (k) => items.filter((n) => n.kind === k).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const plans = by('plan'), supp = by('supplements'), prefs = by('preferences'), notes = by('note');
  const body = by('body_comp').slice().reverse();
  const text = (s) => esc(s || '').replace(/\n/g, '<br>');
  return {
    html: `<div class="grid2">
      ${plans.length ? `<section class="card"><h3>Your plan</h3>${plans.map((p) => `<div class="msg"><span>${esc(p.title || 'Plan')}${p.date ? ' · ' + esc(nice(p.date)) : ''}</span><p>${text(p.data?.text)}</p></div>`).join('')}</section>` : ''}
      ${supp.length ? `<section class="card"><h3>Supplements</h3><ul class="bul">${supp.flatMap((s) => s.data?.items || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>` : ''}
      ${prefs.length ? `<section class="card"><h3>Food preferences</h3>${prefs.map((p) => `${p.data?.dislike ? `<p><b>Dislikes:</b> ${esc(p.data.dislike)}</p>` : ''}${p.data?.note ? `<p>${esc(p.data.note)}</p>` : ''}`).join('')}<p class="hint">Tell the nutritionist if anything has changed.</p></section>` : ''}
      ${notes.length ? `<section class="card"><h3>Notes</h3>${notes.map((p) => `<div class="msg"><span>${esc(p.title || 'Note')}${p.date ? ' · ' + esc(nice(p.date)) : ''}</span><p>${text(p.data?.text)}</p></div>`).join('')}</section>` : ''}
    </div>
    ${body.length ? `<section class="card"><div class="ch"><h3>Body composition</h3><span>Sum of skinfolds (mm)</span></div>
      ${lineChart(body.map((b) => ({ label: nice(b.date), v: b.data?.sum8 ?? null })), { dp: 1, unit: 'mm', aria: 'Skinfold sum over time' })}
      <table class="tbl compact"><thead><tr><th>Date</th><th class="n">Skinfold sum (mm)</th><th class="n">Body mass (kg)</th></tr></thead><tbody>${body.slice().reverse().map((b) => `<tr><th>${esc(niceLong(b.date))}</th><td class="n">${fmt(b.data?.sum8, 1)}</td><td class="n">${fmt(b.data?.mass, 1)}</td></tr>`).join('')}</tbody></table>
    </section>` : ''}`,
  };
}

// ------------------------------------------------------------ Testing
export function testing(ctx) {
  const rows = ctx.cache.tests.filter((t) => t.player_id === ctx.pid).sort((a, b) => a.date.localeCompare(b.date));
  if (!rows.length) return { html: empty('No testing results yet.') };
  const byTest = new Map();
  for (const r of rows) { if (!byTest.has(r.test)) byTest.set(r.test, []); byTest.get(r.test).push(r); }
  const lowerBetter = (k) => /time|\(s\)|seconds|contact|skinfold/i.test(k) && !/flight/i.test(k);
  return {
    html: `<div class="tcards">${[...byTest.entries()].map(([test, list]) => {
      const keys = [...new Set(list.flatMap((r) => Object.keys(r.metrics)))].filter((k) => list.some((r) => typeof r.metrics[k] === 'number'));
      const latest = list[list.length - 1], prev = list[list.length - 2];
      const chartKey = ctx.state['m:' + test] && keys.includes(ctx.state['m:' + test]) ? ctx.state['m:' + test] : keys[0];
      return `<section class="card"><div class="ch"><h3>${esc(test)}</h3><span>Latest ${esc(nice(latest.date))}${prev ? ` · previous ${esc(nice(prev.date))}` : ''}</span></div>
        <table class="tbl compact"><thead><tr><th>Measure</th><th class="n">Latest</th><th class="n">Previous</th><th class="n">Change</th><th class="n">Best</th></tr></thead><tbody>
        ${Object.keys(latest.metrics).map((k) => {
          const a = latest.metrics[k], b = prev?.metrics[k];
          const isN = typeof a === 'number';
          const ch = isN && typeof b === 'number' ? a - b : null;
          const good = ch === null || ch === 0 ? '' : (ch > 0) !== lowerBetter(k) ? 'good' : 'bad';
          const nums = list.map((r) => r.metrics[k]).filter((v) => typeof v === 'number');
          const best = nums.length ? (lowerBetter(k) ? Math.min(...nums) : Math.max(...nums)) : null;
          const decs = (v) => (typeof v === 'number' && v % 1 ? Math.min(2, String(v).split('.')[1]?.length || 0) : 0);
          const dp = Math.max(0, ...list.map((r) => decs(r.metrics[k])));
          return `<tr><th>${esc(k)}</th><td class="n"><b>${isN ? fmt(a, dp) : esc(a)}</b></td><td class="n">${typeof b === 'number' ? fmt(b, dp) : esc(b ?? '–')}</td><td class="n ${good}">${ch === null ? '–' : (ch > 0 ? '+' : '') + fmt(ch, dp)}</td><td class="n">${best === null ? '–' : fmt(best, dp)}</td></tr>`;
        }).join('')}</tbody></table>
        ${list.length > 1 && chartKey ? `<div class="chips">${keys.slice(0, 6).map((k) => `<button class="chip" data-tmetric="${esc(k)}" data-test="${esc(test)}" aria-pressed="${k === chartKey}">${esc(k)}</button>`).join('')}</div>${lineChart(list.map((r) => ({ label: nice(r.date), v: typeof r.metrics[chartKey] === 'number' ? r.metrics[chartKey] : null })), { dp: 1, aria: `${test} ${chartKey} over time` })}` : ''}
      </section>`;
    }).join('')}</div>`,
    bind(root) {
      $$('[data-tmetric]', root).forEach((b) => b.addEventListener('click', () => { ctx.state['m:' + b.dataset.test] = b.dataset.tmetric; ctx.rerender(); }));
    },
  };
}

// ------------------------------------------------------------ Squad
export function squad(ctx) {
  const st = ctx.state;
  const period = st.period || 'week';
  const metric = st.metric || 'dist';
  const rows = rangeRows(ctx.ix, period);
  const per = new Map();
  for (const r of rows) { if (!per.has(r.player_id)) per.set(r.player_id, []); per.get(r.player_id).push(r); }
  const ranked = [...per.entries()].map(([id, rs]) => ({ id, t: totals(rs) })).filter((x) => x.t[metric] !== null).sort((a, b) => b.t[metric] - a.t[metric]);
  const max = ranked[0]?.t[metric] || 1;
  const sqAvg = avg(ranked.map((x) => x.t[metric]));
  const myRank = ranked.findIndex((x) => x.id === ctx.pid);
  // averages by session type (MD code) over the last 28 days
  const recent = rangeRows(ctx.ix, '28').filter((g) => g.kind === 'train' && g.md);
  const mds = [...new Set(recent.map((g) => g.md))].sort();
  const PERIODS = [['week', 'This week'], ['lastweek', 'Last week'], ['28', 'Last 28 days'], ['season', 'Season']];
  return {
    html: `<section class="card"><div class="ch"><h3>Leaderboard</h3>${myRank >= 0 ? `<span>You are <b>${myRank + 1}${['st', 'nd', 'rd'][myRank] || 'th'}</b> of ${ranked.length}</span>` : ''}</div>
      <div class="chips">${PERIODS.map(([k, l]) => `<button class="chip" data-period="${k}" aria-pressed="${k === period}">${l}</button>`).join('')}</div>
      ${metricChips(metric, ['dist', 'hsr', 'sprint', 'acc', 'dec', 'vmax', 'pl'])}
      <p class="hint">${MET[metric].agg === 'max' ? 'Highest single value' : 'Total'} for the period · squad average ${fmt(sqAvg, MET[metric].dp)} ${esc(MET[metric].unit)}</p>
      ${ranked.length ? `<ol class="lb">${ranked.map((x, i) => `<li class="${x.id === ctx.pid ? 'me' : ''}"><span class="rk">${i + 1}</span><span class="nm">${avatar(ctx.ix, ctx.ix.pById.get(x.id), 'xs')}${esc(nameOf(ctx.ix, x.id))}</span><span class="bar"><i style="width:${Math.max(2, (x.t[metric] / max) * 100).toFixed(1)}%"></i></span><b>${fmt(x.t[metric], MET[metric].dp)}</b></li>`).join('')}</ol>` : empty('No GPS data for this period.')}
    </section>
    ${mds.length ? `<section class="card"><div class="ch"><h3>Squad averages by session type</h3><span>Last 28 days · you vs squad</span></div>
      <div class="tblw"><table class="tbl"><thead><tr><th>Session</th><th class="n">Sessions</th>${KEY_METRICS.map((k) => `<th class="n">${esc(MET[k].short)}</th>`).join('')}</tr></thead><tbody>
      ${mds.map((md) => { const all = recent.filter((g) => g.md === md); const me = all.filter((g) => g.player_id === ctx.pid); const a = avgMetrics(all), m = avgMetrics(me); const n = new Set(all.map((g) => g.date)).size;
        return `<tr><th>${mdTag(md)}</th><td class="n">${n}</td>${KEY_METRICS.map((k) => `<td class="n">${fmt(a[k], MET[k].dp)}${me.length ? `<small class="you">you ${fmt(m[k], MET[k].dp)}</small>` : ''}</td>`).join('')}</tr>`; }).join('')}
      </tbody></table></div></section>` : ''}
    <section class="card"><h3>Week schedule</h3>${scheduleStrip(currentSchedule(ctx))}</section>`,
    bind(root) {
      $$('[data-period]', root).forEach((b) => b.addEventListener('click', () => { ctx.state.period = b.dataset.period; ctx.rerender(); }));
    },
  };
}

export const PLAYER_VIEWS = { home, sessions, weekly, matches, gym, nutrition, testing, squad };
