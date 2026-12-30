// Pure game rules. No DOM, no network. Shared by the app and the reminder function.
export const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const PRAYER_NAMES = { fajr: 'Fajr', dhuhr: 'Dhuhr', asr: 'Asr', maghrib: 'Maghrib', isha: 'Isha' };
export const RANKS = [[1, 'E'], [10, 'D'], [20, 'C'], [30, 'B'], [40, 'A'], [50, 'S'], [60, 'SS']];
const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const num = n => Number(n) || 0;

/* ---------- dates: always plain YYYY-MM-DD strings ---------- */
const utc = d => Date.parse(d + 'T00:00:00Z');
export const addDays = (d, n) => new Date(utc(d) + n * 864e5).toISOString().slice(0, 10);
export const diffDays = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export const dow = d => new Date(utc(d)).getUTCDay();
export function localNow(tz, at = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
export const hhmm = m => {
  m = Math.round(m); const h = Math.floor(m / 60) % 24, x = m % 60;
  return `${h % 12 || 12}:${String(x).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
export const totalDays = c => diffDays(c.start, c.end) + 1;
export const dayNo = (c, d) => diffDays(c.start, d) + 1;
export const weekNo = (c, d) => Math.floor(diffDays(c.start, d) / 7);
export const weekDates = (c, w) => Array.from({ length: 7 }, (_, i) => addDays(c.start, w * 7 + i)).filter(d => d <= c.end);

/* ---------- prayer times (18 degree Fajr and Isha) ---------- */
export function prayerTimes(c, date) {
  const D = Math.PI / 180, { lat, lon } = c.place;
  const noonGuess = utc(date) + 12 * 36e5 - lon / 15 * 36e5;
  const sun = ms => {
    const n = ms / 864e5 + 2440587.5 - 2451545, g = (357.529 + 0.98560028 * n) * D, q = 280.459 + 0.98564736 * n;
    const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D, e = (23.439 - 0.00000036 * n) * D;
    let ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / D / 15;
    let eqt = q / 15 - ra; eqt = ((eqt + 12) % 24 + 24) % 24 - 12;
    return { dec: Math.asin(Math.sin(e) * Math.sin(L)), eqt };
  };
  const noon = noonGuess - sun(noonGuess).eqt * 36e5;
  const at = (alt, side) => {
    let t = noon;
    for (let i = 0; i < 4; i++) {
      const { dec, eqt } = sun(t), h = typeof alt === 'function' ? alt(dec) : alt;
      const x = (Math.sin(h) - Math.sin(lat * D) * Math.sin(dec)) / (Math.cos(lat * D) * Math.cos(dec));
      t = noonGuess - eqt * 36e5 + side * Math.acos(clamp(x, -1, 1)) / D / 15 * 36e5;
    }
    return t;
  };
  const shadow = c.asrShadow || 1;
  const out = {
    fajr: at(-18 * D, -1), sunrise: at(-0.833 * D, -1), dhuhr: noon + 6e4,
    asr: at(dec => Math.atan(1 / (shadow + Math.tan(Math.abs(lat * D - dec)))), 1),
    maghrib: at(-0.833 * D, 1), isha: at(-18 * D, 1),
  };
  const off = c.prayerOffsets || {};
  for (const k in out) out[k] = localNow(c.tz, new Date(out[k] + 3e4)).min + num(off[k]);
  return out;
}
// Days you can still log Uber for: this whole week, plus anything inside the 48 hour window.
export const uberDays = (c, today) => today < c.start ? [] : allDates(c).filter(d => d <= today && (weekNo(c, d) === weekNo(c, today) || diffDays(d, today) <= 2));
export const bedTarget = (c, d) => prayerTimes(c, d).isha < 22 * 60 ? 22 * 60 : 23 * 60;

/* ---------- lookups ---------- */
const day = (S, d) => S.days[d] || {};
export const isLogged = x => !!x && (Object.values(x.prayers || {}).some(Boolean) || Object.values(x.hours || {}).some(h => h > 0) || Object.values(x.counts || {}).some(n => n > 0)
  || ['tahajjud', 'stretch', 'walk', 'wake', 'bed', 'clean', 'gym', 'sunday', 'challenge', 'penaltyDone'].some(k => x[k]) || num(x.sleepH) > 0 || num(x.uber) > 0);
export const liveTx = S => S.tx.filter(t => !t.deleted);
export const takeoutIn = (S, dates) => r2(liveTx(S).filter(t => t.takeout && dates.includes(t.date)).reduce((a, t) => a + num(t.amount), 0));
export const sumDays = (S, dates, f) => r2(dates.reduce((a, d) => a + num(f(day(S, d))), 0));
export const allDates = c => Array.from({ length: totalDays(c) }, (_, i) => addDays(c.start, i));
export const bossDoneDate = (S, id) => S.progress?.bosses?.[id]?.doneDate || null;
const bossDown = (S, id, d) => { const x = bossDoneDate(S, id); return !!x && x <= d; };

/* ---------- the ten daily goals, 0.1 of a level each ---------- */
export function uberPace(c, S, date) {
  const wk = weekDates(c, weekNo(c, date)), drive = wk.filter(d => c.driveDays.includes(dow(d)));
  const due = drive.length ? c.uber.weekly * drive.filter(d => d <= date).length / drive.length : c.uber.weekly * (wk.indexOf(date) + 1) / wk.length;
  return { due: r2(due), earned: sumDays(S, wk.filter(d => d <= date), x => x.uber) };
}
export function dailyGoals(c, S, date) {
  const x = day(S, date), h = x.hours || {}, wk = weekDates(c, weekNo(c, date));
  const project = Object.keys(c.projects).filter(k => k !== 'visa').reduce((a, k) => a + num(h[k]), 0);
  const u = uberPace(c, S, date), take = takeoutIn(S, wk.filter(d => d <= date));
  const g = (id, label, pct) => ({ id, label, pct: clamp(pct), done: pct >= 0.999 });
  return [
    g('prayers', 'Five prayers', PRAYERS.filter(p => x.prayers?.[p]).length / 5),
    g('wake', 'Up at 5:00 am', x.wake ? 1 : 0),
    g('sleep', 'At least 6 hours of sleep', num(x.sleepH) >= 6 ? 1 : 0),
    g('stretch', '15 min stretching', x.stretch ? 1 : 0),
    g('visa', `1 hour on ${c.projects.visa.name}`, bossDown(S, 'visa', date) ? 1 : num(h.visa)),
    g('project', '1 hour on a project', project),
    g('uber', `Uber, $${c.uber.daily || 60} or on pace`, u.due === 0 ? 1 : Math.max(u.earned / u.due, num(x.uber) / (c.uber.daily || 60))),
    g('clean', 'Clean food', x.clean && take <= c.takeoutWeekly ? 1 : 0),
    g('walk', '30 min walk after dinner', x.walk ? 1 : 0),
    g('bed', `In bed by ${hhmm(bedTarget(c, date))}`, x.bed ? 1 : 0),
  ];
}
export function dayScore(c, S, date) {
  const x = S.days[date];
  if (!isLogged(x)) return { base: 0, bonus: 0, total: 0, logged: false };
  const base = r2(dailyGoals(c, S, date).reduce((a, g) => a + g.pct, 0) / 10), bonus = x.tahajjud ? 0.2 : 0;
  return { base, bonus, total: r2(base + bonus), logged: true };
}

/* ---------- weekly gate ---------- */
export function weekStatus(c, S, w) {
  const dates = weekDates(c, w), last = dates[dates.length - 1], hrs = k => sumDays(S, dates, x => x.hours?.[k]);
  const t = [{ id: 'gym', label: 'Gym sessions', value: dates.filter(d => day(S, d).gym).length, target: 3, unit: '' }];
  // A config can set different project hours for one week, for example a launch week.
  for (const [k, p] of Object.entries(c.projects)) { const hours = c.weekTargets?.[w]?.[k] ?? p.weekly; if (hours) t.push({ id: k, label: p.name, value: hrs(k), target: hours, unit: 'h', waived: bossDown(S, k, last) }); }
  for (const k of c.counts || []) t.push({ id: k.id, label: k.name, value: sumDays(S, dates, x => x.counts?.[k.id]), target: k.weekly, unit: '', count: true });
  const uber = sumDays(S, dates, x => x.uber);
  t.push({ id: 'uber', label: 'Uber earnings', value: uber, target: c.uber.weekly, unit: '$' });
  t.forEach(x => { x.done = !!x.waived || x.value >= x.target; });
  const bonuses = [
    { id: 'sunday', label: 'Sunday exercise, or padel any day', done: dates.some(d => day(S, d).sunday) },
    { id: 'uberBonus', label: `Uber reaches $${c.uber.bonus}`, done: uber >= c.uber.bonus },
  ];
  return { w, dates, targets: t, bonuses, bonus: r2(bonuses.filter(b => b.done).length * 0.2), cleared: t.every(x => x.done) };
}

/* ---------- level ---------- */
export function levelReport(c, S, today) {
  const dates = allDates(c).filter(d => d <= today), hist = [], penalties = {};
  let level = 1, streak = 0, best = 0, prevW = -1;
  const wk = {};
  dates.forEach((d, i) => {
    const s = dayScore(c, S, d); let delta = s.total, lost = 0;
    if (i > 0 && penalties[d] && d < today && !day(S, d).penaltyDone) lost = 0.5;
    const w = weekNo(c, d);
    if (w !== prevW) { wk[w] = weekStatus(c, S, w).bonus; prevW = w; }
    const isLastOfWeek = d === today || diffDays(c.start, d) % 7 === 6 || d === c.end;
    const wb = isLastOfWeek ? wk[w] : 0;
    level = Math.max(1, r2(level + delta + wb - lost));
    if (d < today || s.base >= 0.5) { streak = s.base >= 0.5 ? streak + 1 : 0; best = Math.max(best, streak); }
    if (s.base < 0.5 && addDays(d, 1) <= c.end && d < today) penalties[addDays(d, 1)] = penaltyFor(c, d);
    hist.push({ date: d, ...s, weekBonus: wb, lost, level });
  });
  const left = Math.max(0, totalDays(c) - dates.filter(d => d < today).length);
  const before = hist.length && hist[hist.length - 1].date === today ? (hist[hist.length - 2]?.level ?? 1) : level;
  return { level, rank: rankOf(level), hist, penalties, streak, best, daysLeft: left,
    need: left ? r2(Math.max(0, c.levelTarget - before) / left) : 0, reached: level >= c.levelTarget };
}
export const rankOf = l => RANKS.reduce((a, [n, r]) => Math.floor(l) >= n ? r : a, 'E');
export const penaltyFor = (c, failedDate) => c.penalties[(dayNo(c, failedDate) - 1) % c.penalties.length];

/* ---------- character stats, 0 to 100, from what was logged ---------- */
export function stats(c, S, today) {
  const ds = allDates(c).filter(d => d <= today && (d < today || isLogged(S.days[d]))), n = ds.length;
  if (!n) return { Faith: 0, Body: 0, Discipline: 0, Craft: 0, Wealth: 0 };
  const avg = ids => Math.round(100 * ds.reduce((a, d) => {
    if (!isLogged(S.days[d])) return a;
    const g = dailyGoals(c, S, d); return a + ids.reduce((b, i) => b + g.find(x => x.id === i).pct, 0) / ids.length;
  }, 0) / n);
  const earned = sumDays(S, ds, x => x.uber), due = c.uber.weekly / 7 * n;
  return { Faith: avg(['prayers']), Body: avg(['stretch', 'walk', 'sleep']), Discipline: avg(['wake', 'bed', 'clean']),
    Craft: avg(['visa', 'project']), Wealth: Math.round(100 * clamp(earned / due)) };
}

/* ---------- bosses ---------- */
export function bossStatus(c, S, b) {
  const p = S.progress?.bosses?.[b.id] || {}, all = allDates(c); let parts;
  if (b.type === 'steps') parts = b.steps.map((s, i) => ({ label: s, value: p.steps?.[i] ? 1 : 0, target: 1 }));
  else if (b.type === 'counts') parts = b.counts.map(k => ({ ...k, value: num(p.counts?.[k.id]) }));
  else if (b.type === 'uber') parts = [{ label: 'Earned', value: sumDays(S, all, x => x.uber), target: b.target, unit: '$' }];
  else if (b.type === 'savings') parts = [{ label: 'Balance', value: num(accountBalance(c, S, c.accounts[0], '9999').amount), target: b.target, unit: '$' }];
  const pct = parts.reduce((a, x) => a + clamp(x.value / x.target), 0) / parts.length;
  return { parts, pct, done: pct >= 0.9999 };
}

/* ---------- money ---------- */
// Every entry is money out (the default), money in, or a move between accounts.
export const typeOf = t => t.type || 'out';
export const entryTime = t => t.at ? Date.parse(t.at) : parseInt(String(t.id).slice(0, 8), 36) || 0;
// The newest balance you set for an account is the truth. Only entries after it change the number.
export function accountBalance(c, S, acc, today) {
  const snap = (S.progress?.balances || []).filter(b => (b.account || c.accounts[0]) === acc && b.date <= today)
    .sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0))[0];
  const counts = t => t.date <= today && (!snap || t.date > snap.date || (t.date === snap.date && !!snap.at && entryTime(t) > Date.parse(snap.at)));
  let amount = num(snap?.amount), n = 0;
  for (const t of liveTx(S)) { if (!counts(t)) continue; const k = typeOf(t), a = num(t.amount);
    if (t.account === acc) { amount += k === 'in' ? a : -a; n++; } if (k === 'move' && t.to === acc) { amount += a; n++; } }
  return { account: acc, amount: r2(amount), set: !!snap, used: !!snap || n > 0, since: snap?.date || null };
}
export const accountsNow = (c, S, today) => c.accounts.map(a => accountBalance(c, S, a, today));
export const totalMoney = (c, S, today) => r2(accountsNow(c, S, today).reduce((a, x) => a + x.amount, 0));
export function flow(c, S, month, today = '9999') {
  const tx = liveTx(S).filter(t => t.date >= c.start && t.date <= today && budgetMonth(c, t.date) === month), sum = k => r2(tx.filter(t => typeOf(t) === k).reduce((a, t) => a + num(t.amount), 0));
  return { in: sum('in'), out: sum('out'), net: r2(sum('in') - sum('out')) };
}
export function activityDays(S, only) {
  const m = new Map(); for (const t of liveTx(S)) if (!only || typeOf(t) === only) m.set(t.date, [...(m.get(t.date) || []), t]);
  const sum = (l, k) => r2(l.filter(t => typeOf(t) === k).reduce((a, t) => a + num(t.amount), 0));
  return [...m].sort((a, b) => a[0] < b[0] ? 1 : -1).map(([date, l]) => ({ date, items: l.sort((a, b) => entryTime(b) - entryTime(a)), in: sum(l, 'in'), out: sum(l, 'out') }));
}
/* paydays: every 14 days from the one you set */
const gotPaid = (c, S, p) => liveTx(S).some(t => typeOf(t) === 'in' && t.cat === 'salary' && t.date >= addDays(p, -4) && t.date < addDays(p, 10))
  || (S.progress?.balances || []).some(b => (b.account || c.accounts[0]) === c.accounts[0] && b.date > p);
export function paydays(c) { const out = []; if (c.nextPayday) for (let p = c.nextPayday; p <= c.end; p = addDays(p, 14)) out.push(p); return out; }
export const salaryDue = (c, S, today) => paydays(c).filter(p => p <= today && !gotPaid(c, S, p)).pop() || null;
export const comingPayday = (c, S, today) => paydays(c).find(p => p >= today && !gotPaid(c, S, p)) || null;
export function untilPayday(c, S, today) {
  const p = comingPayday(c, S, today); if (!p || p === today) return null; const paid = S.progress?.debtsPaid || {};
  const debts = r2(c.debts.filter(d => !paid[d.id] && d.due < p).reduce((a, d) => a + d.amount, 0)), days = diffDays(today, p), have = r2(totalMoney(c, S, today) - debts);
  return { payday: p, days, debts, have, perDay: r2(Math.max(0, have) / days) };
}
export const budgetTotal = c => r2(c.budget.reduce((a, b) => a + b.monthly, 0));
// Budgets are monthly. When the challenge starts late in a month, those few days join the next month's budget.
export function budgetMonth(c, date) {
  const first = c.start.slice(0, 7), next = addDays(first + '-01', 32).slice(0, 7);
  return +c.start.slice(8) > 15 && date.slice(0, 7) <= first ? next : date.slice(0, 7);
}
export const budgetMonths = c => [...new Set(allDates(c).map(d => budgetMonth(c, d)))];
export function monthBudget(c, S, month, upTo = '9999') {
  const tx = liveTx(S).filter(t => t.date >= c.start && t.date <= upTo && budgetMonth(c, t.date) === month);
  return c.budget.map(b => { const mine = tx.filter(t => t.cat === b.id), spent = r2(mine.reduce((a, t) => a + num(t.amount), 0)), done = !!b.fixed && (mine.some(t => t.bill) || spent >= b.monthly);
    return { ...b, spent, left: r2(b.monthly - spent), done, toCome: done ? 0 : Math.max(0, r2(b.monthly - spent)) }; });
}
// When the challenge ends early in a month, only that share of the month's budget belongs to it.
const monthShare = (c, m) => m !== c.end.slice(0, 7) ? 1 : +c.end.slice(8) / diffDays(m + '-01', addDays(m + '-01', 32).slice(0, 7) + '-01');
export function projection(c, S, today) {
  if (!c.nextPayday || !accountsNow(c, S, today).some(a => a.used)) return null;
  const have = totalMoney(c, S, today), pays = paydays(c).filter(p => !gotPaid(c, S, p) && (p >= today || p === salaryDue(c, S, today))).length, pay = r2(pays * c.salaryFortnight);
  const from = budgetMonth(c, today < c.start ? c.start : today), bills = r2(budgetMonths(c).filter(m => m >= from).reduce((a, m) => a + monthShare(c, m) * monthBudget(c, S, m, today).reduce((z, b) => z + b.toCome, 0), 0));
  const paid = S.progress?.debtsPaid || {}, debts = r2(c.debts.filter(d => !paid[d.id] && d.due <= c.end).reduce((a, d) => a + d.amount, 0)), u = uberMoney(c, S);
  const uberLeft = r2(Math.max(0, Math.max(c.uber.weekly * totalDays(c) / 7, u.earned) - u.banked)), end = r2(have + pay - bills - debts + uberLeft);
  return { have, pays, pay, bills, debts, uberLeft, end, gap: r2(end - c.savingsTarget) };
}
export function uberMoney(c, S) {
  const earned = sumDays(S, allDates(c), x => x.uber), banked = r2(liveTx(S).filter(t => typeOf(t) === 'in' && t.cat === 'uber').reduce((a, t) => a + num(t.amount), 0));
  return { earned, banked, waiting: r2(Math.max(0, earned - banked)) };
}

/* ---------- office days and the day's timetable ---------- */
export const isWorkday = (c, S, d) => !!c.work && (S.days[d]?.off != null ? !S.days[d].off : c.work.days.includes(dow(d)) && !(c.holidays || []).includes(d));
export const gymFirst = (c, S, d) => c.gymDays.includes(dow(d)) && !!(S.days[d]?.gymFirst ?? c.gymFirst);
export function dayPlan(c, S, d) {
  const work = isWorkday(c, S, d), drive = c.driveDays.includes(dow(d)), gym = c.gymDays.includes(dow(d)), t = prayerTimes(c, d), wkend = [0, 6].includes(dow(d)), push = !!c.weekTargets?.[weekNo(c, d)];
  const focus = c.projects[c.challenges[dayNo(c, d) - 1].focus].name, out = [], add = (at, label) => out.push({ at, label });
  add(300, t.fajr > 300 ? `Up and stretch. Fajr from ${hhmm(t.fajr)}` : 'Up, Fajr, stretch');
  const visa = `1 hour on ${c.projects.visa.name}`, first = gymFirst(c, S, d);
  if (first) {
    add(330, 'Gym');
    if (work) {
      const e = c.work.end; add(420, 'Get ready and travel'); add(c.work.start, `Office. Dhuhr from ${hhmm(t.dhuhr)}, Asr from ${hhmm(t.asr)}`); add(e + 30, visa);
      if (drive) { add(e + 90, `Uber. The hour on ${focus} won't fit tonight, so catch up later this week`); add(1305, 'Dinner done, 30 min walk'); }
      else { add(e + 90, `1 hour on ${focus}`); add(e + 150, 'Dinner'); add(e + 180, '30 min walk'); }
    } else {
      add(420, visa); add(480, dow(d) === 6 ? `3 project hours, ${focus} first` : `1 hour on ${focus}`);
      if (drive) add(690, 'Uber, lunch into afternoon'); add(1140, 'Dinner'); add(1185, '30 min walk');
    }
  } else add(330, visa);
  if (first) { /* planned above */ } else if (work) {
    add(390, `1 hour on ${focus}`); add(450, 'Get ready and travel'); add(c.work.start, `Office. Dhuhr from ${hhmm(t.dhuhr)}, Asr from ${hhmm(t.asr)}`);
    const e = c.work.end;
    if (gym) add(e + 30, 'Gym');
    if (drive) add(e + (gym ? 105 : 30), 'Uber');
    if (drive) add(1305, 'Dinner done, 30 min walk'); else { add(e + (gym ? 105 : 30), 'Dinner'); add(e + (gym ? 150 : 75), '30 min walk'); if (!gym) add(1185, c.counts?.length ? 'Job applications' : 'Free, or catch up'); }
  } else {
    add(390, wkend ? (dow(d) === 6 ? `3 project hours, ${focus} first` : push ? `4 project hours on ${focus}` : '4 project hours, one on each') : push ? `5 hours on ${focus}, with breaks` : `1 hour on ${focus}`);
    if (!wkend && c.counts?.length) add(push ? 750 : 570, 'Job applications');
    if (gym) add(600, 'Gym'); if (drive) add(690, 'Uber, lunch into afternoon');
    if (dow(d) === 0) add(990, 'Exercise or padel for the bonus');
    add(1140, 'Dinner'); add(1185, '30 min walk');
  }
  add(t.maghrib, 'Maghrib'); add(t.isha, 'Isha'); add(bedTarget(c, d), 'In bed');
  return out.sort((a, b) => a.at - b.at);
}

/* ---------- reminders ---------- */
export function remindersFor(c, S, date) {
  if (date < c.start || date > c.end) return [];
  const x = day(S, date), t = prayerTimes(c, date), h = x.hours || {}, out = [], G = dailyGoals(c, S, date);
  const add = (key, group, at, title, body, skip) => { if (!skip && c.reminders?.[group] !== false) out.push({ key, group, at, title, body }); };
  const ch = c.challenges[dayNo(c, date) - 1], rep = levelReport(c, S, date), pen = rep.penalties[date], yday = addDays(date, -1);
  const work = isWorkday(c, S, date), drive = c.driveDays.includes(dow(date)), gymDay = c.gymDays.includes(dow(date)), busy = work && drive, first = gymFirst(c, S, date), late = first && work, visaDone = G.find(g => g.id === 'visa').done;
  add('wake', 'morning', 300, `Day ${dayNo(c, date)}. Level ${rep.level}. Get up.`, `Fajr ${t.fajr > 300 ? `starts ${hhmm(t.fajr)}` : `ends ${hhmm(t.sunrise)}`}. Then 15 minutes of stretching.`, x.wake);
  if (pen) add('penalty', 'morning', 500, 'Penalty quest', `${pen}. Skip it and you lose half a level.`, x.penaltyDone);
  add('visaAm', 'work', first ? 420 : 332, `${c.projects.visa.name}: do the hour now`, work ? 'Finish it before the office and your evening is free.' : 'Before the day fills up.', late || visaDone);
  add('challenge', 'morning', late ? (drive ? 450 : 1165) : first ? 480 : 392, `Today: ${ch.title}`, ch.task, x.challenge);
  if (yday >= c.start) add('yesterday', 'morning', 480, 'Close yesterday', 'Isha or bedtime is not logged for yesterday. Log it if you did it.', day(S, yday).bed && day(S, yday).prayers?.isha);
  const ends = { fajr: t.sunrise, dhuhr: t.asr, asr: t.maghrib, maghrib: t.isha };
  for (const p of PRAYERS) {
    if (p !== 'fajr') add(p, 'prayers', t[p], `${PRAYER_NAMES[p]} has started`, ends[p] ? `Ends ${hhmm(ends[p])}.` : 'Pray, then straight to bed.', x.prayers?.[p]);
    if (ends[p]) add(p + '-last', 'prayers', ends[p] - (p === 'fajr' ? 25 : 30), `${PRAYER_NAMES[p]} ends in ${p === 'fajr' ? 25 : 30} minutes`, 'Not logged yet.', x.prayers?.[p]);
  }
  if (c.driveDays.includes(dow(date))) { const u = uberPace(c, S, date); add('uber', 'work', work ? c.work.end + (first ? 85 : gymDay ? 100 : 10) : 685, 'Drive today', `$${Math.max(0, Math.ceil(u.due - u.earned))} gets you back on pace for the week.`, u.earned >= u.due); }
  if (first) add('gymAm', 'work', 332, 'Gym first', 'Go now. Work hours come after.', x.gym);
  if (gymDay && (work || !first)) add('gym', 'work', work ? c.work.end + 5 : 595, first ? 'Gym is still open' : 'Gym day', 'Three sessions clear the weekly gate.', x.gym);
  add('visa', 'work', late ? 1105 : 1140, `${c.projects.visa.name}: ${Math.round(num(h.visa) * 60)} of 60 minutes`, 'Start the timer and finish the hour.', (busy && !late) || visaDone);
  const apps = weekStatus(c, S, weekNo(c, date)).targets.filter(z => z.count && !z.done);
  if (!drive && !gymDay) add('apps', 'work', work ? 1185 : 570, 'Job applications', `Still to send this week: ${apps.map(z => `${z.target - z.value} ${z.label}`).join(', ')}.`, !apps.length);
  add('walk', 'evening', busy ? 1305 : late ? 1260 : 1215, 'Walk now', '30 minutes after dinner.', x.walk);
  const open = G.filter(g => !g.done), base = dayScore(c, S, date).base;
  add('last', 'evening', 1290, `${open.length} ${open.length === 1 ? 'goal' : 'goals'} open`, base < 0.5 ? `You are at ${base}. Under 0.5 means a penalty quest tomorrow.` : `You are at ${base}. Still open: ${open.slice(0, 3).map(g => g.label).join(', ')}.`, !open.length);
  const bed = bedTarget(c, date); add('bed', 'evening', bed - 10, 'Bed in 10 minutes', `In bed by ${hhmm(bed)}. Up at 5.`, x.bed);
  if (diffDays(c.start, date) % 7 === 6 || date === c.end) { const w = weekStatus(c, S, weekNo(c, date)), o = w.targets.filter(z => !z.done); add('gate', 'work', 600, o.length ? 'Last day for this gate' : 'Gate cleared', o.length ? `Still open: ${o.map(z => z.label).join(', ')}.` : 'Every weekly target is done.'); }
  const tomorrow = addDays(date, 1), paid = S.progress?.debtsPaid || {};
  for (const d of c.debts) if ((d.due === tomorrow || d.due === date) && !paid[d.id]) add('debt-' + d.id + (d.due === date ? '-0' : '-1'), 'money', 510, `${d.name} is due ${d.due === date ? 'today' : 'tomorrow'}`, `$${d.amount.toFixed(2)}`);
  if (c.nextPayday && date >= c.nextPayday && diffDays(c.nextPayday, date) % 14 === 0) add('payday', 'money', 525, 'Payday', 'Move savings first, then update your balance.');
  return out.sort((a, b) => a.at - b.at);
}
export const dueReminders = (c, S, date, min, window = 20) => remindersFor(c, S, date).filter(r => min >= r.at && min < r.at + window);

/* ---------- yes or no streaks: "no" adds a day, "yes" resets, no answer leaves the count alone ---------- */
export function streakOf(c, S, id, today) {
  let now = 0, best = 0, total = 0, missed = 0;
  for (const d of allDates(c).filter(d => d <= today)) { const a = day(S, d).answers?.[id];
    if (a === 'no') { now++; total++; best = Math.max(best, now); } else if (a === 'yes') now = 0; else if (d < today) missed++; }
  return { now, best, total, missed };
}
export const spentOn = (S, dates) => r2(liveTx(S).filter(t => typeOf(t) === 'out' && dates.includes(t.date)).reduce((a, t) => a + num(t.amount), 0));

/* ---------- titles ---------- */
export function titles(c, S, today) {
  const ds = allDates(c).filter(d => d <= today), run = f => { let b = 0, n = 0; ds.forEach(d => { n = f(day(S, d), d) ? n + 1 : 0; b = Math.max(b, n); }); return b; };
  const count = f => ds.filter(d => f(day(S, d), d)).length, cleared = [...Array(Math.ceil(totalDays(c) / 7)).keys()].filter(w => weekStatus(c, S, w).cleared).length;
  const T = (name, how, value, target) => ({ name, how, value: Math.min(value, target), target, got: value >= target });
  return [
    T('First light', 'Fajr 7 days running', run(x => x.prayers?.fajr), 7),
    T('Unbroken', 'All five prayers, 14 days running', run(x => PRAYERS.every(p => x.prayers?.[p])), 14),
    T('Night watch', 'Tahajjud 10 times', count(x => x.tahajjud), 10),
    T('Flawless', 'Five days at a full 1.0', count((x, d) => dayScore(c, S, d).base >= 1), 5),
    T('No debt to the system', '21 days running at 0.5 or better', run((x, d) => dayScore(c, S, d).base >= 0.5), 21),
    T('Iron body', '20 gym sessions', count(x => x.gym), 20),
    T('Gatebreaker', 'Clear 5 weekly gates', cleared, 5),
    T('Challenger', 'Beat 40 daily challenges', count(x => x.challenge), 40),
  ];
}
