import * as E from './engine.js';
import * as DB from './store.js';
const $ = s => document.querySelector(s), root = $('#app');
const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n, d = 0) => (n < 0 ? '-' : '') + '$' + Math.abs(n).toLocaleString('en-AU', { minimumFractionDigits: d, maximumFractionDigits: d });
const cents = n => money(n, Number.isInteger(n) ? 0 : 2);
const fmt = (d, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-AU', { ...o, timeZone: 'UTC' });
const n1 = n => String(Math.round(n * 100) / 100), pc = n => Math.round(n * 100) + '%';
const local = ['localhost', '127.0.0.1'].includes(location.hostname), fake = local && new URLSearchParams(location.search).get('now');
const clock = () => fake ? { date: fake.slice(0, 10), min: +fake.slice(11, 13) * 60 + +fake.slice(14, 16) } : E.localNow(DB.config()?.tz || 'Australia/Melbourne');
let tab = 'today', view = null, projectPick = null, uberDay = null, billId = null, moneyMode = 'out', actFilter = 'all', msg = {}, pushOn = false, confirmId = null;
let c, S, now, today;
const refresh = () => { c = DB.config(); S = DB.state(); now = clock(); today = now.date; };

/* ---------- writes ---------- */
function mutate(f) {
  refresh(); const ref = today < c.start ? c.start : today > c.end ? c.end : today, before = E.levelReport(c, S, ref), wasClear = E.weekStatus(c, S, E.weekNo(c, ref)).cleared;
  f(); refresh(); const beaten = checkBosses(); refresh();
  const after = E.levelReport(c, S, ref), d = Math.round((after.level - before.level) * 100) / 100; render();
  if (after.reached && !before.reached) moment('Level 60', 'You climbed it. Every day of it is on the record.', 'gold');
  else if (beaten) moment('Boss defeated', `${beaten.name} is down.${beaten.id === 'visa' ? ' The daily visa hour and its weekly target are cleared from here on.' : c.projects[beaten.id]?.weekly ? ' Its weekly target is cleared from here on.' : ''}`, 'gold');
  else if (E.weekNo(c, ref) >= 0 && E.weekStatus(c, S, E.weekNo(c, ref)).cleared && !wasClear) moment('Gate cleared', `Week ${E.weekNo(c, ref) + 1}: ${c.gates[E.weekNo(c, ref)].title}. Every weekly target is done.`, 'gold');
  else if (Math.floor(after.level) > Math.floor(before.level)) moment(`Level ${Math.floor(after.level)}`, after.rank !== before.rank ? `You are now rank ${after.rank}.` : `Rank ${after.rank}. ${Math.max(0, c.levelTarget - Math.floor(after.level))} levels to go.`, after.rank !== before.rank ? 'gold' : '');
  else if (d) toast(`${d > 0 ? '+' : ''}${n1(d)} level`);
}
const setDay = (d, f) => mutate(() => { const x = structuredClone(S.days[d] || {}); f(x); DB.save('day', d, x); });
const setProgress = f => mutate(() => { const p = structuredClone(S.progress || {}); f(p); DB.save('progress', 'main', p); });
const setConfig = f => mutate(() => { const x = structuredClone(c); f(x); DB.save('config', 'main', x); });
function checkBosses() {
  let beaten = null; const p = structuredClone(S.progress || {}); p.bosses ||= {}; let dirty = false;
  for (const b of c.bosses) { const st = E.bossStatus(c, S, b), x = p.bosses[b.id] ||= {};
    if (st.done && !x.doneDate) { x.doneDate = today; beaten = b; dirty = true; } else if (!st.done && x.doneDate) { delete x.doneDate; dirty = true; } }
  if (dirty) DB.save('progress', 'main', p); return beaten;
}
let toastT; function toast(t) { const e = $('#toast'); e.textContent = t; e.className = 'on'; clearTimeout(toastT); toastT = setTimeout(() => { e.className = ''; }, 2200); }
function moment(title, body, tone) { const d = $('#moment'); d.className = tone; d.innerHTML = `<div class="burst" aria-hidden="true"></div><h2>${h(title)}</h2><p>${h(body)}</p><button class="btn" data-a="closeMoment" autofocus>Keep going</button>`; if (!d.open) d.showModal(); }

/* ---------- pieces ---------- */
const bar = (v, cls = '') => `<div class="bar ${cls}"><i style="width:${Math.min(100, Math.max(0, v * 100))}%"></i></div>`;
const tick = (a, on, label, sub = '', dis = false, cls = '') => `<button class="tick ${on ? 'on' : ''} ${cls}" data-a="${a}" aria-pressed="${!!on}" ${dis ? 'disabled' : ''}><span class="box" aria-hidden="true"></span><span><b>${h(label)}</b>${sub ? `<small>${h(sub)}</small>` : ''}</span></button>`;
// Original abstract scenes, one per project. Decoration only.
const scenes = {
  visa: ['#7a1f3d', '#1b2a6b', '<circle cx="300" cy="150" r="105" fill="#fff" opacity=".1"/><path d="M-10 190C90 40 230 30 410 90" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="2 12" stroke-linecap="round" opacity=".8"/><circle cx="62" cy="121" r="7" fill="#fff"/><circle cx="330" cy="66" r="7" fill="#fff"/>'],
  derma: ['#0b6b5f', '#0c2b45', '<g fill="none" stroke="#fff" stroke-width="2" opacity=".55"><circle cx="300" cy="90" r="22"/><circle cx="300" cy="90" r="48"/><circle cx="300" cy="90" r="78"/><circle cx="300" cy="90" r="112"/></g><circle cx="300" cy="90" r="9" fill="#fff"/>'],
  coursera: ['#1f4fb8', '#27104d', '<g fill="#fff"><path d="M210 170h190v40H210z" opacity=".14"/><path d="M245 130h155v40H245z" opacity=".22"/><path d="M280 90h120v40H280z" opacity=".32"/><path d="M315 50h85v40h-85z" opacity=".45"/></g>'],
  youtube: ['#c2410c', '#5b0f2e', '<g fill="#fff"><rect x="220" y="96" width="78" height="54" rx="9" opacity=".22"/><rect x="248" y="58" width="104" height="70" rx="11" opacity=".3"/><rect x="306" y="96" width="120" height="84" rx="13" opacity=".42"/></g>'],
  vermit: ['#8a6a00', '#1c2418', '<g fill="#fff" opacity=".55"><path d="M222 118h10v52h-10zM252 92h10v58h-10zM282 104h10v40h-10zM312 60h10v66h-10zM342 38h10v58h-10zM372 22h10v50h-10z"/></g><path d="M215 160C260 120 300 130 390 34" fill="none" stroke="#fff" stroke-width="3"/>'],
  savings: ['#14703a', '#0a2540', '<g fill="#fff"><ellipse cx="318" cy="158" rx="58" ry="15" opacity=".25"/><ellipse cx="318" cy="134" rx="58" ry="15" opacity=".35"/><ellipse cx="318" cy="110" rx="58" ry="15" opacity=".45"/><ellipse cx="318" cy="86" rx="58" ry="15" opacity=".6"/></g>'],
  uber: ['#3a3f4b', '#101319', '<path d="M250 210L316 40h16l66 170z" fill="#fff" opacity=".16"/><path d="M324 52v18M324 88v26M324 134v34" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".8"/>'],
  omer: ['#5b21b6', '#14213d', '<g stroke="#fff" stroke-width="2" opacity=".6"><path d="M240 60l70 50 62-60M310 110l-44 58M310 110l70 46"/></g><g fill="#fff"><circle cx="240" cy="60" r="8"/><circle cx="310" cy="110" r="13"/><circle cx="372" cy="50" r="8"/><circle cx="266" cy="168" r="8"/><circle cx="380" cy="156" r="8"/></g>'],
};
const art = k => { const [a, b, m] = scenes[k] || scenes.omer; return `<svg class="art" viewBox="0 0 400 200" preserveAspectRatio="xMaxYMid slice" style="background:linear-gradient(120deg,${b},${a})" aria-hidden="true">${m}</svg>`; };
const shade = v => v >= 0.95 ? 4 : v >= 0.75 ? 3 : v >= 0.5 ? 2 : v > 0 ? 1 : 0;
function grid(rep) {
  const hist = Object.fromEntries(rep.hist.map(x => [x.date, x]));
  return `<div class="graph"><div class="gd" aria-hidden="true">${[0, 2, 4, 6].map(i => `<span>${fmt(E.addDays(c.start, i), { weekday: 'short' })}</span>`).join('')}</div><div class="gg">${E.allDates(c).map(d => { const x = hist[d], b = x?.base || 0; return `<button data-a="goto:${d}" class="q${shade(b)} ${d === today ? 'cur' : ''} ${x && d < today && b < 0.5 ? 'miss' : ''}" ${d > today ? 'disabled' : ''} title="${fmt(d)}: ${x ? n1(x.base) : 'not yet'}" aria-label="${fmt(d)}: ${x ? n1(x.base) : 'not yet'}"></button>`; }).join('')}</div></div>
  <div class="legend"><span>${rep.hist.filter(x => x.base >= 0.5).length} of 63 days past the line</span><span>Less <i class="q0"></i><i class="q1"></i><i class="q2"></i><i class="q3"></i><i class="q4"></i> More</span></div>`;
}
const syncLabel = () => ({ local: 'Saved on this device only', saved: 'Synced', syncing: 'Syncing', offline: 'Offline, saved on this device', signedOut: 'Sign in to sync' }[DB.sync.state]);
function hero(rep) {
  const day = Math.min(E.totalDays(c), Math.max(0, E.dayNo(c, today))), pace = 1 + Math.max(0, day - 1) * 59 / 63, at = l => Math.min(100, Math.max(0, l / 60 * 100));
  return `<header class="hero"><div class="lv"><h2><span>Level</span> <b class="lvn">${n1(rep.level)}</b></h2><span class="tag">Rank ${rep.rank}</span><span class="day">${today < c.start ? `Starts ${fmt(c.start)}` : today > c.end ? 'Challenge finished' : `Day ${day} of ${E.totalDays(c)}`}</span></div>
  <div class="climb" role="img" aria-label="Level ${n1(rep.level)} of 60. On pace would be level ${n1(pace)}."><i style="width:${at(rep.level)}%"></i><u style="left:${at(pace)}%"></u></div>
  <p class="need">${rep.reached ? 'Level 60 reached. Everything from here is prestige.' : today > c.end ? `You finished at level ${n1(rep.level)}.` : rep.need > 1.2 ? `Level 60 now needs ${rep.need} a day. Out of reach without a big run, so chase the highest level you can.` : `Average ${rep.need} a day from here reaches level 60.`}</p></header>`;
}
const iconPaths = { today: 'M5 12l4 4 10-10M4 20h16', gate: 'M5 21V9a7 7 0 0 1 14 0v12M9 21v-9a3 3 0 0 1 6 0v9', bosses: 'M12 3l7 4v5c0 5-3 7.500-7 9-4-1.500-7-4-7-9V7z M9 11h.01M15 11h.01M9.500 15h5', money: 'M4 7h16v11H4zM4 11h16M8 15h3', status: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 21c0-4 3-6 7-6s7 2 7 6' };
const nav = () => `<nav aria-label="Main"><span class="brand">Ascend 60</span>${[['today', 'Today'], ['gate', 'Gate'], ['bosses', 'Bosses'], ['money', 'Money'], ['status', 'Status']].map(([k, l]) => `<button data-a="tab:${k}" ${tab === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${iconPaths[k]}"/></svg>${l}</button>`).join('')}</nav>`;

/* ---------- today ---------- */
function mins(x) { return Math.round((x || 0) * 60); }
function timerCard(d, x, dis) {
  const t = S.progress.timer, run = t && !t.stop, ch = c.challenges[E.dayNo(c, d) - 1], pick = projectPick || ch.focus, visaDown = E.bossDoneDate(S, 'visa');
  const el = run ? Math.min(180, Math.floor((Date.now() - Date.parse(t.start)) / 6e4)) : 0;
  const row = (k, extra = '') => `<div class="work"><div class="wh"><b>${h(k === 'visa' ? c.projects.visa.name : 'Project hour')}</b><span>${k === 'visa' && visaDown ? 'Boss beaten, goal cleared' : `${k === 'visa' ? mins(x.hours?.visa) : Object.keys(c.projects).filter(p => p !== 'visa').reduce((a, p) => a + mins(x.hours?.[p]), 0)} of 60 min`}</span></div>${bar(k === 'visa' ? (visaDown ? 1 : x.hours?.visa || 0) : Object.keys(c.projects).filter(p => p !== 'visa').reduce((a, p) => a + (x.hours?.[p] || 0), 0))}${extra}
    <div class="row">${run && (k === 'visa' ? t.project === 'visa' : t.project !== 'visa') ? `<button class="btn stop" data-a="stop">Stop ${h(c.projects[t.project].name)}, <span id="el">${el}</span> min</button>` : `<button class="btn" data-a="start:${k === 'visa' ? 'visa' : pick}" ${dis || run || d !== today ? 'disabled' : ''}>Start timer</button>`}
    <button class="btn quiet" data-a="hrs:${k === 'visa' ? 'visa' : pick}:-15" ${dis ? 'disabled' : ''} aria-label="Remove 15 minutes">−15</button><button class="btn quiet" data-a="hrs:${k === 'visa' ? 'visa' : pick}:15" ${dis ? 'disabled' : ''} aria-label="Add 15 minutes">+15</button><button class="btn quiet" data-a="hrs:${k === 'visa' ? 'visa' : pick}:60" ${dis ? 'disabled' : ''} aria-label="Add 60 minutes">+60</button></div></div>`;
  return row('visa') + row('project', `<div class="chips" role="group" aria-label="Project">${Object.entries(c.projects).filter(([k]) => k !== 'visa').map(([k, p]) => `<button class="chip" data-a="pick:${k}" aria-pressed="${k === pick}">${h(p.name)}${mins(x.hours?.[k]) ? ` ${mins(x.hours[k])}m` : ''}</button>`).join('')}</div>`);
}
function uberCard(d, u, w, goal) {
  const days = E.uberDays(c, today), sel = days.includes(uberDay) ? uberDay : days.includes(d) ? d : days[days.length - 1], total = w.targets.find(t => t.id === 'uber').value;
  const log = w.dates.flatMap(z => (S.days[z]?.uberLog || []).map(e => ({ ...e, day: z })));
  return `<div class="work"><div class="wh"><b>Uber</b><span>${goal.done ? 'Goal done for this day' : `$${c.uber.daily || 60} this day, or ${cents(u.due)} so far this week`}</span></div>${bar(goal.pct)}
  <div class="week" role="group" aria-label="Uber earnings by day">${w.dates.map(z => `<button data-a="ud:${z}" aria-pressed="${z === sel}" class="${S.days[z]?.uber ? 'has' : ''}" ${days.includes(z) ? '' : 'disabled'}><small>${fmt(z, { weekday: 'short' })}${c.driveDays.includes(E.dow(z)) ? ' •' : ''}</small><b>${S.days[z]?.uber ? money(S.days[z].uber) : '$0'}</b></button>`).join('')}</div>
  <p class="dim">${cents(total)} of ${money(c.uber.weekly)} this week. ${total >= c.uber.weekly ? 'Weekly target met.' : `${cents(Math.round((c.uber.weekly - total) * 100) / 100)} to go.`} Dots mark your driving days.</p>
  ${sel ? `<form data-f="uber" data-day="${sel}" class="form"><label class="field">Earned on ${fmt(sel, { weekday: 'long' })}<span class="cash">$<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" required></span></label><label class="field">Note, optional<input name="note" maxlength="80"></label><div class="row two"><button class="btn">Add earnings</button><button type="button" class="btn quiet" data-a="u60:${sel}">Add $${c.uber.daily || 60}</button></div></form>` : ''}
  ${log.map(e => `<div class="line"><span><b>${fmt(e.day)}</b>${e.note ? `<small>${h(e.note)}</small>` : ''}</span><span>${money(e.amount, 2)}</span>${days.includes(e.day) ? `<button class="btn quiet" data-a="udel:${e.day}:${e.id}">Remove</button>` : ''}</div>`).join('')}</div>`;
}
const setUber = (d, f) => setDay(d, x => { x.uberLog = f(x.uberLog || []); x.uber = Math.round(x.uberLog.reduce((a, e) => a + e.amount, 0) * 100) / 100; });
const addUber = (d, amount, note) => { if (E.uberDays(c, today).includes(d) && amount > 0) setUber(d, l => [...l, { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), amount: Math.round(amount * 100) / 100, note: note || '' }]); };
function streakCard(d, dis) {
  return (c.streaks || []).map(k => { const st = E.streakOf(c, S, k.id, today), ask = (z, off) => { const a = S.days[z]?.answers?.[k.id]; return `<div class="ask"><p>${h(`${k.question} ${z === today ? 'today' : `on ${fmt(z, { weekday: 'long', day: 'numeric', month: 'long' })}`}?`)}</p><div class="row"><button class="btn quiet" data-a="ans:${z}:${k.id}:no" aria-pressed="${a === 'no'}" ${off ? 'disabled' : ''}>No, add the day</button><button class="btn quiet" data-a="ans:${z}:${k.id}:yes" aria-pressed="${a === 'yes'}" ${off ? 'disabled' : ''}>Yes, reset</button></div></div>`; };
    const y = E.addDays(d, -1), askY = d === today && y >= c.start && !S.days[y]?.answers?.[k.id];
    return `<section class="panel"><div class="wh"><h2>${h(k.name)}</h2><span>Best ${st.best}</span></div><p class="count1"><b>${st.now}</b> ${st.now === 1 ? 'day' : 'days'}</p>${askY ? ask(y, dis) : ''}${ask(d, dis)}</section>`; }).join('');
}
function countCard(x, w, dis) {
  if (!c.counts?.length) return '';
  const T = w.targets.filter(t => t.count), sum = f => T.reduce((a, t) => a + f(t), 0);
  return `<section class="panel"><div class="wh"><h2>Job applications</h2><span>${sum(t => t.value)} of ${sum(t => t.target)} this week</span></div>${T.map(t => `<div class="job"><span><b>${h(t.label)}</b><small>${t.value} of ${t.target}</small></span><button class="btn quiet" data-a="app:${t.id}:-1" ${dis || !x.counts?.[t.id] ? 'disabled' : ''} aria-label="One less, ${h(t.label)}">−</button><button class="btn quiet" data-a="app:${t.id}:1" ${dis ? 'disabled' : ''} aria-label="One more, ${h(t.label)}">+</button>${bar(t.value / t.target)}</div>`).join('')}</section>`;
}
function billboard(d, x, ch, dis) {
  const t = S.progress.timer, on = t?.project === ch.focus;
  return `<section class="bill">${art(ch.focus)}<div class="bt"><h2>${h(ch.title)}</h2><p>${h(ch.task)}</p><div class="row">${on ? `<button class="btn stop" data-a="stop">Stop timer</button>` : `<button class="btn" data-a="start:${ch.focus}" ${dis || t || d !== today ? 'disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.500v15l12-7.500z"/></svg>Start ${h(c.projects[ch.focus].name)}</button>`}<button class="btn glass ${x.challenge ? 'done' : ''}" data-a="t:challenge" aria-pressed="${!!x.challenge}" ${dis ? 'disabled' : ''}>${x.challenge ? 'Beaten' : 'Mark as beaten'}</button></div></div></section>`;
}
function todayView(rep) {
  const lim = today < c.start ? c.start : today > c.end ? c.end : today; view = view && view >= c.start && view <= lim ? view : lim;
  const d = view, x = S.days[d] || {}, dis = today < c.start || E.diffDays(d, today) > 2, G = E.dailyGoals(c, S, d), sc = E.dayScore(c, S, d), g = id => G.find(z => z.id === id);
  const t = E.prayerTimes(c, d), ch = c.challenges[E.dayNo(c, d) - 1], pen = rep.penalties[d], u = E.uberPace(c, S, d), w = E.weekStatus(c, S, E.weekNo(c, d)), take = E.takeoutIn(S, w.dates.filter(z => z <= d));
  const y = E.addDays(d, -1), yx = S.days[y] || {}, askY = d === today && y >= c.start && !(yx.bed && yx.prayers?.isha), isGym = c.gymDays.includes(E.dow(d));
  const setup = [!c.nextPayday && ['Set your next payday', 'Shows if you will reach your savings target', 'money'], DB.cloud && DB.pushSupported() && !pushOn && ['Turn on reminders', 'On this device', 'status'], /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone && ['Add to your Home Screen', 'Needed for reminders on iPhone', 'status']].filter(Boolean);
  const plan = E.dayPlan(c, S, d), nextUp = d === today ? plan.find(z => z.at > now.min) : null;
  const nextP = d === today ? E.PRAYERS.find(p => t[p] > now.min) : null;
  return `<div class="daynav"><button class="btn quiet" data-a="day:-1" ${d <= c.start ? 'disabled' : ''} aria-label="Previous day">‹</button><h1>${d === today ? 'Today' : fmt(d, { weekday: 'long' })}<small>${fmt(d, { day: 'numeric', month: 'long' })}</small></h1><button class="btn quiet" data-a="day:1" ${d >= lim ? 'disabled' : ''} aria-label="Next day">›</button></div>
  ${today < c.start ? `<p class="note">This is a preview of day 1. Logging opens on ${fmt(c.start)}.</p>` : dis ? '<p class="note">Days lock after 48 hours. This one is read-only.</p>' : ''}
  ${billboard(d, x, ch, dis)}
  ${setup.length ? `<section class="panel"><h2>Finish setting up</h2>${setup.map(([l, w, k]) => `<div class="line"><span><b>${l}</b><small>${w}</small></span><button class="btn quiet" data-a="tab:${k}">Open</button></div>`).join('')}</section>` : ''}
  <section class="score"><div class="sh"><b>${n1(sc.base)}${sc.bonus ? ` <em>+${sc.bonus}</em>` : ''}</b><span>of 1 level earned</span></div><div class="dbar"><i style="width:${sc.base * 100}%"></i><u></u></div><p>${sc.base >= 1 ? 'Full level earned.' : sc.base >= 0.5 ? 'Past the penalty line.' : 'Finish under the halfway line and tomorrow brings a penalty quest.'}</p></section>
  ${pen ? `<section class="panel danger"><h2>Penalty quest</h2>${tick('t:penaltyDone', x.penaltyDone, pen, x.penaltyDone ? 'Paid.' : 'Skip it and you lose half a level.', dis)}</section>` : ''}
  ${askY ? `<section class="panel"><h2>Close yesterday</h2><div class="grid2">${tick('y:isha', yx.prayers?.isha, 'Isha', fmt(y))}${tick('y:bed', yx.bed, `In bed by ${E.hhmm(E.bedTarget(c, y))}`, fmt(y))}</div></section>` : ''}
  <details class="panel plan" data-k="plan" ${openD.has('plan') ? 'open' : ''}><summary>${nextUp ? `Next: ${E.hhmm(nextUp.at)}, ${h(nextUp.label)}` : 'Plan for the day'}</summary>${plan.map(z => `<p class="mark ${z === nextUp ? 'cur' : ''}"><span class="wd">${E.hhmm(z.at)}</span>${h(z.label)}</p>`).join('')}${isGym && !dis ? `<div class="chips" role="group" aria-label="Order for this gym day"><button class="chip" data-a="order:1" aria-pressed="${E.gymFirst(c, S, d)}">Gym first</button><button class="chip" data-a="order:" aria-pressed="${!E.gymFirst(c, S, d)}">Work first</button></div>` : ''}${c.work && !dis ? `<button class="btn quiet" data-a="off">${E.isWorkday(c, S, d) ? 'I’m off work this day' : 'I’m working this day'}</button>` : ''}</details>
  <div class="cols"><div>
  <section class="panel"><h2>Work</h2>${timerCard(d, x, dis)}
    ${uberCard(d, u, w, g('uber'))}</section>
  ${countCard(x, w, dis)}
  </div><div>
  <section class="panel"><h2>Prayers</h2><div class="prayers">${E.PRAYERS.map(p => `<button class="pray ${x.prayers?.[p] ? 'on' : ''} ${p === nextP ? 'next' : ''}" data-a="p:${p}" aria-pressed="${!!x.prayers?.[p]}" ${dis ? 'disabled' : ''}><b>${E.PRAYER_NAMES[p]}</b><small>${E.hhmm(t[p])}</small></button>`).join('')}</div>${tick('t:tahajjud', x.tahajjud, 'Tahajjud', 'Bonus, +0.2', dis, 'gold')}</section>
  <section class="panel"><h2>Body and discipline</h2><div class="list">${tick('t:wake', x.wake, 'Up at 5:00 am', '', dis)}
    <div class="tick ${g('sleep').done ? 'on' : ''}"><span class="box" aria-hidden="true"></span><span><b>Slept ${x.sleepH ? `${n1(x.sleepH)} hours` : 'at least 6 hours'}</b></span><span class="step"><button class="btn quiet" data-a="sleep:-0.5" ${dis ? 'disabled' : ''} aria-label="Half an hour less sleep">−</button><button class="btn quiet" data-a="sleep:0.5" ${dis ? 'disabled' : ''} aria-label="Half an hour more sleep">+</button></span></div>
    ${tick('t:stretch', x.stretch, '15 min stretching', 'Morning', dis)}${isGym || x.gym ? tick('t:gym', x.gym, 'Gym session', `Counts for the weekly gate, ${w.targets[0].value} of 3`, dis) : `<button class="link" data-a="t:gym" ${dis ? 'disabled' : ''}>Log a gym session today</button>`}
    ${tick('t:clean', x.clean, 'Clean food', take > c.takeoutWeekly ? `Takeaway is at ${cents(take)}, over the ${money(c.takeoutWeekly)} weekly limit` : `Takeaway this week: ${cents(take)} of ${money(c.takeoutWeekly)}`, dis, take > c.takeoutWeekly ? 'bad' : '')}
    ${tick('t:walk', x.walk, '30 min walk', 'After dinner', dis)}${tick('t:bed', x.bed, `In bed by ${E.hhmm(E.bedTarget(c, d))}`, 'You can log this tomorrow morning', dis)}
    ${tick('t:sunday', x.sunday, 'Sunday exercise or padel', w.bonuses[0].done ? 'Weekly bonus earned' : 'Weekly bonus, +0.2. Padel counts any day.', dis, 'gold')}</div></section>
  <section class="panel"><div class="wh"><h2>Spending</h2><span>${cents(E.spentOn(S, [d]))} ${d === today ? 'today' : 'this day'}</span></div><p>${money(E.totalMoney(c, S, today), 2)} left across your accounts.</p><div class="row"><button class="btn quiet" data-a="addexp">Add an expense</button></div></section>
  ${streakCard(d, dis)}
  </div></div>`;
}

/* ---------- gate ---------- */
function gateView() {
  const cur = Math.min(E.weekNo(c, c.end), Math.max(0, E.weekNo(c, today))), w = E.weekStatus(c, S, cur), g = c.gates[cur], gone = S.progress.gates?.[cur] || {};
  const v = t => t.unit === '$' ? `${cents(t.value)} of ${money(t.target)}` : `${n1(t.value)} of ${t.target}${t.unit}`;
  return `<h1>Week ${cur + 1}: ${h(g.title)}<small>${fmt(w.dates[0])} to ${fmt(w.dates[w.dates.length - 1])}</small></h1>
  <h2 class="rowh">Challenges this week</h2><div class="reel" tabindex="0" role="list" aria-label="Challenges this week">${w.dates.map(d => { const ch = c.challenges[E.dayNo(c, d) - 1], ok = S.days[d]?.challenge; return `<article role="listitem" class="poster ${d === today ? 'cur' : ''}">${art(ch.focus)}<div><small>${d === today ? 'Today' : fmt(d, { weekday: 'long' })}</small><b>${h(ch.title)}</b>${ok ? '<em>Beaten</em>' : ''}</div></article>`; }).join('')}</div>
  <div class="cols"><div><section class="panel ${w.cleared ? 'win' : ''}"><h2>${w.cleared ? 'Gate cleared' : 'Clear every target to pass the gate'}</h2>${w.targets.map(t => `<div class="work"><div class="wh"><b>${h(t.label)}</b><span>${t.waived ? 'Boss beaten' : v(t)}</span></div>${bar(t.waived ? 1 : t.value / t.target, t.done ? 'ok' : '')}</div>`).join('')}</section>
</div>
  <div><section class="panel"><h2>Milestones this week</h2><div class="list">${g.milestones.map((m, i) => tick(`ms:${cur}:${i}`, gone[i], m)).join('')}</div></section>
  <section class="panel"><h2>Weekly bonuses, +0.2 each</h2>${w.bonuses.map(b => `<p class="mark ${b.done ? 'on' : ''}">${h(b.label)}<span>${b.done ? 'Earned' : 'Open'}</span></p>`).join('')}</section>
  </div></div>
  <section class="panel"><h2>All nine gates</h2><ol class="gates">${c.gates.map((x, i) => { const s = E.weekStatus(c, S, i), cls = s.cleared ? 'win' : i < cur || today > c.end ? 'miss' : i === cur ? 'cur' : ''; return `<li class="${cls}"><b>${h(x.title)}</b><small>${fmt(s.dates[0], { day: 'numeric', month: 'short' })}. ${s.cleared ? 'Cleared' : cls === 'miss' ? `${s.targets.filter(t => t.done).length} of ${s.targets.length} targets` : i === cur ? 'In progress' : 'Locked'}</small></li>`; }).join('')}</ol></section>`;
}

/* ---------- bosses ---------- */
function bossView() {
  const card = b => { const s = E.bossStatus(c, S, b), late = !s.done && today > b.due, left = E.diffDays(today, b.due);
    const body = b.type === 'steps' ? `<details data-k="${b.id}" ${openD.has(b.id) ? 'open' : ''}><summary>${s.parts.filter(p => p.value).length} of ${s.parts.length} steps</summary><div class="list">${s.parts.map((p, i) => tick(`step:${b.id}:${i}`, p.value, p.label)).join('')}</div></details>`
      : b.type === 'counts' ? s.parts.map(p => `<div class="count"><label for="n-${b.id}-${p.id}">${h(p.label)}</label><button class="btn quiet" data-a="cnt:${b.id}:${p.id}:${-p.step}" aria-label="Less">−</button><input id="n-${b.id}-${p.id}" type="number" inputmode="decimal" min="0" step="any" data-i="cnt:${b.id}:${p.id}" value="${p.value || ''}" placeholder="0"><button class="btn quiet" data-a="cnt:${b.id}:${p.id}:${p.step}" aria-label="More">+</button><span>of ${p.target}</span></div>`).join('')
      : `<p class="dim">${cents(s.parts[0].value)} of ${money(b.target)}${b.type === 'uber' ? `. ${s.parts[0].value >= b.bonusTarget ? 'Bonus target reached.' : `Bonus target ${money(b.bonusTarget)}.`} Counts everything you log on the Today page.` : `. This is your ${c.accounts[0]} balance on the Money page.`}</p>`;
    return `<section class="panel boss ${s.done ? 'win' : late ? 'danger' : ''}"><div class="bh">${art(b.id)}<h2>${h(b.name)}</h2></div><div class="wh"><span class="tag">${s.done ? 'Defeated' : b.bonus ? 'Bonus boss' : late ? `Overdue since ${fmt(b.due)}` : left === 0 ? 'Due today' : `${left} ${left === 1 ? 'day' : 'days'} left`}</span><span class="hpn">${s.done ? 'No health left' : `${pc(1 - s.pct)} health left`}</span></div><div class="hp" role="img" aria-label="${pc(1 - s.pct)} health left"><i style="width:${(1 - s.pct) * 100}%"></i></div>${body}</section>`; };
  const n = c.bosses.filter(b => E.bossStatus(c, S, b).done).length;
  return `<h1>Bosses<small>${n} of ${c.bosses.length} defeated</small></h1><div class="cards">${c.bosses.map(card).join('')}</div>`;
}
const openD = new Set();

/* ---------- money ---------- */
const INCOME = { salary: 'Salary', uber: 'Uber payout', other: 'Other income' };
const accSel = (name, label, pick) => `<label class="field">${label}<select name="${name}">${c.accounts.map(a => `<option ${a === pick ? 'selected' : ''}>${h(a)}</option>`).join('')}</select></label>`;
const amt = (label = 'Amount', val = '', min = '0.01') => `<label class="field">${label}<span class="cash">$<input name="amount" type="number" inputmode="decimal" ${min ? `min="${min}"` : ''} step="0.01" value="${val}" required></span></label>`;
function entryForm() {
  const day0 = today < c.start ? c.start : today, date = `<label class="field">Date<input type="date" name="date" value="${day0}" min="${c.start}" max="${day0}" required></label>`;
  const f = {
    out: `<label class="field wide">Expense name<input name="name" maxlength="60" placeholder="Lunch, petrol, haircut" autocomplete="off" required></label>${amt()}${date}
      <label class="field">Category<select name="cat">${c.budget.filter(b => !b.fixed).concat(c.budget.filter(b => b.fixed)).map(b => `<option value="${b.id}">${h(b.name)}</option>`).join('')}</select></label>${accSel('account', 'Paid from')}
      <label class="check"><input type="checkbox" name="takeout"> Takeaway or dine-in</label><button class="btn">Add expense</button>`,
    in: `<label class="field wide">Type<select name="cat">${Object.entries(INCOME).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>${amt()}${date}${accSel('account', 'Paid into')}<label class="field">Note, optional<input name="name" maxlength="60" autocomplete="off"></label><button class="btn">Add income</button>`,
    move: `${accSel('account', 'From')}${accSel('to', 'To', c.accounts[1])}${amt()}${date}<button class="btn">Add transfer</button>`,
    set: `${accSel('account', 'Account')}${amt('Balance in your bank app', '', '')}<button class="btn">Save balance</button><p class="dim wide">Use this once to start, then any time the app and your bank disagree. Entries you add after this change it.</p>`,
  };
  return `<section class="panel" id="entry"><h2>Add to your money</h2><div class="chips seg" role="group" aria-label="What to add">${[['out', 'Expense'], ['in', 'Income'], ['move', 'Transfer'], ['set', 'Balance']].map(([k, l]) => `<button class="chip" data-a="mode:${k}" aria-pressed="${k === moneyMode}">${l}</button>`).join('')}</div><form data-f="${moneyMode === 'set' ? 'balance' : 'tx'}" data-type="${moneyMode}" class="form">${f[moneyMode]}</form></section>`;
}
function moneyView() {
  const ref = today < c.start ? c.start : today, m = E.budgetMonth(c, ref), mName = fmt(m + '-01', { month: 'long' }), B = E.monthBudget(c, S, m), p = E.projection(c, S, today), paid = S.progress.debtsPaid || {}, A = E.accountsNow(c, S, today), all = E.totalMoney(c, S, today);
  const F = E.flow(c, S, m, today), total = E.budgetTotal(c), spent = B.reduce((a, b) => a + b.spent, 0), wk = E.weekDates(c, Math.max(0, E.weekNo(c, ref > c.end ? c.end : ref))), take = E.takeoutIn(S, wk), due = E.salaryDue(c, S, today), next = E.untilPayday(c, S, today), U = E.uberMoney(c, S), acts = E.activityDays(S, actFilter === 'all' ? null : actFilter), top = Math.max(1, ...wk.map(d => E.spentOn(S, [d])));
  const row = t => { const k = E.typeOf(t), cat = k === 'in' ? INCOME[t.cat] || 'Income' : k === 'move' ? 'Transfer' : t.cat === 'debt' ? 'Debt repayment' : c.budget.find(b => b.id === t.cat)?.name || t.cat, name = k === 'move' ? `${t.account} to ${t.to}` : t.name || cat;
    return `<div class="line"><span><b>${h(name)}</b><small>${name !== cat ? `${h(cat)}` : ''}${k !== 'move' ? `${name !== cat ? ', ' : ''}${h(t.account)}` : ''}${t.takeout ? ', takeaway' : ''}</small></span><span class="${k === 'in' ? 'good' : ''}">${k === 'in' ? '+' : k === 'out' ? '−' : ''}${money(t.amount, 2)}</span><button class="btn quiet" data-a="deltx:${t.id}">${confirmId === t.id ? 'Tap to delete' : 'Delete'}</button></div>`; };
  const dayRows = z => `<div class="dayh"><b>${z.date === today ? 'Today' : fmt(z.date)}</b><span>${[z.in ? `<span class="good">+${money(z.in, 2)}</span>` : '', z.out ? `−${money(z.out, 2)}` : ''].filter(Boolean).join(' ')}</span></div>${z.items.map(row).join('')}`;
  return `<h1>Money<small>${mName} budget${m === E.budgetMonth(c, c.start) && m > c.start.slice(0, 7) ? `, counting from ${fmt(c.start, { day: 'numeric', month: 'long' })}` : ''}</small></h1>
  <section class="panel wallet"><p>Money you have now</p><b class="big ${all < 0 ? 'warn' : ''}">${money(all, 2)}</b><div class="tiles">${A.map(a => `<button data-a="setacc:${h(a.account)}"><b class="${a.amount < 0 ? 'warn' : ''}">${a.used ? money(a.amount, 2) : 'Not set'}</b>${h(a.account)}</button>`).join('')}</div>
   ${next ? `<p class="dim">${next.have > 0 ? `${money(next.perDay, 2)} a day lasts until payday on ${fmt(next.payday)}` : `Nothing spare until payday on ${fmt(next.payday)}`}${next.debts ? `, after ${money(next.debts, 2)} in debts due before then` : ''}. ${B.some(b => b.fixed && b.toCome) ? `You still have ${money(B.filter(b => b.fixed).reduce((a, b) => a + b.toCome, 0), 2)} of ${mName} bills to pay, which this does not count.` : ''}</p>` : ''}</section>
  ${due ? `<section class="panel win"><h2>Has your salary landed?</h2><p>Payday was ${due === today ? 'today' : fmt(due)}. Check the amount against your bank app.</p><form data-f="tx" data-type="in" class="form"><input type="hidden" name="cat" value="salary"><input type="hidden" name="date" value="${due}">${amt('Salary', c.salaryFortnight)}${accSel('account', 'Paid into')}<button class="btn">Add salary</button></form></section>` : ''}
  <div class="cols"><div>${entryForm()}
  <section class="panel"><h2>Activity</h2><div class="chips" role="group" aria-label="Show">${[['all', 'All'], ['out', 'Money out'], ['in', 'Money in']].map(([k, l]) => `<button class="chip" data-a="show:${k}" aria-pressed="${k === actFilter}">${l}</button>`).join('')}</div>${acts.length ? acts.slice(0, 7).map(dayRows).join('') + (acts.length > 7 ? `<details data-k="older" ${openD.has('older') ? 'open' : ''}><summary>Earlier days</summary>${acts.slice(7).map(dayRows).join('')}</details>` : '') : '<p class="dim none">Nothing here yet.</p>'}</section>
  <section class="panel"><h2>${mName} so far</h2><div class="tiles"><p><b class="good">${cents(F.in)}</b>In</p><p><b>${cents(F.out)}</b>Out</p><p><b class="${F.net < 0 ? 'warn' : ''}">${cents(F.net)}</b>Difference</p></div>
   <h3>Spending this week, ${cents(E.spentOn(S, wk))}</h3><div class="days">${wk.map(d => { const v = E.spentOn(S, [d]); return `<div class="${d === today ? 'cur' : ''}"><small>${v ? money(v) : ''}</small><i style="height:${Math.round(v / top * 72)}px"></i><span>${fmt(d, { weekday: 'short' })}</span></div>`; }).join('')}</div>
   <p class="dim">Takeaway this week: ${cents(take)} of ${money(c.takeoutWeekly)}.${U.earned ? ` Uber: ${cents(U.earned)} earned, ${cents(U.banked)} paid into your bank, ${cents(U.waiting)} to come.` : ''}</p></section></div>
  <div><section class="panel"><h2>Budget</h2><p>${cents(Math.round(spent * 100) / 100)} of ${money(total, 2)} spent in the ${mName} budget.</p>${bar(spent / total, spent > total ? 'over' : '')}
   ${B.filter(b => !b.fixed).map(b => `<div class="work"><div class="wh"><b>${h(b.name)}</b><span>${b.left < 0 ? `${cents(-b.left)} over` : `${cents(b.left)} left`}</span></div>${bar(b.spent / b.monthly, b.left < 0 ? 'over' : '')}</div>`).join('')}
   <h3>Monthly bills</h3><p class="dim">${B.filter(b => b.done).length} of ${B.filter(b => b.fixed).length} paid. ${cents(Math.round(B.filter(b => b.fixed).reduce((a, b) => a + b.toCome, 0) * 100) / 100)} still to pay.</p>${B.filter(b => b.fixed).map(b => `<div class="line ${b.done ? 'off' : ''}"><span><b>${h(b.name)}</b>${b.spent > b.monthly ? `<small class="warn">${cents(Math.round((b.spent - b.monthly) * 100) / 100)} over budget</small>` : b.spent && b.spent !== b.monthly ? `<small>${cents(b.spent)} paid</small>` : ''}</span><span>${money(b.monthly, 2)}</span>${b.done ? '<em>Paid</em>' : `<button class="btn quiet" data-a="bill:${b.id}" aria-expanded="${billId === b.id}" ${today < c.start ? 'disabled' : ''}>Mark paid</button>`}</div>${billId === b.id && !b.done ? `<form data-f="bill" data-id="${b.id}" class="form billf">${amt('Amount paid', b.toCome)}${accSel('account', 'Paid from')}<button class="btn">Save as paid</button></form>` : ''}`).join('')}</section>
  <section class="panel"><h2>Debts</h2>${c.debts.map(d => `<div class="line ${paid[d.id] ? 'off' : d.due < today ? 'late' : ''}"><span><b>${h(d.name)}</b><small>${paid[d.id] ? 'Paid' : d.due < today ? `Overdue, ${fmt(d.due)}` : `Due ${fmt(d.due)}`}</small></span><span>${money(d.amount, 2)}</span><button class="btn quiet" data-a="debt:${d.id}" ${today < c.start ? 'disabled' : ''}>${paid[d.id] ? 'Undo' : 'Mark paid'}</button></div>${billId === d.id && !paid[d.id] ? `<form data-f="paydebt" data-id="${d.id}" class="form billf">${amt('Amount paid', d.amount)}${accSel('account', 'Paid from')}<button class="btn">Save as paid</button></form>` : ''}`).join('')}<details data-k="debt" ${openD.has('debt') ? 'open' : ''}><summary>Add a debt</summary><form data-f="debt" class="form"><label class="field">Name<input name="name" required maxlength="60"></label>${amt()}<label class="field">Due<input type="date" name="due" required></label><button class="btn">Add debt</button></form></details></section>
  <section class="panel"><h2>Visa fund</h2>${bar(A[0].amount / c.savingsTarget)}<p>${cents(A[0].amount)} of ${money(c.savingsTarget)} in ${h(c.accounts[0])}.</p>
   ${p ? `<p class="${p.gap >= 0 ? 'good' : 'warn'}">${p.gap >= 0 ? `On pace to finish about ${money(p.gap)} over target.` : `On pace to finish about ${money(-p.gap)} short.`}</p><p class="dim">${money(p.have)} now, plus ${p.pays} ${p.pays === 1 ? 'payday' : 'paydays'} (${money(p.pay)}) and ${money(p.uberLeft)} from Uber, less ${money(p.bills)} of budget still to spend and ${money(p.debts)} in debts. Tax on Uber is not included.</p>` : '<p class="dim">Set your next payday to see a forecast.</p>'}
   <label class="field">Next payday<input type="date" data-i="payday" value="${c.nextPayday || ''}"></label></section></div></div>`;
}

/* ---------- status ---------- */
function statusView(rep) {
  const st = E.stats(c, S, today), T = E.titles(c, S, today), iosTab = /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone;
  const rem = E.remindersFor(c, S, today < c.start ? c.start : today);
  return `<h1>${h(c.name)}<small>Rank ${rep.rank}. ${rep.streak} ${rep.streak === 1 ? 'day' : 'days'} running without a penalty, best ${rep.best}.</small></h1><div class="cols"><div>
  <section class="panel"><h2>Stats</h2>${Object.entries(st).map(([k, v]) => `<div class="stat"><b>${k}</b>${bar(v / 100)}<span>${v}</span></div>`).join('')}<p class="dim">Each stat is the share of its goals you have hit so far.</p></section>
  <section class="panel"><h2>63 days</h2>${grid(rep)}</section>
  <section class="panel"><h2>Titles</h2>${T.map(t => `<div class="stat title ${t.got ? 'got' : ''}"><span><b>${h(t.name)}</b><small>${h(t.how)}</small></span>${bar(t.value / t.target, 'gold')}<span>${t.value}/${t.target}</span></div>`).join('')}</section></div>
  <div><section class="panel"><h2>Sync</h2><p>${syncLabel()}${DB.signedIn() ? ` as ${h(DB.email())}` : ''}.</p>${DB.sync.error ? `<p class="warn">${h(DB.sync.error)}</p>` : ''}
   ${!DB.cloud ? '<p class="dim">Add your Supabase details to config.js to sync your iPhone and PC and get reminders.</p>' : DB.signedIn() ? '<button class="btn quiet" data-a="signout">Sign out</button>' : signInForm()}</section>
  <section class="panel"><h2>Reminders</h2>${!DB.cloud || !DB.signedIn() ? '<p>Sign in to sync first, then turn reminders on here.</p>' : iosTab ? '<p>On iPhone, tap Share, then Add to Home Screen. Open Ascend 60 from there and come back to this page.</p>' : !DB.pushSupported() ? '<p>This browser can’t show reminders.</p>' : `<p>${pushOn ? 'On for this device.' : 'Off for this device.'}</p><button class="btn" data-a="push">${pushOn ? 'Send a test' : 'Turn on reminders'}</button>`}${msg.push ? `<p class="${msg.pushOk ? 'good' : 'warn'}">${h(msg.push)}</p>` : ''}
   <div class="chips" role="group" aria-label="Reminder types">${[['morning', 'Morning'], ['prayers', 'Prayers'], ['work', 'Work and gym'], ['evening', 'Evening'], ['money', 'Money']].map(([k, l]) => `<button class="chip" data-a="rem:${k}" aria-pressed="${c.reminders?.[k] !== false}">${l}</button>`).join('')}</div>
   <details data-k="rem" ${openD.has('rem') ? 'open' : ''}><summary>${rem.length} still set for ${today < c.start ? 'day 1' : 'today'}</summary>${rem.map(r => `<p class="mark"><span class="wd">${E.hhmm(r.at)}</span>${h(r.title)}</p>`).join('')}</details></section>
  <section class="panel"><h2>Settings</h2>${c.work ? `<h3>Office days, ${E.hhmm(c.work.start)} to ${E.hhmm(c.work.end)}</h3><div class="chips">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((l, i) => `<button class="chip" data-a="office:${i}" aria-pressed="${c.work.days.includes(i)}">${l}</button>`).join('')}</div>` : ''}<h3>Driving days</h3><div class="chips">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((l, i) => `<button class="chip" data-a="drive:${i}" aria-pressed="${c.driveDays.includes(i)}">${l}</button>`).join('')}</div>
   <h3>Usual order on gym days</h3><div class="chips"><button class="chip" data-a="gymdef:1" aria-pressed="${!!c.gymFirst}">Gym first</button><button class="chip" data-a="gymdef:" aria-pressed="${!c.gymFirst}">Work first</button></div>
   <h3>Asr time</h3><div class="chips"><button class="chip" data-a="asr:1" aria-pressed="${c.asrShadow !== 2}">Standard</button><button class="chip" data-a="asr:2" aria-pressed="${c.asrShadow === 2}">Hanafi</button></div>
   <h3>Your data</h3><div class="row"><button class="btn quiet" data-a="export">Download backup</button><label class="btn quiet file">Load a file<input type="file" accept=".json,application/json" data-i="file"></label></div>${msg.file ? `<p class="${msg.fileOk ? 'good' : 'warn'}">${h(msg.file)}</p>` : ''}</section></div></div>`;
}
const signInForm = () => `<form data-f="signin" class="form"><label class="field">Email<input name="email" type="email" autocomplete="username" required></label><label class="field">Password<input name="password" type="password" autocomplete="current-password" required></label><button class="btn">Sign in</button></form>${msg.auth ? `<p class="warn">${h(msg.auth)}</p>` : ''}`;
const welcome = () => `<main class="welcome"><h1>Ascend 60</h1><p>63 days. 60 levels. Every goal you finish moves you up.</p>
  ${DB.cloud && !DB.signedIn() ? `<section class="panel"><h2>Sign in</h2>${signInForm()}</section>` : `<section class="panel"><h2>Load your plan</h2><p>Choose the private data file. It holds your goals, bosses and budget, and it stays out of the public code.</p><label class="btn file">Choose file<input type="file" accept=".json,application/json" data-i="file"></label>${msg.file ? `<p class="warn">${h(msg.file)}</p>` : ''}${DB.cloud ? `<p class="dim">${syncLabel()}. If you already loaded it on another device, it will appear here on its own.</p>${DB.sync.error ? `<p class="warn">${h(DB.sync.error)}</p>` : ''}` : ''}</section>`}</main>`;

/* ---------- render and events ---------- */
function render() {
  refresh(); if (!c) { root.innerHTML = welcome(); return; }
  const a = document.activeElement, key = a?.dataset?.a, ref = today < c.start ? E.addDays(c.start, -1) : today, rep = E.levelReport(c, S, ref);
  root.innerHTML = `${nav()}<div class="shell">${hero(rep)}<main>${{ today: () => todayView(rep), gate: gateView, bosses: bossView, money: moneyView, status: () => statusView(rep) }[tab]()}</main></div>`;
  if (key) root.querySelector(`[data-a="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  const open = today >= c.start && today <= c.end ? E.dailyGoals(c, S, today).filter(g => !g.done).length : 0; navigator.setAppBadge?.(open).catch(() => {});
}
const typing = () => /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) && root.contains(document.activeElement);
let stale = false; const soft = () => { if (typing()) stale = true; else render(); };
const act = {
  tab: k => { tab = k; view = null; confirmId = null; msg = {}; render(); scrollTo(0, 0); }, day: n => { uberDay = null; view = E.addDays(view, +n); render(); }, goto: d => { uberDay = null; tab = 'today'; view = d; render(); scrollTo(0, 0); },
  t: k => setDay(view, x => { x[k] = !x[k]; }), p: k => setDay(view, x => { x.prayers = { ...x.prayers, [k]: !x.prayers?.[k] }; }),
  y: k => setDay(E.addDays(today, -1), x => { if (k === 'isha') x.prayers = { ...x.prayers, isha: !x.prayers?.isha }; else x.bed = !x.bed; }),
  off: () => { const w = E.isWorkday(c, S, view); setDay(view, x => { x.off = w; }); },
  order: v => setDay(view, x => { x.gymFirst = !!v; }), gymdef: v => setConfig(x => { x.gymFirst = !!v; }),
  ans: (d, k, v) => { if (d < c.start || d > today || E.diffDays(d, today) > 2) return; const was = S.days[d]?.answers?.[k]; setDay(d, x => { x.answers = { ...x.answers, [k]: was === v ? null : v }; }); if (was !== v) toast(v === 'no' ? 'Day added' : 'Counter reset. Start again tomorrow.'); },
  mode: k => { moneyMode = k; render(); }, show: k => { actFilter = k; render(); }, setacc: a => { moneyMode = 'set'; render(); const f = $('#entry form'); f.account.value = a; f.amount.focus(); $('#entry').scrollIntoView({ block: 'center' }); },
  addexp: () => { moneyMode = 'out'; act.tab('money'); $('#entry').scrollIntoView({ block: 'start' }); $('form[data-f=tx] [name=name]')?.focus(); },
  app: (k, n) => setDay(view, x => { x.counts = { ...x.counts, [k]: Math.max(0, (x.counts?.[k] || 0) + +n) }; }),
  sleep: n => setDay(view, x => { x.sleepH = x.sleepH ? Math.min(12, Math.max(0, x.sleepH + +n)) : +n > 0 ? 6 : 0; }),
  pick: k => { projectPick = k; render(); },
  hrs: (k, n) => setDay(view, x => { x.hours = { ...x.hours }; x.hours[k] = Math.min(12, Math.max(0, Math.round(((x.hours[k] || 0) + n / 60) * 100) / 100)); }),
  start: k => setProgress(p => { p.timer = { project: k, start: new Date().toISOString(), day: today }; }),
  stop: () => { const t = S.progress.timer; if (!t) return; const m = Math.min(180, (Date.now() - Date.parse(t.start)) / 6e4); const p = structuredClone(S.progress); delete p.timer; DB.save('progress', 'main', p); refresh(); setDay(t.day, x => { x.hours = { ...x.hours }; x.hours[t.project] = Math.round(((x.hours[t.project] || 0) + m / 60) * 100) / 100; }); },
  ud: d => { uberDay = d; render(); }, u60: d => addUber(d, c.uber.daily || 60), udel: (d, id) => setUber(d, l => l.filter(e => e.id !== id)),
  ms: (w, i) => setProgress(p => { p.gates ||= {}; p.gates[w] = { ...p.gates[w], [i]: !p.gates[w]?.[i] }; }),
  step: (b, i) => setProgress(p => { const x = (p.bosses ||= {})[b] ||= {}; x.steps = { ...x.steps, [i]: !x.steps?.[i] }; }),
  cnt: (b, k, n) => setProgress(p => { const x = (p.bosses ||= {})[b] ||= {}; x.counts = { ...x.counts, [k]: Math.max(0, (x.counts?.[k] || 0) + +n) }; }),
  debt: id => { if (!S.progress.debtsPaid?.[id]) { billId = billId === id ? null : id; render(); $('form[data-f=paydebt] [name=amount]')?.select(); return; }
    mutate(() => { for (const t of S.tx.filter(t => t.debt === id && !t.deleted)) DB.save('tx', t.id, { ...t, deleted: true }); DB.save('progress', 'main', { ...S.progress, debtsPaid: { ...S.progress.debtsPaid, [id]: false } }); }); },
  bill: id => { E.budgetMonth(c, today); billId = billId === id ? null : id; render(); $('form[data-f=bill] [name=amount]')?.select(); },
  deltx: id => { if (confirmId !== id) { confirmId = id; render(); return; } confirmId = null; const t = S.tx.find(x => x.id === id); mutate(() => { DB.save('tx', id, { ...t, deleted: true }); if (t.debt) DB.save('progress', 'main', { ...S.progress, debtsPaid: { ...S.progress.debtsPaid, [t.debt]: false } }); }); toast('Entry deleted'); },
  office: i => setConfig(x => { x.work.days = x.work.days.includes(+i) ? x.work.days.filter(d => d !== +i) : [...x.work.days, +i]; }),
  drive: i => setConfig(x => { x.driveDays = x.driveDays.includes(+i) ? x.driveDays.filter(d => d !== +i) : [...x.driveDays, +i]; }), asr: n => setConfig(x => { x.asrShadow = +n; }),
  rem: k => setConfig(x => { x.reminders = { ...x.reminders, [k]: x.reminders?.[k] === false }; }),
  push: async () => { msg.push = 'Turning on'; msg.pushOk = true; render(); try { await DB.enablePush(); pushOn = true; msg.push = 'Done. A test reminder is on its way.'; } catch (e) { msg.push = e.message; msg.pushOk = false; } render(); },
  signout: async () => { try { await DB.signOut(); } catch (e) { DB.sync.error = e.message; } render(); },
  export: () => { const u = URL.createObjectURL(new Blob([JSON.stringify(DB.backup(), null, 1)], { type: 'application/json' })), a = document.createElement('a'); a.href = u; a.download = `ascend60-backup-${today}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); },
  closeMoment: () => $('#moment').close(),
};
const addTx = t => mutate(() => { const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7); DB.save('tx', id, { id, at: new Date().toISOString(), ...t }); });
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const [k, ...a] = b.dataset.a.split(':'); act[k]?.(...a); });
document.addEventListener('toggle', e => { const k = e.target.dataset?.k; if (k) e.target.open ? openD.add(k) : openD.delete(k); }, true);
document.addEventListener('change', async e => {
  const i = e.target.dataset.i; if (!i) return; const v = e.target.value, n = Math.max(0, Number(v) || 0);
  if (i.startsWith('cnt:')) { const [, b, k] = i.split(':'); setProgress(p => { const x = (p.bosses ||= {})[b] ||= {}; x.counts = { ...x.counts, [k]: n }; }); }
  else if (i === 'payday') { if (!v || v >= '2026') setConfig(x => { x.nextPayday = v || null; }); }
  else if (i === 'file') { try { msg.file = DB.load(JSON.parse(await e.target.files[0].text())); msg.fileOk = true; } catch (x) { msg.file = x instanceof SyntaxError ? 'That file is not readable JSON.' : x.message; msg.fileOk = false; } render(); }
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target.dataset.f, d = Object.fromEntries(new FormData(e.target)); document.activeElement?.blur();
if (f === 'balance') { setProgress(p => { p.balances = [...(p.balances || []).filter(b => !(b.date === today && (b.account || c.accounts[0]) === d.account)), { date: today, at: new Date().toISOString(), account: d.account, amount: Math.round(Number(d.amount) * 100) / 100 }]; }); toast(`${d.account} balance saved`); }
  if (f === 'tx') { const type = e.target.dataset.type, amount = Math.round(Number(d.amount) * 100) / 100, name = d.name?.trim() || '';
    if (type === 'move' && d.account === d.to) { toast('Pick two different accounts'); return; }
    addTx(type === 'out' ? { date: d.date, name, amount, cat: d.cat, account: d.account, takeout: !!d.takeout } : type === 'in' ? { type, date: d.date, name, amount, cat: d.cat, account: d.account } : { type, date: d.date, amount, account: d.account, to: d.to });
    toast({ out: 'Expense added', in: 'Income added', move: 'Transfer added' }[type]); }
  if (f === 'paydebt') { const id = e.target.dataset.id, b = c.debts.find(x => x.id === id); billId = null; mutate(() => { const tid = Date.now().toString(36) + Math.random().toString(36).slice(2, 7); DB.save('tx', tid, { id: tid, at: new Date().toISOString(), date: today, name: b.name, amount: Math.round(Number(d.amount) * 100) / 100, cat: 'debt', debt: id, account: d.account }); DB.save('progress', 'main', { ...S.progress, debtsPaid: { ...S.progress.debtsPaid, [id]: true } }); }); toast(`${b.name} marked paid`); }
  if (f === 'bill') { const id = e.target.dataset.id, b = c.budget.find(x => x.id === id); billId = null; addTx({ date: today, name: b.name, amount: Math.round(Number(d.amount) * 100) / 100, cat: id, account: d.account, bill: true }); toast(`${b.name} marked paid`); }
  if (f === 'uber') addUber(e.target.dataset.day, Number(d.amount), d.note?.trim());
  if (f === 'debt') setConfig(x => { x.debts = [...x.debts, { id: 'd' + Date.now().toString(36), name: d.name.trim(), amount: Math.round(Number(d.amount) * 100) / 100, due: d.due }].sort((a, b) => a.due < b.due ? -1 : 1); });
  if (f === 'signin') { try { await DB.signIn(d.email.trim(), d.password); msg = {}; } catch (x) { msg.auth = x.message; } render(); }
});
document.addEventListener('focusout', () => setTimeout(() => { if (stale && !typing()) { stale = false; render(); } }, 50));
DB.onChange(w => { if (w !== 'local') soft(); });
let last = ''; setInterval(() => { refresh(); if (!c) return; const t = S.progress.timer, el = $('#el'); if (t && el) el.textContent = Math.min(180, Math.floor((Date.now() - Date.parse(t.start)) / 6e4)); if (last && last !== today) { view = null; soft(); } last = today; }, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) soft(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
DB.pushOn().then(v => { pushOn = v; soft(); });
render(); DB.syncNow();
