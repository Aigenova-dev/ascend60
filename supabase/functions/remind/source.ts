import { dueReminders, localNow, dailyGoals } from '../../../engine.js';
import { newVapid, send } from './push.ts';
declare const Deno: any;
const URL_ = Deno.env.get('SUPABASE_URL');
const KEY = (() => { try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'); const v = k.default ?? Object.values(k)[0]; if (v) return v as string; } catch { /* legacy key below */ } return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'); })();
const H: Record<string, string> = { apikey: KEY, 'content-type': 'application/json', ...(KEY?.startsWith('ey') ? { authorization: `Bearer ${KEY}` } : {}) };
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, apikey, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...cors, 'content-type': 'application/json' } });
async function db(path: string, init: RequestInit & { prefer?: string } = {}) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, { ...init, headers: { ...H, ...(init.prefer ? { prefer: init.prefer } : {}) } });
  const t = await r.text(); if (!r.ok) throw new Error(`${r.status} ${t}`); return t ? JSON.parse(t) : null;
}
const secret = async (k: string) => (await db(`app_private?key=eq.${k}&select=value`))[0]?.value;
async function vapid() {
  let v = await secret('vapid');
  if (!v) { await db('app_private', { method: 'POST', prefer: 'resolution=ignore-duplicates', body: JSON.stringify({ key: 'vapid', value: JSON.stringify(await newVapid()) }) }); v = await secret('vapid'); }
  return JSON.parse(v);
}
async function pushAll(userId: string, msg: unknown, v: any) {
  const subs = await db(`push_subs?user_id=eq.${userId}&select=*`); const out: number[] = [];
  for (const s of subs) {
    const st = await send(s, msg, v, URL_).catch(e => { console.error('push failed', e.message); return 0; }); out.push(st);
    if (st === 404 || st === 410) await db(`push_subs?endpoint=eq.${encodeURIComponent(s.endpoint)}`, { method: 'DELETE' });
    else if (st < 200 || st > 299) console.error('push status', st);
  }
  return out;
}
export async function handle(req: Request): Promise<Response> {
  try {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    const v = await vapid();
    if (req.method === 'GET') return json({ publicKey: v.pub });
    const given = req.headers.get('x-cron-secret');
    if (!given) { // a test notification, for a signed-in user only
      const u = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey: KEY, authorization: req.headers.get('authorization') || '' } });
      if (!u.ok) return json({ error: 'not signed in' }, 401);
      return json({ sent: await pushAll((await u.json()).id, { title: 'Reminders are on', body: 'You will hear from me at 5:00 am.', tag: 'test' }, v) });
    }
    if (given !== await secret('cron_secret')) return json({ error: 'forbidden' }, 403);
    const users = [...new Set((await db('push_subs?select=user_id')).map((x: any) => x.user_id))] as string[]; let sent = 0;
    for (const id of users) {
      const rows: any[] = []; // the API returns at most 1000 rows a call
      for (let o = 0; ; o += 1000) { const p = await db(`records?user_id=eq.${id}&select=kind,id,data&order=kind,id&limit=1000&offset=${o}`); rows.push(...p); if (p.length < 1000) break; }
      const c = rows.find(r => r.kind === 'config')?.data; if (!c) continue;
      const S = { days: {} as any, tx: [] as any[], progress: rows.find(r => r.kind === 'progress')?.data || {} };
      for (const r of rows) { if (r.kind === 'day') S.days[r.id] = r.data; if (r.kind === 'tx') S.tx.push(r.data); }
      const now = localNow(c.tz);
      for (const m of dueReminders(c, S, now.date, now.min)) {
        const fresh = await db('sent_reminders?on_conflict=user_id,day,key', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=representation', body: JSON.stringify({ user_id: id, day: now.date, key: m.key }) });
        if (!fresh?.length) continue;
        const open = dailyGoals(c, S, now.date).filter((g: any) => !g.done).length;
        const st = await pushAll(id, { title: m.title, body: m.body, tag: m.key, badge: open }, v);
        if (st.some(x => x >= 200 && x < 300)) sent++;
        else await db(`sent_reminders?user_id=eq.${id}&day=eq.${now.date}&key=eq.${m.key}`, { method: 'DELETE' }); // retry next run
      }
    }
    return json({ sent });
  } catch (e) { console.error(e); return json({ error: 'reminder run failed' }, 500); }
}
if (!Deno.env.get('ASCEND_TEST')) Deno.serve(handle);
