'use strict';
// Grimoire Royale server: serves the page, keeps players and clans, and runs the matches.
const http = require('http'), fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const { WebSocketServer } = require('ws');
const THREE = require('./vendor/three.min.js');

const PORT = process.env.PORT || 8000, DATA = process.env.DATA_FILE || path.join(__dirname, 'data', 'players.json');
const MAX_HUMANS = 16, TOTAL = 24, MAX_ROOMS = +process.env.MAX_ROOMS || 8, TICK = 1000 / 30, QUICK_WAIT = 15;

// ---- the match code is shared with the browser; each room gets its own copy of its state
const FILES = ['data', 'profile', 'world', 'mages', 'sim'].map(f => new vm.Script(fs.readFileSync(path.join(__dirname, 'js', f + '.js'), 'utf8'), { filename: f + '.js' }));
const spare = [];
function newMatch() { if (spare.length) return spare.pop(); const c = vm.createContext({ THREE, console }); let r; for (const f of FILES) r = f.runInContext(c); return r; }
const { Library, LEVELS, ROBES } = (() => { const m = newMatch(); spare.push(m); return m; })();

// ---- saved players and clans
let db = { players: {}, clans: {}, accounts: {}, secret: crypto.randomBytes(24).toString('hex') }, dirty = false, SECRET, pool = null, busy = null;
const stored = new Map(), TABLES = ['players', 'clans', 'accounts'];             // stored: what the database already has
async function load() {
  if (process.env.DATABASE_URL) {
    const { Pool } = require('pg'); pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3, connectionTimeoutMillis: 8000, ssl: /\.render\.com/.test(process.env.DATABASE_URL) ? { rejectUnauthorized: false } : undefined }); pool.on('error', e => console.error('database:', e.message));
    for (let i = 1; pool; i++) {
      try { await pool.query('create table if not exists grimoire (kind text, id text, data jsonb not null, primary key (kind, id))'); for (const r of (await pool.query('select kind, id, data from grimoire')).rows) if (TABLES.includes(r.kind)) { db[r.kind][r.id] = r.data; stored.set(r.kind + '/' + r.id, JSON.stringify(r.data)); } console.log('Saving to the database'); break; }
      catch (e) { console.error('database not reachable, try ' + i + ':', e.message); if (i === 5) { console.error('RUNNING WITHOUT THE DATABASE: progress is only kept in browsers'); pool = null; } else await new Promise(r => setTimeout(r, 2000)); }
    }
  } else try { db = { ...db, ...JSON.parse(fs.readFileSync(DATA, 'utf8')) }; } catch (e) { if (e.code !== 'ENOENT') throw e; dirty = true; }
  SECRET = process.env.SAVE_SECRET || db.secret;
}
async function toDatabase() {
  const seen = new Set();
  for (const kind of TABLES) for (const id in db[kind]) { const k = kind + '/' + id, v = JSON.stringify(db[kind][id]); seen.add(k); if (stored.get(k) !== v) { await pool.query('insert into grimoire values ($1, $2, $3) on conflict (kind, id) do update set data = $3', [kind, id, v]); stored.set(k, v); } }
  for (const k of [...stored.keys()]) if (!seen.has(k)) { const i = k.indexOf('/'); await pool.query('delete from grimoire where kind = $1 and id = $2', [k.slice(0, i), k.slice(i + 1)]); stored.delete(k); }
}
async function flush() {
  if (busy) await busy; if (!dirty) return; dirty = false;
  if (pool) { busy = toDatabase().catch(e => { dirty = true; console.error('save failed:', e.message); }).finally(() => { busy = null; }); return busy; }
  try { fs.mkdirSync(path.dirname(DATA), { recursive: true }); fs.writeFileSync(DATA + '.tmp', JSON.stringify(db)); fs.renameSync(DATA + '.tmp', DATA); } catch (e) { console.error('save failed:', e.message); } }
setInterval(flush, 3000);
// Hosts with temporary disks forget the file on restart, so each player also keeps a signed copy they cannot edit.
const sign = s => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
function sealed(p) { const c = db.clans[p.clan], s = Buffer.from(JSON.stringify({ p, c: c && { ...c, members: undefined } })).toString('base64url'); return s + '.' + sign(s); }
function unseal(t, pid) {
  if (typeof t !== 'string' || t.length > 30000) return null; const [s, h] = t.split('.'); if (!s || !h) return null;
  const a = Buffer.from(sign(s)), b = Buffer.from(h); if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const d = JSON.parse(Buffer.from(s, 'base64url')); return d.p.pid === pid ? d : null;
}
const text = (s, n) => String(s ?? '').normalize('NFC').replace(/[\p{C}\p{Zl}\p{Zp}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, n);
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const code = (n, used) => { let c; do c = Array.from({ length: n }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join(''); while (used(c)); return c; };

// ---- connections
const online = new Map(), rooms = new Map();
const send = (c, o) => { if (c?.ws.readyState === 1) c.ws.send(typeof o === 'string' ? o : JSON.stringify(o)); };
const tagOf = p => db.clans[p.clan]?.tag || '';
function clanView(p) {
  const c = db.clans[p.clan]; if (!c) return null;
  return { code: c.code, name: c.name, tag: c.tag, wins: c.wins, elims: c.elims, members: c.members.map(i => db.players[i]).filter(Boolean).map(m => ({ name: m.name, wins: m.wins, elims: m.elims, on: online.has(m.pid), owner: m.pid === c.owner })) };
}
const topClans = () => Object.values(db.clans).sort((a, b) => b.wins - a.wins || b.elims - a.elims).slice(0, 8).map(c => ({ name: c.name, tag: c.tag, wins: c.wins, elims: c.elims, size: c.members.length }));
function sendProfile(c) { const { pid, ...p } = c.p; send(c, { t: 'you', p, clan: clanView(c.p), top: topClans(), save: sealed(c.p) }); }
const touch = p => { p.rev = (p.rev || 0) + 1; dirty = true; };            // the highest rev is the newest copy
function saved(c) { touch(c.p); sendProfile(c); }

// ---- accounts: a name and password that lead to the same player on any device
const scrypt = require('util').promisify(crypto.scrypt), tries = new Map();
const token = p => `acct.${p.pid}.${p.tv || 0}.${sign('login ' + p.pid + ' ' + (p.tv || 0))}`;
const tooMany = (k, max) => { const n = (tries.get(k) || 0) + 1; tries.set(k, n); return n > max; };
setInterval(() => tries.clear(), 600000);
const hash = async (pass, salt) => (await scrypt(pass, salt, 32)).toString('hex');
const goodPass = s => typeof s === 'string' && s.length >= 8 && s.length <= 100;
function dropMember(id, pid) { const k = db.clans[id]; if (!k) return; k.members = k.members.filter(i => i !== pid); if (!k.members.length) delete db.clans[id]; else if (k.owner === pid) k.owner = k.members[0]; dirty = true; }

function hello(c, m) {
  if (c.p || typeof m.key !== 'string' || !/^[\w.-]{20,120}$/.test(m.key)) return;
  const acct = m.key.startsWith('acct.'), part = m.key.split('.'), pid = acct ? part[1] : crypto.createHash('sha256').update(m.key).digest('hex').slice(0, 20); let p = db.players[pid], old = null;
  try { old = unseal(m.save, pid); } catch { /* not a save of ours */ }
  const newest = old && (old.p.rev || 0) > (p?.rev || 0) ? old.p : p;
  if (acct ? m.key !== token({ pid, tv: +part[2] }) || +part[2] !== (newest?.tv ?? +part[2]) : newest?.user) return send(c, { t: 'signedout' });
  if (newest && newest !== p) {                          // the server forgot something this browser still has
    if (p && p.clan !== newest.clan) dropMember(p.clan, pid); p = newest;
    if (old.c) { const k = db.clans[old.c.code] ??= { ...old.c, members: [] }; if (!k.members.includes(pid)) k.members.push(pid); } else p.clan = '';
    if (p.user && !db.accounts[p.user.toLowerCase()]) p.user = '';                  // they can set it up again
    db.players[pid] = p;
  }
  if (!p) {
     p = { pid, ...Library.fresh(text(m.name, 16) || 'Mage ' + crypto.randomInt(100, 999)) };
    db.players[pid] = p;
  }
  if (p.clan && !db.clans[p.clan]) p.clan = '';
  const other = online.get(pid); if (other) { send(other, { t: 'bye', why: 'You opened the game somewhere else.' }); other.ws.close(); left(other); }
  c.p = p; online.set(pid, c); saved(c);
  for (const r of rooms.values()) { const s = r.seats.get(pid); if (s) { s.c = c; c.room = r; clearTimeout(s.gone); if (r.match && s.e?.alive) { r.match.link(s.e, true); s.here = false; send(c, r.match.full(s.e)); } else { s.here = true; } roomState(r); break; } }
}

// ---- rooms
function makeRoom(pub) { if (rooms.size >= MAX_ROOMS) return null; const r = { code: code(4, c => rooms.has(c)), pub, seats: new Map(), host: '', set: { level: 'normal', bots: true, allies: true }, match: null, startAt: 0, left: 0 }; rooms.set(r.code, r); return r; }
function roomState(r) {
  const here = [...r.seats].filter(([, s]) => s.c); if (!r.seats.get(r.host)?.c) r.host = here[0]?.[0] || '';
  const o = { t: 'room', code: r.code, pub: r.pub, set: r.set, playing: !!r.match, left: r.left, wait: r.startAt ? Math.max(0, Math.ceil((r.startAt - Date.now()) / 1000)) : 0,
    who: here.map(([pid, s]) => ({ name: s.c.p.name, tag: tagOf(s.c.p), robe: s.c.p.robe, host: pid === r.host, here: s.here })) };
  for (const [pid, s] of here) send(s.c, { ...o, host: pid === r.host });
}
function enter(c, r) {
  if (c.room === r) return roomState(r); leave(c);
  if ([...r.seats.values()].length >= MAX_HUMANS) return send(c, { t: 'oops', why: 'That room is full.' });
  r.seats.set(c.p.pid, { c, here: true, e: null }); c.room = r; if (r.pub && !r.match) { const min = Date.now() + 8000; r.startAt = r.startAt ? Math.max(r.startAt, min) : Date.now() + QUICK_WAIT * 1000; } roomState(r);
}
function leave(c) {
  const r = c.room; if (!r) return; c.room = null; const s = r.seats.get(c.p.pid);
  if (s?.e && r.match) { if (s.e.alive) r.match.link(s.e, false), s.e.hp = 0, quit(r, s.e); } if (r.seats.get(c.p.pid) === s) r.seats.delete(c.p.pid);
  after(r);
}
const quit = (r, e) => r.match.drop(e);
function after(r) { if (!r.seats.size) { if (r.match) endMatch(r); rooms.delete(r.code); } else roomState(r); }
function left(c) {                                        // connection lost: hold the seat for a short while
  if (!c.p || online.get(c.p.pid) !== c) return; online.delete(c.p.pid); const r = c.room; c.room = null; if (!r) return;
  const s = r.seats.get(c.p.pid); if (!s) return; s.c = null; if (r.match && s.e?.alive) r.match.link(s.e, false);
  s.gone = setTimeout(() => { if (s.c) return; if (r.match && s.e?.alive) quit(r, s.e); r.seats.delete(c.p.pid); after(r); }, 20000); roomState(r);
}
function begin(r) {
  const seats = [...r.seats].filter(([, s]) => s.c && s.here); r.startAt = 0; if (!seats.length || r.match) return;
  const m = r.match = newMatch(), clans = new Set(seats.map(([pid, s]) => r.set.allies && s.c.p.clan || pid)), bots = r.set.bots || clans.size < 2;
  m.start(seats.map(([pid, s]) => { const p = s.c.p; return { name: p.name, robe: p.robe, human: true, books: m.Library.carry(p), clan: p.clan, tag: tagOf(p) }; }), { allies: r.set.allies, level: r.set.level, total: bots ? TOTAL : 0 });
  m.hooks.died = (e, by) => { const f = seats.find(([, s]) => s.e === e); if (f && !e.done) finish(r, f[0], f[1], e, by); };
  m.hooks.won = l => { for (const e of l) { const f = seats.find(([, s]) => s.e === e); if (f && !e.done) finish(r, f[0], f[1], e, null); } r.endAt = Date.now() + 1500; };
  seats.forEach(([, s], i) => { s.e = m.mages[i]; s.here = false; s.c && send(s.c, m.full(s.e)); });
  r.last = Date.now(); r.n = 0; r.endAt = 0; roomState(r);
}
function finish(r, pid, s, e, by) {
  e.done = true; const p = db.players[pid], won = e.place === 1, c = db.clans[p.clan]; touch(p); p.games++; p.elims += e.elims; if (won) p.wins++;
  if (c) { c.elims += e.elims; if (won && r.clanWon !== r.match) { r.clanWon = r.match; c.wins++; } }
  const fav = Library.favourite(e.mine), made = fav && Library.forge(p, fav.own, won); dirty = true;
  if (s.c) { const h = by && by.books[by.slot]; send(s.c, { t: 'over', place: e.place, total: r.match.mages.length, by: by ? by.id : 0, elims: e.elims, casts: e.casts, evos: e.evos, forged: made || null, tried: !!fav }); sendProfile(s.c); }
}
function endMatch(r) { const m = r.match; r.match = null; r.clanWon = null; for (const s of r.seats.values()) { if (s.e && s.c) send(s.c, { t: 'end' }); s.e = null; } m.hooks.died = m.hooks.won = () => {}; if (spare.length < 3) spare.push(m); }

setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    if (!r.match) { if (r.startAt && now >= r.startAt) begin(r); continue; }
    try {
      let dt = Math.min(.25, (now - r.last) / 1000); r.last = now; while (dt > .001) { const d = Math.min(.036, dt); r.match.tick(d); dt -= d; }
      if (++r.n % 2 === 0) { const s = JSON.stringify(r.match.snap()); for (const x of r.seats.values()) if (x.c && x.e && !x.here) send(x.c, `{"t":"s","s":${s},"o":${JSON.stringify(r.match.own(x.e))}}`); }
      r.left = r.match.mages.filter(m => m.alive).length;
      if (!r.endAt && ![...r.seats.values()].some(s => s.e?.alive)) r.endAt = now + 12000;      // nobody left to play: let them watch a little
      if (r.endAt && now > r.endAt) { endMatch(r); roomState(r); }
    } catch (e) { console.error('match error', e); r.seats.forEach(s => send(s.c, { t: 'oops', why: 'The match had a problem and was stopped.' })); endMatch(r); spare.length = 0; roomState(r); }
  }
}, TICK);

// ---- messages
const acts = {
  profile(c, m) { const p = c.p; if (m.name !== undefined) p.name = text(m.name, 16) || p.name; if (ROBES.includes(m.robe)) p.robe = m.robe; if (Array.isArray(m.load)) Library.setLoad(p, m.load); saved(c); if (c.room) roomState(c.room); },
  quick(c) { const r = [...rooms.values()].find(r => r.pub && !r.match && r.seats.size < MAX_HUMANS) || makeRoom(true); r ? enter(c, r) : send(c, { t: 'oops', why: 'All rooms are busy. Try again in a minute.' }); },
  create(c) { leave(c); const r = makeRoom(false); r ? enter(c, r) : send(c, { t: 'oops', why: 'All rooms are busy. Try again in a minute.' }); },
  join(c, m) { const r = rooms.get(String(m.code || '').toUpperCase().trim()); r ? enter(c, r) : send(c, { t: 'oops', why: 'No room has that code.' }); },
  leave,
  back(c) { const r = c.room, s = r?.seats.get(c.p.pid); if (!s || (r.match && s.e?.alive)) return; s.here = true; if (r.pub && !r.match && !r.startAt) r.startAt = Date.now() + QUICK_WAIT * 1000; roomState(r); },
  set(c, m) { const r = c.room; if (!r || r.pub || r.host !== c.p.pid || r.match) return; if (LEVELS[m.level]) r.set.level = m.level; for (const k of ['bots', 'allies']) if (typeof m[k] === 'boolean') r.set[k] = m[k]; roomState(r); },
  go(c) { const r = c.room; if (r && !r.pub && r.host === c.p.pid) begin(r); },
  clanNew(c, m) {
    const name = text(m.name, 20), tag = text(m.tag, 4).toUpperCase().replace(/[^\p{L}\p{N}]/gu, ''); if (c.p.clan) return;
    if (name.length < 3 || tag.length < 2) return send(c, { t: 'oops', why: 'A clan needs a name of 3 to 20 letters and a tag of 2 to 4.' });
    if (Object.values(db.clans).some(k => k.tag === tag || k.name.toLowerCase() === name.toLowerCase())) return send(c, { t: 'oops', why: 'That clan name or tag is taken.' });
    const id = code(6, x => db.clans[x]); db.clans[id] = { code: id, name, tag, owner: c.p.pid, members: [c.p.pid], wins: 0, elims: 0 }; c.p.clan = id; touch(c.p); clanSaved(id);
  },
  clanJoin(c, m) { const k = db.clans[String(m.code || '').toUpperCase().trim()]; if (c.p.clan) return; if (!k) return send(c, { t: 'oops', why: 'No clan has that code.' }); if (k.members.length >= 30) return send(c, { t: 'oops', why: 'That clan is full.' }); k.members.push(c.p.pid); c.p.clan = k.code; touch(c.p); clanSaved(k.code); },
  clanLeave(c) { const k = db.clans[c.p.clan]; c.p.clan = ''; if (k) { dropMember(k.code, c.p.pid); if (db.clans[k.code]) clanSaved(k.code); } saved(c); },
  async signup(c, m) {
    const user = String(m.user || '').normalize('NFC'), id = user.toLowerCase(), no = why => send(c, { t: 'oops', why }); if (c.p.user) return;
    if (!/^[\p{L}\p{N}_]{3,16}$/u.test(user)) return no('A username needs 3 to 16 letters or numbers.'); if (!goodPass(m.pass)) return no('A password needs 8 or more characters.');
    if (tooMany('new ' + c.ip, 10)) return no('Too many tries. Wait ten minutes.'); if (db.accounts[id]) return no('That username is taken.');
    const salt = crypto.randomBytes(16).toString('hex'), h = await hash(m.pass, salt); if (Object.hasOwn(db.accounts, id) || c.p.user) return no('That username is taken.');
    db.accounts[id] = { salt, hash: h, pid: c.p.pid }; c.p.user = user; c.p.tv = (c.p.tv || 0) + 1; saved(c); send(c, { t: 'token', token: token(c.p), why: 'Account made. Your books are saved.' });
  },
  async login(c, m) {
    const id = String(m.user || '').normalize('NFC').toLowerCase(), no = why => send(c, { t: 'oops', why }); if (tooMany('ip ' + c.ip, 30) || tooMany('user ' + id, 10)) return no('Too many tries. Wait ten minutes.');
    const a = Object.hasOwn(db.accounts, id) ? db.accounts[id] : null, h = await hash(goodPass(m.pass) ? m.pass : 'x', a?.salt || 'none'), p = a && db.players[a.pid];
    if (!p || !crypto.timingSafeEqual(Buffer.from(h), Buffer.from(a.hash))) return no('Wrong username or password.'); send(c, { t: 'token', token: token(p), fresh: true });
  },
  async repass(c, m) {
    const a = db.accounts[(c.p.user || '').toLowerCase()]; if (!a || a.pid !== c.p.pid) return; if (!goodPass(m.pass)) return send(c, { t: 'oops', why: 'A password needs 8 or more characters.' });
    if (tooMany('new ' + c.ip, 10)) return; const salt = crypto.randomBytes(16).toString('hex'), h = await hash(m.pass, salt); Object.assign(a, { salt, hash: h }); c.p.tv = (c.p.tv || 0) + 1; saved(c); send(c, { t: 'token', token: token(c.p), why: 'Password changed. Other devices need to sign in again.' });
  },
  soloStart(c) { c.solo = Date.now(); },
  soloEnd(c, m) { if (!c.solo || Date.now() - c.solo < 40000) return send(c, { t: 'solo', forged: null }); c.solo = 0; const made = Library.forge(c.p, m.id, m.won === true); send(c, { t: 'solo', forged: made }); if (made) saved(c); },
};
function clanSaved(id) { dirty = true; for (const i of db.clans[id].members) { const o = online.get(i); if (o) { sendProfile(o); if (o.room) roomState(o.room); } } }

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const server = http.createServer((q, s) => {
  const u = q.url.split('?')[0]; if (u === '/health') return s.end('ok');
  const f = u === '/' ? '/index.html' : u; if (!/^\/(index\.html|(js|css|vendor)\/[\w.-]+\.(js|css))$/.test(f)) { s.writeHead(404); return s.end('Not found'); }
  fs.readFile(path.join(__dirname, f), (e, d) => { if (e) { s.writeHead(404); return s.end('Not found'); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)], 'cache-control': f.startsWith('/vendor') ? 'public, max-age=86400' : 'no-cache', 'x-content-type-options': 'nosniff' }); s.end(d); });
});
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 40000 });
wss.on('connection', (ws, q) => {
  const c = { ws, ip: String(q.headers['x-forwarded-for'] || q.socket.remoteAddress).split(',')[0].trim(), p: null, room: null, n: 0, solo: 0 }; ws.alive = true; ws.on('pong', () => { ws.alive = true; }); ws.on('error', () => {});
  ws.on('message', d => {
    if (++c.n > 150) return; let m; try { m = JSON.parse(d); } catch { return; } if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') return hello(c, m); if (!c.p) return;
    if (m.t === 'ping') return send(c, { t: 'pong', at: m.at });
    if (Object.hasOwn(acts, m.t)) return Promise.resolve(acts[m.t](c, m)).catch(e => console.error('message failed:', e));
    const s = c.room?.match && c.room.seats.get(c.p.pid); if (s?.e) c.room.match.input(s.e, m);
  });
  ws.on('close', () => left(c)); c.clear = () => { c.n = 0; }; ws.c = c;
});
setInterval(() => { for (const w of wss.clients) if (w.c) w.c.n = 0; for (const r of rooms.values()) if (!r.match && r.startAt || r.match) { if (r.match ? ![...r.seats.values()].some(s => s.here) : false) continue; roomState(r); } }, 1000);
setInterval(() => { for (const w of wss.clients) { if (!w.alive) { w.terminate(); continue; } w.alive = false; w.ping(); } }, 25000);
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, async () => { await Promise.race([flush(), new Promise(r => setTimeout(r, 8000))]); process.exit(0); });
load().then(() => server.listen(PORT, () => console.log('Grimoire Royale on port ' + PORT)));
