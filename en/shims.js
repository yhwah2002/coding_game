// 練習版的 Node 模組：在瀏覽器裡就能練 Express、JWT、bcrypt、SQLite、zod。
// 用法和真的套件一樣（常用的部分），之後搬到自己的電腦只要 npm install 就能換成正版。
var Shims = (() => {
  // ---- SHA-256 與 HMAC（同步版） ----
  const K = []; { let n = 2; const pr = x => { for (let i = 2; i * i <= x; i++) if (x % i === 0) return false; return true; }; while (K.length < 64) { if (pr(n)) K.push((Math.cbrt(n) % 1) * 4294967296 | 0); n++; } }
  const utf = s => typeof s === 'string' ? [...new TextEncoder().encode(s)] : [...s];
  const shaBytes = input => {
    const m = utf(input), L = m.length * 8, H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    m.push(128); while (m.length % 64 !== 56) m.push(0);
    for (let i = 7; i >= 0; i--) m.push(Math.floor(L / 2 ** (i * 8)) & 255);
    const r = (x, n) => (x >>> n) | (x << (32 - n));
    for (let o = 0; o < m.length; o += 64) {
      const w = []; for (let i = 0; i < 64; i++) w[i] = i < 16 ? (m[o + i * 4] << 24 | m[o + i * 4 + 1] << 16 | m[o + i * 4 + 2] << 8 | m[o + i * 4 + 3]) : ((r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10)) + w[i - 7] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 16]) | 0;
      let [a, b, c, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) { const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0; h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0; }
      [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) | 0; });
    }
    return H.flatMap(x => [x >>> 24, (x >>> 16) & 255, (x >>> 8) & 255, x & 255]);
  };
  const hex = b => b.map(x => x.toString(16).padStart(2, '0')).join('');
  const b64 = b => btoa(String.fromCharCode(...b)), b64u = b => b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const un64u = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
  const hmac = (key, msg) => { let k = utf(key); if (k.length > 64) k = shaBytes(k); while (k.length < 64) k.push(0); return shaBytes([...k.map(x => x ^ 0x5c), ...shaBytes([...k.map(x => x ^ 0x36), ...utf(msg)])]); };
  const enc = (b, f) => f === 'hex' ? hex(b) : f === 'base64' ? b64(b) : f === 'base64url' ? b64u(b) : b;
  const hasher = fn => { let s = []; const h = { update: x => { s = s.concat(utf(x)); return h; }, digest: f => enc(fn(s), f) }; return h; };
  if (!globalThis.Buffer) globalThis.Buffer = class Buffer extends Uint8Array {
    static from(v, f) { let a = v; if (typeof v === 'string') a = f === 'hex' ? (v.match(/../g) || []).map(x => parseInt(x, 16)) : /^base64/.test(f || '') ? [...atob(v.replace(/-/g, '+').replace(/_/g, '/').replace(/[^A-Za-z0-9+/]/g, ''))].map(c => c.charCodeAt(0)) : [...new TextEncoder().encode(v)]; const b = new Buffer(a.length); b.set(a); return b; }
    static isBuffer(b) { return b instanceof Buffer; } equals(o) { return this.length === o.length && this.every((x, i) => x === o[i]); }
    toString(f) { return f === 'hex' || /^base64/.test(f || '') ? enc([...this], f) : new TextDecoder().decode(this); }
  };
  const randomBytes = n => { const a = [...crypto.getRandomValues(new Uint8Array(n))]; a.toString = f => enc([...a], f || 'hex'); return a; };
  const cryptoM = {
    createHash: () => hasher(shaBytes), createHmac: (_, key) => hasher(s => hmac(key, s)), randomBytes, randomUUID: () => crypto.randomUUID ? crypto.randomUUID() : hex(randomBytes(16)).replace(/(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-'),
    timingSafeEqual: (a, b) => { a = utf(a); b = utf(b); if (a.length !== b.length) throw new RangeError('Input buffers must have the same byte length'); let d = 0; a.forEach((x, i) => { d |= x ^ b[i]; }); return d === 0; },
  };
  // ---- bcrypt：練習版，同樣有鹽、同樣慢雜湊的概念 ----
  const slow = (pw, salt, cost) => { let h = shaBytes(salt + pw); for (let i = 0; i < Math.min(2 ** cost, 1024); i++) h = shaBytes([...h, ...utf(salt)]); return b64(h).slice(0, 31).replace(/\+/g, '.'); };
  const bcrypt = {
    hashSync: (pw, cost = 10) => { if (typeof pw !== 'string') throw new Error('data and salt arguments required'); const c = +cost || 10, salt = b64(randomBytes(16)).slice(0, 22).replace(/\+/g, '.'); return `$2b$${String(c).padStart(2, '0')}$${salt}${slow(pw, salt, c)}`; },
    compareSync: (pw, h) => { const m = /^\$2b\$(\d\d)\$(.{22})(.{31})$/.exec(h || ''); return !!m && slow(String(pw), m[2], +m[1]) === m[3]; },
    hash: async (p, c) => bcrypt.hashSync(p, c), compare: async (p, h) => bcrypt.compareSync(p, h),
  };
  // ---- jsonwebtoken ----
  class JsonWebTokenError extends Error { constructor(m) { super(m); this.name = 'JsonWebTokenError'; } }
  class TokenExpiredError extends JsonWebTokenError { constructor() { super('jwt expired'); this.name = 'TokenExpiredError'; } }
  const secs = v => typeof v === 'number' ? v : (m => +m[1] * ({ s: 1, m: 60, h: 3600, d: 86400 }[m[2]] || 0.001))(/^(-?\d+)\s*([smhd]?)/.exec(v));
  const jwt = {
    sign: (p, key, o = {}) => { if (!key) throw new Error('secretOrPrivateKey must have a value'); const now = Math.floor(Date.now() / 1000), b = { ...p, iat: now }; if (o.expiresIn !== undefined) b.exp = Math.floor(now + secs(o.expiresIn)); const h = b64u(utf(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))) + '.' + b64u(utf(JSON.stringify(b))); return h + '.' + b64u(hmac(key, h)); },
    decode: t => { try { return JSON.parse(un64u(t.split('.')[1])); } catch { return null; } },
    verify: (t, key) => { const p = String(t || '').split('.'); if (!t) throw new JsonWebTokenError('jwt must be provided'); if (p.length !== 3) throw new JsonWebTokenError('jwt malformed'); if (b64u(hmac(key, p[0] + '.' + p[1])) !== p[2]) throw new JsonWebTokenError('invalid signature'); const b = jwt.decode(t); if (b.exp !== undefined && b.exp <= Date.now() / 1000) throw new TokenExpiredError(); return b; },
    JsonWebTokenError, TokenExpiredError,
  };
  // ---- better-sqlite3（底下是真的 SQLite） ----
  class SqliteError extends Error { constructor(m) { super(m); this.name = 'SqliteError'; this.code = /UNIQUE/.test(m) ? 'SQLITE_CONSTRAINT_UNIQUE' : /FOREIGN/.test(m) ? 'SQLITE_CONSTRAINT_FOREIGNKEY' : /constraint/i.test(m) ? 'SQLITE_CONSTRAINT' : 'SQLITE_ERROR'; } }
  let SQL = null;
  function Database() {
    if (!SQL) throw new Error('SQLite is not loaded yet');
    const db = new SQL.Database(); db.run('PRAGMA foreign_keys=ON');
    const wrap = f => { try { return f(); } catch (e) { throw e instanceof Error && /constraint|syntax|no such|column|values/i.test(e.message) ? new SqliteError(e.message) : e; } };
    const bind = a => a.length === 1 && a[0] && typeof a[0] === 'object' && !Array.isArray(a[0]) ? Object.fromEntries(Object.entries(a[0]).flatMap(([k, v]) => [['@' + k, v], [':' + k, v], ['$' + k, v]])) : a.flat().map(v => { if (v === undefined || (v && typeof v === 'object')) throw new TypeError('SQLite3 can only bind numbers, strings, bigints, buffers, and null'); return typeof v === 'boolean' ? +v : v; });
    const rows = (sql, a) => wrap(() => { const st = db.prepare(sql); try { st.bind(bind(a)); const r = []; while (st.step()) r.push(st.getAsObject()); return r; } finally { st.free(); } });
    const me = {
      exec: s => { wrap(() => db.exec(s)); return me; }, pragma: s => rows('PRAGMA ' + s, []), close() { db.close(); },
      prepare: sql => { wrap(() => db.prepare(sql).free()); return { all: (...a) => rows(sql, a), get: (...a) => rows(sql, a)[0], run: (...a) => { rows(sql, a); return { changes: db.getRowsModified(), lastInsertRowid: db.exec('select last_insert_rowid()')[0].values[0][0] }; } }; },
      transaction: f => (...a) => { db.run('BEGIN'); try { const r = f(...a); db.run('COMMIT'); return r; } catch (e) { db.run('ROLLBACK'); throw e; } },
    };
    return me;
  }
  // ---- zod（常用部分） ----
  const zod = (() => {
    class ZodError extends Error { constructor(i) { super(JSON.stringify(i)); this.name = 'ZodError'; this.issues = this.errors = i; } flatten() { const f = {}; this.issues.forEach(x => (f[x.path[0]] ??= []).push(x.message)); return { fieldErrors: f }; } }
    const mk = (base, checks = [], opt = {}) => {
      const run = (v, path, out) => { if (v === undefined && 'def' in opt) v = opt.def; if (v === undefined && opt.opt || v === null && opt.nul) return v; if (opt.pre) v = opt.pre(v); const n = out.length, r = base(v, path, out); if (out.length > n) return r; let x = r; for (const c of checks) { if (c.t) x = c.t(x); else if (!c.f(x)) out.push({ path, message: c.m }); } return x; };
      const add = (f, m) => mk(base, [...checks, { f, m: typeof m === 'string' ? m : m?.message }], opt), z = {
        _run: run, optional: () => mk(base, checks, { ...opt, opt: true }), nullable: () => mk(base, checks, { ...opt, nul: true }), default: d => mk(base, checks, { ...opt, def: d }),
        min: (n, m) => add(v => (typeof v === 'number' ? v : v.length) >= n, m || `Too small: expected >=${n}`), max: (n, m) => add(v => (typeof v === 'number' ? v : v.length) <= n, m || `Too big: expected <=${n}`), int: m => add(Number.isInteger, m || 'Expected int'), positive: m => add(v => v > 0, m || 'Too small: expected >0'),
        email: m => add(v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), m || 'Invalid email address'), url: m => add(v => /^https?:\/\/./.test(v), m || 'Invalid URL'), regex: (r, m) => add(v => r.test(v), m || 'Invalid'), refine: (f, m) => add(f, m || 'Invalid input'), trim: () => mk(base, [...checks, { t: v => v.trim() }], opt), toLowerCase: () => mk(base, [...checks, { t: v => v.toLowerCase() }], opt), transform: t => mk(base, [...checks, { t }], opt),
        safeParse: v => { const out = [], d = run(v, [], out); return out.length ? { success: false, error: new ZodError(out) } : { success: true, data: d }; }, parse: v => { const r = z.safeParse(v); if (!r.success) throw r.error; return r.data; },
      }; return z;
    };
    const ty = (t, pre) => mk((v, p, o) => { if (typeof v !== t || Number.isNaN(v)) o.push({ path: p, message: v === undefined ? `Invalid input: expected ${t}, received undefined` : `Invalid input: expected ${t}, received ${v === null ? 'null' : typeof v}` }); return v; }, [], pre ? { pre } : {});
    const object = shape => Object.assign(mk((v, p, o) => { if (!v || typeof v !== 'object' || Array.isArray(v)) { o.push({ path: p, message: 'Invalid input: expected object' }); return v; } const r = {}; for (const k in shape) { const x = shape[k]._run(v[k], [...p, k], o); if (x !== undefined) r[k] = x; } return r; }), { shape, partial: () => object(Object.fromEntries(Object.entries(shape).map(([k, s]) => [k, s.optional()]))) });
    const z = { string: () => ty('string'), number: () => ty('number'), boolean: () => ty('boolean'), any: () => mk(v => v), object, array: s => mk((v, p, o) => { if (!Array.isArray(v)) { o.push({ path: p, message: 'Invalid input: expected array' }); return v; } return v.map((x, i) => s._run(x, [...p, i], o)); }), enum: xs => mk((v, p, o) => { if (!xs.includes(v)) o.push({ path: p, message: `Invalid option: expected one of ${xs.join('|')}` }); return v; }), literal: x => mk((v, p, o) => { if (v !== x) o.push({ path: p, message: 'Invalid literal' }); return v; }), coerce: { number: () => ty('number', Number), string: () => ty('string', String) }, ZodError };
    z.z = z; return z;
  })();
  // ---- express ----
  const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  const PHR = { 200: 'OK', 201: 'Created', 204: 'No Content', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 409: 'Conflict', 429: 'Too Many Requests', 500: 'Internal Server Error' };
  let last = null, clock = 0;
  const toRe = (p, end) => { const keys = []; if (p instanceof RegExp) return { re: p, keys }; const s = p.replace(/\/$/, '').replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\w*/g, '.*').replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }); return { re: new RegExp('^' + s + (end ? '/?$' : '(?=/|$)')), keys }; };
  const router = () => {
    const st = [], r = function (req, res, next) { return r.handle(req, res, next); };
    const put = (m, p, fs, end) => fs.flat().forEach(f => { if (typeof f !== 'function') throw new TypeError(`Route.${m || 'use'}() requires a callback function but got a [object ${f === undefined ? 'Undefined' : 'Object'}]`); st.push({ m, ...toRe(p, end), f, sub: !end }); });
    for (const m of ['get', 'post', 'put', 'patch', 'delete', 'all']) r[m] = (p, ...f) => { if (m === 'get' && !f.length) return r.settings?.[p]; put(m === 'all' ? '*' : m.toUpperCase(), p, f, true); return r; };
    r.use = (p, ...f) => { if (typeof p !== 'string') { f.unshift(p); p = ''; } put('', p, f, false); return r; };
    r.handle = async (req, res, done) => {
      let i = 0; const next = async err => {
        for (; i < st.length;) {
          const l = st[i++]; if ((l.f.length === 4) !== !!err) continue; if (l.m && l.m !== '*' && l.m !== req.method && !(req.method === 'HEAD' && l.m === 'GET')) continue;
          const q = l.re.exec(req.path); if (!q) continue; const save = [req.path, req.params]; if (l.keys.length) { req.params = { ...req.params }; l.keys.forEach((k, j) => { req.params[k] = decodeURIComponent(q[j + 1]); }); } if (l.sub && q[0]) req.path = req.path.slice(q[0].length) || '/';
          const nx = e => { [req.path, req.params] = save; return next(e); };
          try { return await (err ? l.f(err, req, res, nx) : l.f(req, res, nx)); } catch (e) { [req.path, req.params] = save; return next(e || new Error('undefined error')); }
        }
        return done(err);
      }; return next();
    };
    return r;
  };
  const express = () => {
    const app = router(); app.settings = {}; app.locals = {}; app.set = (k, v) => { app.settings[k] = v; return app; }; app.enable = app.disable = () => app; last = app;
    app.listen = (port, cb) => { app.port = port; if (typeof cb === 'function') cb(); return { close: f => f?.() }; };
    app.call = async (method, url, { body, headers = {}, ip = '127.0.0.1' } = {}) => {
      const [path, qs = ''] = url.split('?'), h = {}; for (const k in headers) h[k.toLowerCase()] = headers[k]; if (body !== undefined && typeof body === 'object' && !h['content-type']) h['content-type'] = 'application/json';
      const req = { method: method.toUpperCase(), url, originalUrl: url, path, params: {}, query: Object.fromEntries(new URLSearchParams(qs)), headers: h, raw: body, body: undefined, ip, app, get: k => h[k.toLowerCase()], header: k => h[k.toLowerCase()], cookies: Object.fromEntries((h.cookie || '').split('; ').filter(Boolean).map(c => c.split('='))) };
      const out = { status: 200, headers: {}, body: undefined }; let sent = false, fin; const wait = new Promise(r => { fin = r; }), evs = [];
      const send = b => { if (sent) throw new Error('Cannot set headers after they are sent to the client'); sent = true; out.body = b; evs.forEach(f => f()); fin(); return res; };
      const res = { locals: {}, get statusCode() { return out.status; }, set statusCode(v) { out.status = v; }, get headersSent() { return sent; }, status: s => { out.status = s; return res; }, set: (k, v) => { if (typeof k === 'object') for (const x in k) res.set(x, k[x]); else out.headers[k.toLowerCase()] = String(v); return res; }, json: b => { out.headers['content-type'] ??= 'application/json; charset=utf-8'; return send(clone(b) ?? null); }, send: b => { if (b && typeof b === 'object') return res.json(b); out.headers['content-type'] ??= 'text/html; charset=utf-8'; return send(b === undefined ? '' : String(b)); }, sendStatus: s => { out.status = s; return res.send(PHR[s] || String(s)); }, end: b => send(b ?? ''), redirect: (s, u) => { out.status = u ? s : 302; out.headers.location = u || s; return send(''); }, type: t => res.set('content-type', t), on: (e, f) => { if (e === 'finish') evs.push(f); return res; }, cookie: (k, v, o = {}) => { (out.cookies ??= {})[k] = { value: String(v), ...o }; return res; }, clearCookie: k => { (out.cookies ??= {})[k] = { value: '' }; return res; } };
      res.setHeader = res.header = res.set; res.getHeader = k => out.headers[k.toLowerCase()];
      app.handle(req, res, e => { if (sent) return; if (e) { out.status = e.status || e.statusCode || 500; send(e.expose === false ? PHR[500] : e.stack ? `${e.name}: ${e.message}` : String(e)); } else { out.status = 404; send(`Cannot ${req.method} ${path}`); } });
      const t = setTimeout(() => { if (!sent) { out.status = 0; out.body = 'No response: this route forgot res.json() or next()'; fin(); } }, 800); await wait; clearTimeout(t); return out;
    };
    return app;
  };
  express.Router = router; express.static = () => (q, s, n) => n(); express.urlencoded = () => (q, s, n) => n();
  express.json = (o = {}) => function jsonParser(req, res, next) { if (/json/.test(req.headers['content-type'] || '') && req.raw !== undefined) { const lim = parseFloat(o.limit) * (/mb/i.test(o.limit) ? 1048576 : /kb/i.test(o.limit) ? 1024 : 1) || 102400; if (JSON.stringify(req.raw).length > lim) return next(Object.assign(new Error('request entity too large'), { status: 413 })); if (typeof req.raw === 'string') { try { req.body = JSON.parse(req.raw); } catch (e) { return next(Object.assign(e, { status: 400 })); } } else req.body = clone(req.raw); } else req.body ??= {}; return next(); };
  const cors = (o = {}) => (req, res, next) => { const og = o.origin; const ok = !og || og === '*' ? '*' : Array.isArray(og) ? og.includes(req.headers.origin) ? req.headers.origin : null : og; if (ok) res.set('Access-Control-Allow-Origin', ok); if (req.method === 'OPTIONS') return res.sendStatus(204); return next(); };
  const helmet = () => (req, res, next) => { res.set({ 'Content-Security-Policy': "default-src 'self'", 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Strict-Transport-Security': 'max-age=31536000' }); return next(); };
  const rateLimit = ({ windowMs = 60000, max, limit, message = 'Too many requests, please try again later.' } = {}) => { const hit = new Map(), m = limit ?? max ?? 5; return (req, res, next) => { const now = Date.now() + clock, h = (hit.get(req.ip) || []).filter(t => now - t < windowMs); if (h.length >= m) return res.status(429).send(message); h.push(now); hit.set(req.ip, h); return next(); }; }; rateLimit.rateLimit = rateLimit;
  class EventEmitter { constructor() { this.h = {}; } on(e, f) { (this.h[e] ??= []).push(f); return this; } off(e, f) { this.h[e] = (this.h[e] || []).filter(x => x !== f); return this; } once(e, f) { const g = (...a) => { this.off(e, g); f(...a); }; return this.on(e, g); } emit(e, ...a) { const l = this.h[e] || []; [...l].forEach(f => f.apply(this, a)); return l.length > 0; } } EventEmitter.EventEmitter = EventEmitter;
  // ---- 練習用的外部 API ----
  const USERS = [{ id: 1, name: 'Slink', city: 'Taipei' }, { id: 2, name: 'Coco', city: 'Taichung' }, { id: 3, name: 'Bruno', city: 'Kaohsiung' }]; let flaky = 0;
  const net = async (url, o = {}) => {
    const u = new URL(url, 'https://api.dojo.test'), R = (status, b) => ({ ok: status < 300, status, statusText: PHR[status] || '', headers: new Map([['content-type', 'application/json']]), json: async () => { if (typeof b === 'string') throw new SyntaxError(`Unexpected token '${b[0]}', "${b.slice(0, 12)}"... is not valid JSON`); return clone(b); }, text: async () => typeof b === 'string' ? b : JSON.stringify(b), clone() { return this; } });
    await new Promise((r, j) => { const t = setTimeout(r, u.pathname === '/slow' ? 1500 : u.host ? 60 : 15); o.signal?.addEventListener('abort', () => { clearTimeout(t); j(o.signal.reason ?? new DOMException('The operation was aborted.', 'AbortError')); }); if (o.signal?.aborted) j(new DOMException('The operation was aborted.', 'AbortError')); });
    if (last && (u.host === 'api.dojo.test' && !/^https:/.test(url) || u.hostname === 'localhost')) { let b = o.body; const r = await last.call(o.method || 'GET', u.pathname + u.search, { body: typeof b === 'string' && !/json/i.test(JSON.stringify(o.headers || {})) ? undefined : b, headers: o.headers }); return R(r.status, r.body); }
    if (u.host !== 'api.dojo.test') throw new TypeError('Failed to fetch (the practice network only has https://api.dojo.test)'); const p = u.pathname;
    if (p === '/users' && (o.method || 'GET') === 'GET') return R(200, USERS); let m = /^\/users\/(\d+)$/.exec(p); if (m) { const x = USERS.find(x => x.id === +m[1]); return x ? R(200, x) : R(404, { error: 'not found' }); }
    if (p === '/users') { const b = JSON.parse(o.body || '{}'); return b.name ? R(201, { id: 4, ...b }) : R(400, { error: 'name required' }); }
    if (p === '/weather') { const c = u.searchParams.get('city'), t = { Taipei: 28, Taichung: 30, Kaohsiung: 32 }[c]; return t ? R(200, { city: c, temp: t }) : R(404, { error: 'unknown city' }); }
    if (p === '/flaky') return ++flaky % 3 ? R(503, { error: 'busy' }) : R(200, { ok: true }); if (p === '/broken') return R(200, '<html>oops'); if (p === '/slow') return R(200, { ok: true }); return R(404, { error: 'not found' });
  };
  // ---- require ----
  const make = ({ files = {}, load } = {}) => {
    const FS = files, cache = {}, norm = p => String(p).replace(/^(\.\/)+/, '');
    const fsM = { readFileSync: p => { const k = norm(p); if (!(k in FS)) throw Object.assign(new Error(`ENOENT: no such file or directory, open '${p}'`), { code: 'ENOENT' }); return FS[k]; }, writeFileSync: (p, s) => { FS[norm(p)] = String(s); }, appendFileSync: (p, s) => { FS[norm(p)] = (FS[norm(p)] || '') + s; }, existsSync: p => norm(p) in FS, unlinkSync: p => { delete FS[norm(p)]; } };
    fsM.promises = { readFile: async p => fsM.readFileSync(p), writeFile: async (p, s) => fsM.writeFileSync(p, s) };
    const res = (...a) => { let p = []; for (const s of a.join('/').split('/')) { if (s === '..') p.pop(); else if (s && s !== '.') p.push(s); } return p.join('/'); };
    const pathM = { join: (...a) => (a[0]?.startsWith('/') ? '/' : '') + res(...a), resolve: (...a) => { let i = a.length - 1; while (i > 0 && !a[i].startsWith('/')) i--; return '/' + res(...a.slice(i)); }, basename: (p, e) => { const b = p.split('/').pop(); return e && b.endsWith(e) ? b.slice(0, -e.length) : b; }, extname: p => /\.[^./]+$/.exec(p)?.[0] || '', dirname: p => p.split('/').slice(0, -1).join('/') || '.', sep: '/', normalize: p => (p.startsWith('/') ? '/' : '') + res(p) };
    const env = {}; const process = { env, argv: ['node', 'main.js'], cwd: () => '/app', on() {}, exit() {}, uptime: () => 1 };
    const dotenv = { config: () => { for (const l of (FS['.env'] || '').split('\n')) { const m = /^\s*(\w+)\s*=\s*(.*?)\s*$/.exec(l); if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2'); } return { parsed: env }; } };
    const MOD = { express, crypto: cryptoM, bcrypt, bcryptjs: bcrypt, jsonwebtoken: jwt, 'better-sqlite3': Database, zod, cors, helmet, 'express-rate-limit': rateLimit, events: EventEmitter, fs: fsM, 'fs/promises': fsM.promises, path: pathM, dotenv };
    const require = n => { n = n.replace(/^node:/, ''); if (n === 'dotenv/config') { dotenv.config(); return {}; } if (MOD[n]) return MOD[n]; if (/^\.\.?\//.test(n)) { const b = norm(n), k = [b, b + '.js', b + '.ts', b + '.jsx', b + '.json', b + '/index.js'].find(x => x in FS); if (!k) throw Object.assign(new Error(`Cannot find module '${n}'`), { code: 'MODULE_NOT_FOUND' }); if (k.endsWith('.json')) return JSON.parse(FS[k]); if (!(k in cache)) { const m = { exports: {} }; cache[k] = m; load(FS[k], m, k); } return cache[k].exports; } throw Object.assign(new Error(`Cannot find module '${n}' (this package is not in the practice environment)`), { code: 'MODULE_NOT_FOUND' }); };
    return { require, process, FS, MOD };
  };
  return { make, net, setSQL: s => { SQL = s; }, app: () => last, reset: () => { last = null; flaky = 0; clock = 0; }, tick: ms => { clock += ms; }, sha256: s => hex(shaBytes(s)), jwt, bcrypt };
})();
