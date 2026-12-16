// Sign-in and saving. Jobs are kept on the tablet first (attics have no
// signal) and pushed to Tool Belt's Supabase whenever there is a connection.
//
// Merging into Tool Belt later means swapping createClient() below for Tool
// Belt's lib/supabase/client.js; the table and the calls stay the same.

import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const TABLE = 'load_jobs';
export const configured = !!(SUPABASE_URL && SUPABASE_ANON_KEY);

let sb = null;
export let me = null;            // { id, name, role, isManager }

const isManagerRole = (r) => r === 'manager' || r === 'administrator';
const cacheKey = () => `alc.jobs.${me?.id || 'local'}`;
const readCache = () => { try { return JSON.parse(localStorage.getItem(cacheKey())) || []; } catch { return []; } };
const writeCache = (jobs) => { try { localStorage.setItem(cacheKey(), JSON.stringify(jobs)); } catch {} };

export const newId = () => crypto.randomUUID?.() ||
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
  });

function loadLib() {
  if (window.supabase?.createClient) return Promise.resolve();
  return new Promise((ok, bad) => {
    const s = document.createElement('script');
    s.src = 'vendor/supabase.js'; s.onload = ok; s.onerror = () => bad(new Error('Could not load sign-in'));
    document.head.appendChild(s);
  });
}

export async function init() {
  if (!configured) { adoptOldJobs(); return { signedIn: false, local: true }; }
  await loadLib();
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true }
  });
  const { data } = await sb.auth.getSession();
  if (!data.session) return { signedIn: false };
  await loadMe(data.session.user);
  return { signedIn: true };
}

async function loadMe(user) {
  const { data: p } = await sb.from('profiles').select('id, full_name, role').eq('id', user.id).maybeSingle();
  me = { id: user.id, email: user.email, name: p?.full_name || user.email, role: p?.role || 'service_tech' };
  me.isManager = isManagerRole(me.role);
  adoptOldJobs();
  window.addEventListener('online', () => pushAll());
}

export async function signIn(email, password) {
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'That email and password don\'t match. Use your Tool Belt login.' : error.message);
  await loadMe(data.user);
}

export async function signOut() {
  await pushAll();
  await sb?.auth.signOut();
  me = null;
}

// Jobs made before sign-in existed live under the old key. Hand them to
// whoever signs in first on this tablet.
function adoptOldJobs() {
  try {
    const old = JSON.parse(localStorage.getItem('alc.jobs.v1') || '[]');
    if (!old.length) return;
    const mine = readCache();
    for (const j of old) {
      if (!/^[0-9a-f-]{36}$/.test(j.id)) j.id = newId();
      j.dirty = true;
      if (!mine.some((m) => m.id === j.id)) mine.push(j);
    }
    writeCache(mine);
    localStorage.removeItem('alc.jobs.v1');
  } catch {}
}

// ---- people (managers only) ----
export async function listTechs() {
  if (!sb || !me?.isManager) return [];
  const { data } = await sb.from('profiles').select('id, full_name, role, deactivated_at').order('full_name');
  return (data || []).filter((p) => !p.deactivated_at);
}

// ---- jobs ----
// whose: 'me' | a user id | 'all'
export async function loadJobs(whose = 'me') {
  const cached = readCache();
  if (!sb || !me) return cached;
  await pushAll();
  let q = sb.from(TABLE).select('id, user_id, data, updated_at').order('created_at', { ascending: false }).limit(1000);
  if (whose === 'me') q = q.eq('user_id', me.id);
  else if (whose !== 'all') q = q.eq('user_id', whose);
  const { data, error } = await q;
  if (error) return whose === 'me' ? cached : [];     // offline: show what's on the tablet
  const server = data.map((row) => ({ ...row.data, id: row.id, ownerId: row.user_id, updatedAt: row.updated_at }));
  if (whose !== 'me') return server;
  // Keep any unsent changes from this tablet.
  const dirty = cached.filter((j) => j.dirty);
  const merged = [...dirty, ...server.filter((s) => !dirty.some((d) => d.id === s.id))];
  writeCache(merged);
  return merged;
}

let timer = null;
const pending = new Map();

export function saveJob(job, summary) {
  job.updatedAt = new Date().toISOString();
  if (!job.ownerId && me) job.ownerId = me.id;
  if (!job.ownerId || job.ownerId === me?.id || !sb) {
    const cache = readCache();
    const i = cache.findIndex((j) => j.id === job.id);
    job.dirty = true;
    if (i >= 0) cache[i] = job; else cache.unshift(job);
    writeCache(cache);
  }
  if (!sb || !me) return;
  pending.set(job.id, { job, summary });
  clearTimeout(timer);
  timer = setTimeout(pushAll, 1500);    // a burst of answers becomes one save
}

export async function pushAll() {
  if (!sb || !me) return;
  const cache = readCache();
  for (const j of cache.filter((x) => x.dirty && !pending.has(x.id))) pending.set(j.id, { job: j });
  for (const [id, { job, summary }] of [...pending]) {
    const { dirty, ownerId, updatedAt, ...data } = job;
    const { error } = await sb.from(TABLE).upsert({
      id, user_id: ownerId || me.id,
      customer_name: job.customer || null, address: job.address || null, job_number: job.jobNumber || null,
      tons: summary?.tons ?? null, result: summary || {}, data
    });
    if (error) continue;                 // stays dirty; tried again on the next save or when back online
    pending.delete(id);
    job.dirty = false;
    const c = readCache();
    const k = c.findIndex((x) => x.id === id);
    if (k >= 0) { c[k].dirty = false; writeCache(c); }
  }
}

export async function deleteJob(job) {
  writeCache(readCache().filter((j) => j.id !== job.id));
  pending.delete(job.id);
  if (sb && me) await sb.from(TABLE).delete().eq('id', job.id);
}

export const unsentCount = () => readCache().filter((j) => j.dirty).length;
