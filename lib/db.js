// Tiny storage layer. Uses Upstash Redis (via Vercel Marketplace) when its
// environment variables exist, otherwise an in-memory store (local testing only).
import { Redis } from '@upstash/redis';

const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

function makeUpstash() {
  const r = new Redis({ url, token });
  return {
    persistent: true,
    get: (k) => r.get(k),
    set: (k, v, ttl) => (ttl ? r.set(k, v, { ex: ttl }) : r.set(k, v)),
    setnx: async (k, v, ttl) => (await r.set(k, v, ttl ? { nx: true, ex: ttl } : { nx: true })) === 'OK',
    del: (...k) => r.del(...k),
    hget: (k, f) => r.hget(k, f),
    hgetall: async (k) => (await r.hgetall(k)) || {},
    hset: (k, o) => r.hset(k, o),
    hsetnx: async (k, f, v) => (await r.hsetnx(k, f, v)) === 1,
    hincrby: (k, f, n) => r.hincrby(k, f, n),
    hdel: (k, ...f) => (f.length ? r.hdel(k, ...f) : 0),
    sadd: (k, ...m) => (m.length ? r.sadd(k, ...m) : 0),
    srem: (k, ...m) => (m.length ? r.srem(k, ...m) : 0),
    smembers: async (k) => (await r.smembers(k)) || [],
    keys: async (p) => (await r.keys(p)) || [],
  };
}

function makeMemory() {
  const s = new Map();
  const ttl = new Map();
  const alive = (k) => {
    if (ttl.has(k) && ttl.get(k) < Date.now()) { s.delete(k); ttl.delete(k); }
    return s.has(k);
  };
  const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const hash = (k) => { if (!alive(k)) s.set(k, {}); return s.get(k); };
  const set = (k) => { if (!alive(k)) s.set(k, new Set()); return s.get(k); };
  return {
    persistent: false,
    get: async (k) => (alive(k) ? clone(s.get(k)) : null),
    set: async (k, v, t) => { s.set(k, clone(v)); if (t) ttl.set(k, Date.now() + t * 1000); else ttl.delete(k); return 'OK'; },
    setnx: async (k, v, t) => { if (alive(k)) return false; s.set(k, clone(v)); if (t) ttl.set(k, Date.now() + t * 1000); return true; },
    del: async (...ks) => { ks.forEach((k) => { s.delete(k); ttl.delete(k); }); return ks.length; },
    hget: async (k, f) => (alive(k) && f in s.get(k) ? s.get(k)[f] : null),
    hgetall: async (k) => (alive(k) ? { ...s.get(k) } : {}),
    hset: async (k, o) => { Object.assign(hash(k), o); return Object.keys(o).length; },
    hsetnx: async (k, f, v) => { const h = hash(k); if (f in h) return false; h[f] = v; return true; },
    hincrby: async (k, f, n) => { const h = hash(k); h[f] = Number(h[f] || 0) + n; return h[f]; },
    hdel: async (k, ...f) => { const h = hash(k); f.forEach((x) => delete h[x]); return f.length; },
    sadd: async (k, ...m) => { const x = set(k); m.forEach((i) => x.add(i)); return m.length; },
    srem: async (k, ...m) => { const x = set(k); m.forEach((i) => x.delete(i)); return m.length; },
    smembers: async (k) => (alive(k) ? [...s.get(k)] : []),
    keys: async (p) => { const re = new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'); return [...s.keys()].filter((k) => alive(k) && re.test(k)); },
  };
}

const globalKey = '__sciquest_db__';
export const db = globalThis[globalKey] || (globalThis[globalKey] = url && token ? makeUpstash() : makeMemory());
