'use strict';
// Runs the real server and plays against it with plain sockets. npm test
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm'), assert = require('assert'), WebSocket = require('ws');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grimoire-')), PORT = 8200 + Math.floor(Math.random() * 700), sleep = ms => new Promise(r => setTimeout(r, ms));
const boot = (file, secret) => new Promise(r => { const p = spawn('node', ['server.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT, DATA_FILE: path.join(dir, file), SAVE_SECRET: secret } }); p.stderr.on('data', d => /deprecated/.test(d) || console.error(String(d))); p.stdout.on('data', () => r(p)); });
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
  // forging: right odds, always stronger, never past the top tier
  const f = run(`(()=>{let n=0;const N=20000;for(let i=0;i<N;i++){const p=Library.fresh('t');if(Library.forge(p,p.load[1],false))n++}const p=Library.fresh('t');let id=p.load[1],d=[],b;const dps=b=>{const s=stats(makeBook(b.kind,b));return s.dmg};d.push(dps(p.books[1]));while(b=Library.forge(p,id,true,0)){id=b.id;d.push(dps(b))}return {rate:n/N,d,kinds:new Set(p.books.slice(1).map(b=>b.kind)).size}})()`);
  assert(Math.abs(f.rate - .15) < .02, 'forge rate ' + f.rate); assert.equal(f.d.length, 5); assert.equal(f.kinds, 1); for (let i = 1; i < 5; i++) assert(f.d[i] > f.d[i - 1]);
  console.log('ok rules: teams, movement checks, forging (' + (f.rate * 100).toFixed(1) + '%)');
}
(async () => {
  rules(); let srv = await boot('a.json', 'test-secret');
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
  // the disk is wiped, but signed copies bring players back; edited ones do not
  const save = a.you.save, code = a.you.clan.code; for (const p of [a, b, c2]) p.ws.close(); srv.kill(); await new Promise(r => srv.on('exit', r)); srv = await boot('b.json', 'test-secret');
  const a2 = player('New', 'a'.repeat(30), save), x = player('Thief', 'd'.repeat(30), save), y = player('Edit', 'e'.repeat(30), 'A' + save); for (const p of [a2, x, y]) await p.wait(p => p.you, 'profile');
  assert.equal(a2.you.p.name, 'Ann'); assert.equal(a2.you.p.wins, 1); assert.equal(a2.you.clan.code, code); assert.equal(x.you.p.wins, 0); assert.equal(y.you.p.wins, 0);
  console.log('ok saves: restored after a wipe, not transferable or editable'); for (const p of [a2, x, y]) p.ws.close(); srv.kill(); fs.rmSync(dir, { recursive: true });
})().catch(e => { console.error('FAIL', e); process.exit(1); });
