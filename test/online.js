'use strict';
// Runs the real server and plays against it with plain sockets. npm test
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm'), assert = require('assert'), WebSocket = require('ws');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grimoire-')), PORT = 8200 + Math.floor(Math.random() * 700), sleep = ms => new Promise(r => setTimeout(r, ms));
const boot = (file, secret) => new Promise(r => { const p = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL || '', PORT, DATA_FILE: path.join(dir, file), SAVE_SECRET: secret } }); p.stderr.on('data', d => /deprecated/.test(d) || console.error(String(d))); p.stdout.on('data', d => /on port/.test(d) && r(p)); });
function player(name, key, save) {
  const p = { name, key, got: [], ws: new WebSocket(`ws://127.0.0.1:${PORT}/ws`) }; p.send = (t, o) => p.ws.send(JSON.stringify({ t, ...o })); p.ws.on('open', () => p.send('hello', { key, name, save }));
  p.ws.on('message', d => { const m = JSON.parse(d); if (m.t === 's') { p.snaps = (p.snaps || 0) + 1; p.s = m; p.bytes = (p.bytes || 0) + d.length; } else { p[m.t] = m; p.got.push(m.t); } });
  p.wait = async (f, what) => { for (let i = 0; i < 160; i++) { if (f(p)) return; await sleep(50); } throw new Error(name + ' never saw: ' + what); }; return p;
}
function rules() {                                        // the match code on its own
  const c = vm.createContext({ THREE: require('../vendor/three.min.js'), console }); let M; for (const f of ['data', 'profile', 'world', 'mages', 'sim']) M = vm.runInContext(fs.readFileSync(path.join(__dirname, '../js', f + '.js'), 'utf8'), c);
  const run = s => vm.runInContext(s, c), people = [['A', 'X'], ['B', 'X'], ['C', '']].map(([name, clan]) => ({ name, clan, human: true, robe: 1 }));
  c.people = people; run(`Match.start(people, { allies: true, level: 'normal', total: 0 }); var [A,B,C]=mages; mages.forEach((e,i)=>{e.mode='ground';e.x=-60+i*3;e.z=60;e.y=heightAt(e.x,e.z)});var ended=null;hooks.won=l=>{ended=l.length}`);
  const hurt = (a, b) => run(`${b}.hp=100;struck({e:${a},b:held(${a}),s:stats(held(${a})),k:'arcane',dmg:20,hit:false},${b},20,false);100-${b}.hp`);
  assert.equal(run('foe(A,B)'), false); assert.equal(run('foe(A,C)'), true); assert.equal(hurt('A', 'C'), 20, 'players do full damage to each other');
  run('explode({e:A,b:held(A),s:{...stats(held(A)),splash:9},k:"arcane",dmg:50,hit:false},B.x,B.y+1,B.z)'); assert.equal(run('B.hp'), 100, 'clan mates are safe from each other'); assert(run('C.hp') < 80);
  run(`Match.input(A,{t:'m',v:[A.x+60,A.y,A.z,0,0,0,3]})`); assert(run('A.x') < -55, 'teleporting is refused'); run(`Match.input(A,{t:'m',v:[A.x+.2,A.y,A.z,0,0,0,3]})`); assert(run('A.x') > -60 + .1, 'walking is allowed');
  run('kill(C,A,"arcane")'); assert.equal(run('ended'), 2, 'clan mates win together'); assert.equal(run('A.place+B.place'), 2);
  // only special books build, and every combination of their evolutions works
  assert.equal(run(`(()=>{let bad=0;for(const k of SPECIAL)for(let n=0;n<8;n++){while(built.length)breakWall(built[0]);const b=makeBook(k);for(let i=0;i<3;i++)grow(b,n>>i&1);A.alive=true;A.books=[b];A.slot=0;A.cd=0;A.mana=100;A.mode='ground';A.shield=0;if(!cast(A,0,0,0)||built.length!==(n&4?1:k==='wall'?3:2)||A.shield!==(n&4?20:0)||built[0].hp!==(n&1?110:220))bad++}while(built.length)breakWall(built[0]);for(const k of FIGHT){A.books=[makeBook(k)];A.cd=0;A.mana=100;cast(A,0,0,0);if(built.length)bad++}return bad})()`), 0, 'special books build');
  assert.equal(run('Array.from({length:3000},()=>Library.fresh("x").books).flat().some(b=>BOOKS[b.kind].special)'), false); const sp = run('Array.from({length:4000},randomBook).filter(b=>BOOKS[b.kind].special).length') / 4000; assert(sp > .07 && sp < .13);
  // forging: right odds, always stronger, never past the top tier
  const f = run(`(()=>{let n=0;const N=20000;for(let i=0;i<N;i++){const p=Library.fresh('t');if(Library.forge(p,p.load[1],false))n++}const p=Library.fresh('t');let id=p.load[1],d=[],b;const dps=b=>{const s=stats(makeBook(b.kind,b));return s.dmg};d.push(dps(p.books[1]));while(b=Library.forge(p,id,true,0)){id=b.id;d.push(dps(b))}return {rate:n/N,d,kinds:new Set(p.books.slice(1).map(b=>b.kind)).size}})()`);
  assert(Math.abs(f.rate - .15) < .02, 'forge rate ' + f.rate); assert.equal(f.d.length, 5); assert.equal(f.kinds, 1); for (let i = 1; i < 5; i++) assert(f.d[i] > f.d[i - 1]);
  console.log('ok rules: teams, movement checks, forging (' + (f.rate * 100).toFixed(1) + '%)');
}
// TEST_DATABASE_URL must point at a throwaway database: its saved players are erased
async function wipe() { if (!process.env.TEST_DATABASE_URL) return; const { Client } = require('pg'), k = new Client({ connectionString: process.env.TEST_DATABASE_URL }); await k.connect(); await k.query('drop table if exists grimoire'); await k.end(); }
(async () => {
  rules(); await wipe(); let srv = await boot('a.json', 'test-secret');
  const [a, b, c] = ['a', 'b', 'c'].map((k, i) => player(['Ann', 'Ben', '<b>Cy</b>'][i], k.repeat(30))); for (const p of [a, b, c]) await p.wait(p => p.you, 'profile');
  assert.equal(a.you.p.books.length, 2); assert.equal(a.you.p.name, 'Ann'); assert(!/[<>]/.test(c.you.p.name)); assert(!('pid' in a.you.p));
  a.send('clanNew', { name: 'Ink Owls', tag: 'owl' }); await a.wait(p => p.you.clan, 'clan'); assert.equal(a.you.clan.tag, 'OWL');
  b.send('clanNew', { name: 'Ink Owls', tag: 'zzz' }); await b.wait(p => p.oops, 'taken name'); b.send('clanJoin', { code: a.you.clan.code }); await b.wait(p => p.you.clan, 'joined'); await a.wait(p => p.you.clan.members.length === 2, 'two members');
  c.send('join', { code: 'QQQQ' }); await c.wait(p => p.oops, 'bad code');
  a.send('create'); await a.wait(p => p.room, 'room'); for (const p of [b, c]) p.send('join', { code: a.room.code }); await a.wait(p => p.room.who.length === 3, 'three in room');
  b.send('go'); await sleep(200); assert(!b.start, 'only the host starts'); a.send('set', { bots: false }); a.send('go'); for (const p of [a, b, c]) await p.wait(p => p.start && p.snaps > 5, 'match running');
  assert.equal(a.start.mages.length, 3); assert(a.start.loot.length > 100); const me = p => p.s.s.m.find(m => m[0] === p.start.you);
  for (const p of [a, b, c]) p.send('jump'); await a.wait(p => me(p)?.[5] === 1, 'falling');
  a.bytes = 0; await sleep(1000); const kb = a.bytes / 1024; assert(kb < 60, kb + ' KB/s');
  // drop and come back to the same match
  const id = c.start.you; c.ws.close(); await sleep(300); const c2 = player('Cy', 'c'.repeat(30)); await c2.wait(p => p.start, 'rejoined'); assert.equal(c2.start.you, id);
  c2.send('leave'); await a.wait(p => p.over, 'result'); assert.equal(a.over.place, 1); assert.equal(b.over?.place, 1, 'both clan mates win'); await a.wait(p => p.you.clan.wins === 1, 'one clan win'); assert.equal(a.you.p.wins, 1);
  await a.wait(p => p.got.includes('end'), 'match end'); a.send('back'); b.send('back'); await a.wait(p => !p.room.playing && p.room.who.every(w => w.here), 'back in room');
  // quick match fills with computer mages; bad input is ignored
  b.send('leave'); b.start = null; b.snaps = 0; for (const x of ['', 'null', '[]', '{"t":"m"}', '{"t":"__proto__"}', '{"t":"cast","x":"a"}', '{"t":"constructor"}']) b.ws.send(x); b.send('quick'); await b.wait(p => p.room.pub, 'quick room'); assert(b.room.wait > 0);
  console.log('ok online: rooms, clans, reconnect, shared win, ' + kb.toFixed(1) + ' KB/s with 3 mages');
  // one account, two devices
  a.send('signup', { user: 'Annie', pass: 'short' }); await a.wait(p => /8 or more/.test(p.oops?.why), 'weak password refused'); a.send('signup', { user: 'Annie', pass: 'correct horse' }); await a.wait(p => p.token, 'token'); assert.equal(a.you.p.user, 'Annie'); assert(!JSON.stringify(a.you).includes('hash'));
  const phone = player('Phone', 'f'.repeat(30)); await phone.wait(p => p.you, 'profile'); phone.send('signup', { user: 'ANNIE', pass: 'correct horse' }); await phone.wait(p => /taken/.test(p.oops?.why), 'name taken'); phone.oops = null;
  phone.send('login', { user: 'annie', pass: 'wrong horse!' }); await phone.wait(p => p.oops, 'wrong password refused'); assert(!phone.token); phone.send('login', { user: 'annie', pass: 'correct horse' }); await phone.wait(p => p.token, 'signed in');
  const books = JSON.stringify(a.you.p.books), key = phone.token.token; phone.ws.close(); const ph2 = player('x', key); await ph2.wait(p => p.you, 'account on phone'); assert.deepEqual(ph2.you.p.books, JSON.parse(books)); assert.equal(ph2.you.clan.tag, 'OWL');
  const raw = player('x', 'a'.repeat(30)); await raw.wait(p => p.signedout, 'old key refused'); raw.ws.close(); const fake = player('x', key.slice(0, -2) + 'zz'); await fake.wait(p => p.signedout, 'forged token refused'); fake.ws.close();
  ph2.send('repass', { pass: 'another horse' }); await ph2.wait(p => p.token, 'new token'); const stale = player('x', key); await stale.wait(p => p.signedout, 'old token refused'); stale.ws.close(); const live = ph2.token.token;
  await sleep(200); for (const p of [a, b, c2, ph2]) p.ws.close(); srv.kill(); await new Promise(r => srv.on('exit', r)); srv = await boot('a.json', 'test-secret');
  const tv = player('TV', 'g'.repeat(30)); await tv.wait(p => p.you, 'profile'); tv.send('login', { user: 'Annie', pass: 'another horse' }); await tv.wait(p => p.token, 'signed in after a restart'); const tv2 = player('x', tv.token.token); await tv2.wait(p => p.you, 'account'); assert.deepEqual(tv2.you.p.books, JSON.parse(books)); assert.equal(tv2.you.clan.wins, 1); a.you = tv2.you; tv2.ws.close(); tv.ws.close(); a.key2 = live;
  console.log('ok accounts: two devices, wrong passwords, forged and old tokens, restart');
  // the disk is wiped, but signed copies bring players back; edited ones do not
  const save = a.you.save, code = a.you.clan.code; srv.kill(); await new Promise(r => srv.on('exit', r)); await wipe(); srv = await boot('b.json', 'test-secret');
  const a2 = player('New', a.key2, save), x = player('Thief', 'd'.repeat(30), save), y = player('Edit', 'e'.repeat(30), 'A' + save); for (const p of [a2, x, y]) await p.wait(p => p.you, 'profile');
  assert.equal(a2.you.p.name, 'Ann'); assert.equal(a2.you.p.wins, 1); assert.equal(a2.you.clan.code, code); assert.equal(x.you.p.wins, 0); assert.equal(y.you.p.wins, 0);
  console.log('ok saves: restored after a wipe, not transferable or editable'); for (const p of [a2, x, y]) p.ws.close(); srv.kill(); await new Promise(r => srv.on('exit', r)); fs.rmSync(dir, { recursive: true });
})().catch(e => { console.error('FAIL', e); process.exit(1); });
