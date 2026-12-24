'use strict';
// Connection to the game server, and showing a match that the server is running.
const Net = {
  ws: null, on: false, tried: false, p: null, clan: null, top: [], room: null, off: null, snapAt: 0, sentAt: 0, lag: 0, handle: {},
  forget() { this.k = null; try { localStorage.removeItem('grimoire-key'); localStorage.removeItem('grimoire-save'); } catch { /* private mode */ } },
  keep(key) { this.k = key; try { localStorage.setItem('grimoire-key', key); } catch { /* private mode */ } },
  key() { if (this.k) return this.k; let k; try { k = localStorage.getItem('grimoire-key'); } catch { /* private mode */ } if (!k) { k = [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join(''); try { localStorage.setItem('grimoire-key', k); } catch { /* private mode */ } } return this.k = k; },
  connect() {
    if (!/^http/.test(location.protocol)) return this.down();
    let ws; try { ws = this.ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/ws'); } catch { return this.down(); }
    ws.onopen = () => { let save, name; try { save = localStorage.getItem('grimoire-save'); name = localStorage.getItem('grimoire-name'); } catch { /* private mode */ } ws.send(JSON.stringify({ t: 'hello', key: this.key(), save, name })); };
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.t === 's') this.snap(m.s, m.o); else if (m.t === 'you') { this.on = this.tried = true; this.wait = 0; this.p = m.p; this.clan = m.clan; this.top = m.top; try { localStorage.setItem('grimoire-save', m.save); } catch { /* private mode */ } this.handle.you?.(); } else { if (m.t === 'bye') this.kicked = true; this.handle[m.t]?.(m); } };
    ws.onclose = () => { if (this.ws === ws) this.down(); };
  },
  down() { const was = this.on; this.on = false; this.tried = true; this.ws = null; this.handle.down?.(was); if (was || this.wait) { this.wait = Math.min(8000, (this.wait || 500) * 1.6); if (!this.kicked) setTimeout(() => this.connect(), this.wait); } },
  send(t, o) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t, ...o })); },

  begin(m) {
    net = true; this.jumped = false; clearMatch(); allies = m.allies; clock = m.clock; this.off = null; this.latest = null;
    Object.assign(bus, m.bus, { on: m.bus.on }); Object.assign(zone, { x: 0, z: 0, r: 215, nx: 0, nz: 0, nr: 115, t: STORM[0][0], shrink: false, i: 0 });
    for (const [id, name, robe, clan, tag, alive, bot] of m.mages) {
      const e = makeMage({ id, name, robe, clan, tag, isMe: id === m.you, human: true }); e.isBot = !!bot; e.q = []; e.alive = !!alive; mages.push(e); if (e.isMe) { me = e; [e.x, e.y, e.z, e.mode] = m.at; } else [e.x, e.y, e.z] = [0, -50, 0]; e.ground = e.mode === 'ground'; if (!alive) scene.remove(e.g); dress(e); pose(e, 0);
    }
    for (const l of m.loot) addLoot(unpackLoot(l)); for (const w of m.walls) addWall(unpackWall(w));
  },
  find: id => mages.find(m => m.id === id),
  snap(s, o) {
    if (!net || !me) return; const now = performance.now() / 1000, off = s.c - now; this.off = this.off === null || Math.abs(off - this.off) > .4 ? off : this.off + (off - this.off) * .08; this.snapAt = now;
    this.latest = s.z; [, , , zone.nx, zone.nz, zone.nr, zone.t] = s.z; zone.shrink = !!s.z[7]; if (Math.abs(bus.t - s.b) > .25) bus.t = s.b;
    for (const [id, x, y, z, yaw, mode, kind, stage] of s.m) {
      const e = this.find(id); if (!e || e.isMe || !e.alive) continue; e.q.push([s.c, x, y, z, yaw]); if (e.q.length > 12) e.q.shift(); e.mode = ['bus', 'fall', 'glide', 'ground'][mode]; e.ground = mode === 3;
      const b = held(e); if (b.kind !== KINDS[kind] || b.stage !== stage) { e.books = [Object.assign(makeBook(KINDS[kind]), { stage })]; e.slot = 0; dress(e); }
    }
    for (const v of s.e) this.event(v);
    const [hp, sh, mana, slow, elims, casts, evos] = o.me; Object.assign(me, { hp, shield: sh, elims, casts, evos, slow, slowT: slow ? .3 : 0 }); me.mana = Math.abs(mana - me.mana) > 25 ? mana : lerp(me.mana, mana, .25);
    if (o.bk) { me.books = JSON.parse(o.bk).map(unpackBook); me.slot = Math.min(me.slot, me.books.length - 1); dress(me); }
    if (o.slot !== me.slot && now > (this.slotAt || 0) && me.books[o.slot]) { me.slot = o.slot; dress(me); }
    for (const [t, ...a] of o.pv) if (t === 'kick') { me.kx += a[0]; me.kz += a[1]; } else if (t === 'fix') [me.x, me.y, me.z] = a; else tells[t]?.(...a);
  },
  event([t, ...a]) {
    if (t === 'p') Dust.puff(...a); else if (t === 'r') ring(...a); else if (t === 'o') orbFlash(...a);
    else if (t === 'z') bolt(new THREE.Vector3(a[0], a[1], a[2]), new THREE.Vector3(a[3], a[4], a[5]), a[6]);
    else if (t === 's') sfx(...a);
    else if (t === 'c') { const e = this.find(a[0]); if (e && !e.isMe) { e.castT = 1; Sound.cast(a[1], vol(e.x, e.z) * .7); } }
    else if (t === 'S') { const [id, eid, k, x, y, z, vx, vy, vz, size, life, homing, burn] = a, e = this.find(eid); if (e) addShot({ id, ghost: true, src: { k, e, s: { homing, burn, splash: 0 } }, x, y, z, vx, vy, vz, sp: Math.hypot(vx, vy, vz) || 1, life: life + .3, size, done: [], tail: 0 }); }
    else if (t === 'X') { const p = shots.find(p => p.id === a[0]); if (p) { Dust.puff(p.x, p.y, p.z, BOOKS[p.src.k].color, 7, 4, .3, .35); dropShot(p); } }
    else if (t === 'L') addLoot(unpackLoot(a)); else if (t === 'l') { const l = loot.find(l => l.id === a[0]); if (l) lift(l); }
    else if (t === 'W') addWall(unpackWall(a)); else if (t === 'w') { const w = built.find(w => w.id === a[0]); if (w) breakWall(w); }
    else if (t === 'k') { const o = this.find(a[0]), by = this.find(a[1]); if (!o) return; o.alive = false; o.place = a[3]; scene.remove(o.g); if (o.isMe) me.hp = 0; hooks.feed(o, by, a[2]); }
  },
  // the page's half of a tick: move yourself at once, show everyone else a moment late so they move smoothly
  step(dt) {
    clock += dt; stepBus(dt); zone.t -= dt; const now = performance.now() / 1000, z = this.latest; if (z) { const k = Math.min(1, dt * 8); zone.x = lerp(zone.x, z[0], k); zone.z = lerp(zone.z, z[1], k); zone.r = lerp(zone.r, z[2], k); }
    const at = now + (this.off ?? 0) - .13;
    for (const e of mages) {
      if (!e.alive) continue;
      if (e.isMe) { e.cd -= dt; e.mana = Math.min(100, e.mana + 15 * dt); e.slowT -= dt; moveMage(e, dt); if (!this.jumped && e.mode !== 'bus') { this.jumped = true; this.send('jump'); } }
      else if (e.mode === 'bus') moveMage(e, dt);
      else {
        while (e.q.length > 2 && e.q[1][0] <= at) e.q.shift(); const [a, b] = e.q; if (!a) continue;
        if (!b) [, e.x, e.y, e.z, e.yaw] = a; else { const k = clamp((at - a[0]) / (b[0] - a[0] || 1), 0, 1.25), jump = Math.hypot(b[1] - a[1], b[3] - a[3]) > 8, w = b[0] - a[0] || 1; e.x = jump ? b[1] : lerp(a[1], b[1], k); e.y = jump ? b[2] : lerp(a[2], b[2], k); e.z = jump ? b[3] : lerp(a[3], b[3], k); let q = (b[4] - a[4]) % 6.2832; if (q > 3.1416) q -= 6.2832; if (q < -3.1416) q += 6.2832; e.yaw = a[4] + q * Math.min(1, k); e.vx = jump ? 0 : (b[1] - a[1]) / w; e.vz = jump ? 0 : (b[3] - a[3]) / w; }
      }
      pose(e, dt);
    }
    stepShots(dt); if (me.alive && now - this.sentAt > .045) this.place();
  },
  place() { this.sentAt = performance.now() / 1000; if (me.mode !== 'bus') this.send('m', { v: [me.x, me.y, me.z, me.vx, me.vz, me.yaw, ['bus', 'fall', 'glide', 'ground'].indexOf(me.mode)].map(v => Math.round(v * 1000) / 1000) }); },
};
// what the player does: straight to the rules offline, to the server online
const Act = {
  cast(x, y, z) {
    if (!net) return cast(me, x, y, z); const b = held(me), s = stats(b); if (me.mode !== 'ground' || me.cd > 0 || me.mana < s.cost) return;
    me.cd = s.cd; me.mana -= s.cost; me.castT = 1; Sound.cast(b.kind, 1); const h = handPos(me); Dust.puff(...h, BOOKS[b.kind].color, 5, 3, .3, .3); Net.place(); Net.send('cast', { x: r2(x), y: r2(y), z: r2(z) });
  },
  slot(i) { me.slot = i; me.cd = Math.max(me.cd, .15); dress(me); if (net) { Net.slotAt = performance.now() / 1000 + .5; Net.send('slot', { i }); } },
  evolve(i) { net ? Net.send('evo', { i }) : evolve(me, i); },
  take() { net ? Net.send('take') : interact(me); },
};
