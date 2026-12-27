// Local-first storage. Every change saves on the device, then syncs to Supabase when it can.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
export const cloud = !!(SUPABASE_URL && SUPABASE_KEY);
const LS = 'ascend60', LSS = 'ascend60-session';
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const blank = () => ({ config: null, progress: {}, days: {}, tx: {}, at: {}, dirty: {}, base: {}, baseAt: {} });
// Two devices changed the same record: keep both sets of changes. On a true clash, this device wins.
const isObj = x => x && typeof x === 'object' && !Array.isArray(x), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function merge3(base, mine, theirs) {
  if (same(mine, base)) return theirs; if (same(theirs, base)) return mine;
  if (isObj(mine) && isObj(theirs)) {
    const b = isObj(base) ? base : {}, out = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) { const v = merge3(b[k], mine[k], theirs[k]); if (v !== undefined) out[k] = v; }
    if (out.uberLog) out.uber = Math.round(out.uberLog.reduce((a, e) => a + e.amount, 0) * 100) / 100;
    return out;
  }
  const listed = l => Array.isArray(l) && l.every(e => e?.id || e?.date), key = e => e.id || e.date;
  if (listed(mine) && listed(theirs)) {
    const b = Array.isArray(base) ? base : [], m = new Map(theirs.map(e => [key(e), e])), had = new Map(b.map(e => [key(e), e]));
    for (const e of mine) if (!had.has(key(e)) || !same(had.get(key(e)), e)) m.set(key(e), e);
    for (const k of had.keys()) if (!mine.some(e => key(e) === k)) m.delete(k);
    return [...m.values()];
  }
  return mine;
}
let db = { ...blank(), ...(read(LS) || {}) }, session = read(LSS), listeners = [], timer, busy = false;
export const sync = { state: cloud ? (session ? 'saved' : 'signedOut') : 'local', error: '' };
export const onChange = f => listeners.push(f);
const tell = why => listeners.forEach(f => f(why));
export const config = () => db.config;
export const state = () => ({ days: db.days, tx: Object.values(db.tx), progress: db.progress });
export const signedIn = () => !!session;
export const email = () => session?.email || '';
export const pending = () => Object.keys(db.dirty).length;
const get = (kind, id) => kind === 'config' ? db.config : kind === 'progress' ? db.progress : kind === 'day' ? db.days[id] : db.tx[id];
const set = (kind, id, data) => { if (kind === 'config') db.config = data; else if (kind === 'progress') db.progress = data; else if (kind === 'day') db.days[id] = data; else db.tx[id] = data; };
export function save(kind, id, data) {
  const k = `${kind}|${id}`; set(kind, id, data);
  db.at[k] = new Date(Math.max(Date.now(), (Date.parse(db.at[k]) || 0) + 1)).toISOString(); db.dirty[k] = 1;
  if (!write(LS, db)) sync.error = 'This device is out of storage. Changes may not be kept.';
  clearTimeout(timer); timer = setTimeout(syncNow, 700); tell('local');
}
export const backup = () => ({ kind: 'ascend60-backup', version: 1, config: db.config, progress: db.progress, days: db.days, tx: db.tx });
export function load(file) {
  if (file?.kind === 'ascend60-config' && file.challenges?.length && file.projects?.visa) { save('config', 'main', file); if (file.startingBalance && !db.progress.balances?.length) save('progress', 'main', { ...db.progress, balances: [file.startingBalance] }); return 'Plan loaded'; }
  if (file?.kind === 'ascend60-backup' && file.config) {
    save('config', 'main', file.config); save('progress', 'main', file.progress || {});
    for (const [d, x] of Object.entries(file.days || {})) save('day', d, x);
    for (const [i, x] of Object.entries(file.tx || {})) save('tx', i, x);
    return 'Backup restored';
  }
  throw new Error('That file is not an Ascend 60 plan or backup.');
}
/* ---------- Supabase over plain fetch ---------- */
async function auth(grant, body) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=${grant}`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.msg || j.error_description || 'Sign-in failed.'); e.status = r.status; throw e; }
  session = { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + j.expires_in * 1000, email: j.user?.email, uid: j.user?.id }; write(LSS, session);
}
let refreshing = null;
async function token() {
  if (!session) return null;
  if (session.exp - Date.now() < 6e4) {
    refreshing ||= auth('refresh_token', { refresh_token: session.refresh }).finally(() => { refreshing = null; });
    try { await refreshing; } catch (e) { if (e.status >= 400 && e.status < 500 && e.status !== 429) { session = null; write(LSS, null); sync.state = 'signedOut'; tell('sync'); } throw e; }
  }
  return session.access;
}
export async function api(path, init = {}) {
  const t = await token(); if (!t) throw new Error('Sign in first.');
  const r = await fetch(SUPABASE_URL + path, { ...init, headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${t}`, 'content-type': 'application/json', ...init.headers } });
  const x = await r.text(); if (!r.ok) throw new Error(`Supabase said ${r.status}. ${x.slice(0, 160)}`);
  return x ? JSON.parse(x) : null;
}
export async function signIn(mail, password) { 
  const old = read(LS + '-owner'); await auth('password', { email: mail, password });
  if (old && old !== session.uid) { db = blank(); } write(LS + '-owner', session.uid); await syncNow();
}
export async function signOut() { if (pending()) await syncNow(); if (pending()) throw new Error('Some changes have not synced yet. Go online first.'); session = null; write(LSS, null); db = blank(); write(LS, null); sync.state = 'signedOut'; tell('sync'); }
export async function syncNow() {
  if (!cloud || !session) return; if (busy) { timer = setTimeout(syncNow, 1500); return; }
  busy = true; sync.state = 'syncing'; let changed = false;
  try {
    const all = [];
    for (let o = 0; ; o += 1000) { const p = await api(`/rest/v1/records?select=kind,id,data,updated_at&order=kind,id&limit=1000&offset=${o}`); all.push(...p); if (p.length < 1000) break; }
    for (const r of all) { const k = `${r.kind}|${r.id}`; const seen = db.baseAt[k] && Date.parse(db.baseAt[k]) === Date.parse(r.updated_at); if (seen) continue;
      if (db.dirty[k]) { set(r.kind, r.id, merge3(db.base[k], get(r.kind, r.id), r.data)); db.at[k] = new Date(Math.max(Date.now(), Date.parse(r.updated_at) + 1, Date.parse(db.at[k]) + 1)).toISOString(); }
      else { set(r.kind, r.id, r.data); db.at[k] = r.updated_at; }
      db.base[k] = r.data; db.baseAt[k] = r.updated_at; changed = true; }
    const keys = Object.keys(db.dirty), sentAt = Object.fromEntries(keys.map(k => [k, db.at[k]])), sent = {};
    if (keys.length) {
      await api('/rest/v1/records?on_conflict=user_id,kind,id', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify(keys.map(k => { const [kind, ...i] = k.split('|'), id = i.join('|'); sent[k] = structuredClone(get(kind, id)); return { kind, id, data: sent[k], updated_at: db.at[k] }; })) });
      for (const k of keys) { db.base[k] = sent[k]; db.baseAt[k] = sentAt[k]; if (db.at[k] === sentAt[k]) delete db.dirty[k]; }
    }
    write(LS, db); sync.state = 'saved'; sync.error = '';
  } catch (e) { sync.state = session ? 'offline' : 'signedOut'; sync.error = navigator.onLine === false ? '' : e.message; }
  busy = false; tell(changed ? 'remote' : 'sync');
}
/* ---------- reminders ---------- */
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export async function pushOn() { if (!pushSupported()) return false; const r = await navigator.serviceWorker.getRegistration(); return Notification.permission === 'granted' && !!(await r?.pushManager.getSubscription()); }
export async function enablePush() {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked. Allow them for Ascend 60 in iPhone Settings, then try again.');
  const g = await fetch(`${SUPABASE_URL}/functions/v1/remind`, { headers: { apikey: SUPABASE_KEY } }).catch(() => null);
  if (!g?.ok) throw new Error('The remind function is not answering. Check that it is deployed and "Verify JWT" is off.');
  const { publicKey } = await g.json(), bytes = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const reg = await navigator.serviceWorker.ready; let s = await reg.pushManager.getSubscription();
  if (s) await s.unsubscribe();
  s = (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes })).toJSON();
  await api('/rest/v1/push_subs?on_conflict=endpoint', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth }) });
  await api('/rest/v1/rpc/enable_reminders', { method: 'POST', body: JSON.stringify({ project_url: SUPABASE_URL.replace(/\/$/, '') }) });
  await api('/functions/v1/remind', { method: 'POST', body: '{}' });
}
if (cloud) {
  addEventListener('online', syncNow); document.addEventListener('visibilitychange', () => { if (!document.hidden) syncNow(); });
  setInterval(() => { if (!document.hidden) syncNow(); }, 6e4);
}
