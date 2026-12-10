// Fictional sample data for demo mode. Nothing here is a real person.
import { today, weekStart, addDays, iso } from './util.js';

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

const NAMES = [
  ['Sam Archer', 'GK', 1], ['Leo Brandt', 'CB', 4], ['Marco Diaz', 'CB', 5], ['Tom Fielding', 'FB', 2], ['Kofi Mensah', 'FB', 3],
  ['Owen Price', 'CM', 8], ['Jack Hale', 'CM', 6], ['Eli Navarro', 'AM', 10], ['Ryan Cole', 'W', 7], ['Danny Okafor', 'W', 11],
  ['Chris Lowe', 'ST', 9], ['Ben Walsh', 'ST', 19], ['Finn Doyle', 'CM', 14], ['Luca Romano', 'CB', 15], ['Theo Grant', 'FB', 22],
  ['Ali Hassan', 'W', 17], ['Max Turner', 'GK', 13], ['Joel Baptiste', 'AM', 20],
];
const POS = { GK: 0.55, CB: 0.85, FB: 1.05, CM: 1.08, AM: 1.0, W: 1.1, ST: 0.95 };
const VMAX = { GK: 7.4, CB: 8.6, FB: 9.2, CM: 8.7, AM: 8.9, W: 9.6, ST: 9.3 };
const OPP = ['Harbour Town', 'Northgate United', 'Riverside Athletic', 'Kingsbridge', 'Westfield Rovers', 'Ashby City', 'Millbrook FC', 'Castleford Park'];

// MD codes for a Saturday-match week, Mon..Sun
const WEEK = ['MD+2', 'MD-4', 'OFF', 'MD-2', 'MD-1', 'MD', 'OFF'];
const LOAD = { 'MD+2': 0.45, 'MD-4': 0.85, 'MD-3': 0.95, 'MD-2': 0.6, 'MD-1': 0.4, MD: 1.0 };

export function makeDemoData() {
  const r = rng(20261210);
  const jit = (x, p = 0.12) => x * (1 + (r() * 2 - 1) * p);
  const players = NAMES.map(([name, position, number], i) => ({ id: `demo-p${i + 1}`, name, position, number, active: true }));
  const gps = [], matches = [], tests = [], nutrition = [], gym_programmes = [], reports = [], schedule = [];

  const thisMon = weekStart(today());
  for (let w = -6; w <= 0; w++) {
    const mon = addDays(thisMon, w * 7);
    const matchDate = addDays(mon, 5);
    const opp = OPP[(w + 6) % OPP.length];
    const played = matchDate < today();
    if (played) {
      const gf = Math.floor(r() * 4), ga = Math.floor(r() * 3);
      matches.push({ id: `demo-m${w + 6}`, date: matchDate, opponent: opp, competition: 'League', venue: w % 2 ? 'Home' : 'Away', score: `${gf}-${ga}`, result: gf > ga ? 'W' : gf < ga ? 'L' : 'D' });
    }
    // schedule for the week
    schedule.push({
      week_start: mon,
      days: WEEK.map((md, d) => (md === 'OFF' ? { mode: 'rest', title: 'Rest & recovery' }
        : md === 'MD' ? { mode: 'match', title: `${w % 2 ? 'vs' : '@'} ${opp}`, items: [{ t: '12:45', lab: 'Arrive' }, { t: '15:00', lab: 'Kick-off' }] }
        : { mode: 'session', title: md === 'MD+2' ? 'Recovery + top-up' : md === 'MD-4' ? 'Strength & conditioning' : md === 'MD-2' ? 'Tactical / speed' : 'Activation & set pieces', md,
          items: [{ t: '09:30', lab: 'Report & breakfast' }, { t: '10:30', lab: 'Gym activation' }, { t: '11:00', lab: 'Training' }, { t: '12:45', lab: 'Lunch' }] })),
      note: w === 0 ? 'Big week – sleep and hydration are key. Weigh-in Thursday.' : '',
    });
    WEEK.forEach((md, d) => {
      const date = addDays(mon, d);
      if (md === 'OFF' || date > today()) return;
      if (md === 'MD' && !played) return;
      players.forEach((p, pi) => {
        if (md === 'MD' && pi > 13) return; // unused subs
        const f = POS[p.position] * LOAD[md] * (md === 'MD' && pi > 10 ? 0.35 : 1);
        const dist = jit((md === 'MD' ? 10400 : 7200) * f);
        const dur = md === 'MD' ? (pi > 10 ? 30 : 95) : jit(70 * (0.6 + LOAD[md] * 0.5), 0.08);
        const hsr = jit(dist * (p.position === 'GK' ? 0.01 : 0.075) * (LOAD[md] + 0.2), 0.25);
        const vmax = jit(VMAX[p.position] * (0.82 + LOAD[md] * 0.16), 0.04);
        gps.push({
          id: `g-${p.id}-${date}`, player_id: p.id, date, kind: md === 'MD' ? 'match' : 'train', md, title: md === 'MD' ? opp : 'Training',
          metrics: {
            dist: Math.round(dist), dur: Math.round(dur), hsr: Math.round(hsr), sprint: Math.round(hsr * jit(0.22, 0.4)),
            acc: Math.round(jit(dist / 160, 0.25)), dec: Math.round(jit(dist / 150, 0.25)), vmax: +vmax.toFixed(2),
            mpm: Math.round(dist / dur), pl: Math.round(dist * 0.105), vpct: Math.round((vmax / VMAX[p.position]) * 100),
          },
        });
      });
    });
  }

  // Testing: two rounds
  const rounds = [addDays(thisMon, -42), addDays(thisMon, -10)];
  players.forEach((p, pi) => {
    const base = { cmj: 34 + r() * 12, tt: 400 + r() * 70, bw: 70 + r() * 20, ham: 280 + r() * 120 };
    rounds.forEach((d, ri) => {
      const g = ri ? 1 + r() * 0.05 : 1;
      tests.push({ id: `t${pi}a${ri}`, player_id: p.id, date: d, test: 'CMJ', metrics: { 'Jump Height (cm)': +(base.cmj * g).toFixed(1), 'RSI-modified': +(0.45 + r() * 0.25).toFixed(2), 'Peak Power (W)': Math.round(3800 + r() * 1500) } });
      tests.push({ id: `t${pi}b${ri}`, player_id: p.id, date: addDays(d, 1), test: '2km Time Trial', metrics: { 'Time (s)': Math.round(base.tt / g), 'MAS (m/s)': +(2000 / (base.tt / g)).toFixed(2) } });
      tests.push({ id: `t${pi}c${ri}`, player_id: p.id, date: d, test: 'Body Weight', metrics: { 'Body Weight (kg)': +(base.bw - ri * r()).toFixed(1) } });
      tests.push({ id: `t${pi}d${ri}`, player_id: p.id, date: d, test: 'Hamstring ISO', metrics: { 'Left (N)': Math.round(base.ham * g * (0.95 + r() * 0.1)), 'Right (N)': Math.round(base.ham * g * (0.95 + r() * 0.1)) } });
    });
    // Nutrition
    const sk = 45 + r() * 25;
    rounds.forEach((d, ri) => nutrition.push({ id: `n${pi}s${ri}`, player_id: p.id, date: d, kind: 'body_comp', title: 'Skinfolds', data: { sum8: +(sk - ri * r() * 5).toFixed(1), mass: +(base.bw - ri * r()).toFixed(1) } }));
    nutrition.push({ id: `n${pi}p`, player_id: p.id, date: addDays(thisMon, -14), kind: 'plan', title: 'Daily targets', data: { text: `Match day-1: carbohydrate 6–8 g/kg (${Math.round(base.bw * 7)} g).\nTraining days: 4–5 g/kg carbohydrate, 2 g/kg protein (${Math.round(base.bw * 2)} g).\nAim for 3–4 L of fluid on training days.` } });
    nutrition.push({ id: `n${pi}u`, player_id: p.id, date: null, kind: 'supplements', title: 'Supplements', data: { items: ['Creatine 5 g daily', 'Vitamin D 4000 IU', ...(pi % 3 ? [] : ['Omega-3 2 g'])] } });
    if (pi % 4 === 0) nutrition.push({ id: `n${pi}f`, player_id: p.id, date: null, kind: 'preferences', title: 'Food preferences', data: { dislike: ['Mushrooms', 'Olives', 'Tomatoes'][pi % 3] } });
  });

  // Gym: a squad programme plus a couple of individual ones
  gym_programmes.push({
    id: 'gym-squad', player_id: null, title: 'In-season strength (squad)', start_date: addDays(thisMon, -7), notes: 'Minimal volume, high intent. Log any pain with the medical team.', updated_at: new Date().toISOString(),
    days: [
      { label: 'MD-4 · Lower', focus: 'lower', note: '', ex: [{ n: 'Trap Bar Deadlift', s: '3', r: '4', l: '80%' }, { n: 'Rear-foot Elevated Split Squat', s: '3', r: '6 ES', l: 'RPE 7' }, { n: 'Nordic Curl', s: '3', r: '4', l: 'BW' }, { n: 'Copenhagen Plank', s: '2', r: '20s ES', l: 'BW' }, { n: 'SL Calf Raise', s: '3', r: '10 ES', l: '+15 kg' }] },
      { label: 'MD-2 · Upper + power', focus: 'upper', note: 'Move fast.', ex: [{ n: 'Hang Clean Pull', s: '3', r: '3', l: '60 kg' }, { n: 'Bench Press', s: '3', r: '5', l: '75%' }, { n: 'Pull-up', s: '3', r: '6', l: 'BW' }, { n: 'Med Ball Rotational Throw', s: '3', r: '5 ES', l: '4 kg' }] },
      { label: 'MD-1 · Activation', focus: 'prime', note: '', ex: [{ n: 'Pogo Jumps', s: '2', r: '10', l: '' }, { n: 'Band Glute Activation', s: '2', r: '12', l: 'Band' }] },
    ],
  });
  [[2, 'Hamstring robustness'], [7, 'Groin load management']].forEach(([pi, t]) => gym_programmes.push({
    id: `gym-p${pi}`, player_id: players[pi].id, title: t, start_date: addDays(thisMon, -3), notes: 'Individual add-on, do after squad session.', updated_at: new Date().toISOString(),
    days: [{ date: addDays(thisMon, 1), focus: 'iso', note: '', ex: [{ n: 'SL Hamstring Bridge ISO', s: '3', r: '20s', l: 'BW' }, { n: 'Hip Adduction (ForceFrame)', s: '3', r: '10s', l: '70%' }, { n: 'Spanish Squat', s: '2', r: '30s', l: '5 kg' }] },
      { date: addDays(thisMon, 3), focus: 'lower', note: 'Heavy, low reps.', ex: [{ n: 'BB RDL', s: '3', r: '5', l: '70 kg' }, { n: 'Split Squat ISO', s: '2', r: '20s ES', l: '30 kg' }] }],
  }));

  reports.push({ id: 'r-squad', player_id: null, week_start: addDays(thisMon, -7), body: 'Good week, team. High-speed exposure was on target across the squad. Keep up the recovery work.' });
  players.forEach((p, pi) => { if (pi % 3 === 0) reports.push({ id: `r${pi}`, player_id: p.id, week_start: addDays(thisMon, -7), body: `Nice work ${p.name.split(' ')[0]} – your HSR was above your 4-week average. Keep the extra sprint top-up on MD+2.` }); });

  return { players, player_logins: [], staff: [], gps, matches, schedule, gym_programmes, tests, nutrition, reports, _created: iso(new Date()) };
}
