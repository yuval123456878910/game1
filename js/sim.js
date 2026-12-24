'use strict';
// Server side of one match. Runs in its own context, together with data, world, profile and mages.
scene = { add() {}, remove() {} };
buildWorld(scene); wire.length = 0;
const MODES = ['bus', 'fall', 'glide', 'ground'], ok = Number.isFinite;
const Match = {
  start(people, o) {
    allies = o.allies; level = LEVELS[o.level]; setupMatch(people, o.total); wire.length = 0;
    for (const e of mages) if (!e.bot) e.linked = true;
  },
  hooks, mages, Library, LEVELS, ROBES, TIERS,
  link(e, on) { e.linked = on; e.wishX = e.wishZ = 0; if (on) { e.bud = 5; e.out.length = 0; e.sent = ''; } },
  tick(dt) {
    stepMatch(dt);
    for (const e of mages) if (e.linked && e.alive) {
      e.bud = Math.min(e.bud + dt * (e.mode === 'ground' ? 9.5 : 21), 9); e.lift = Math.min((e.lift ?? 2) + dt * 11, 5);
      if (Math.abs(e.kx) + Math.abs(e.kz) > .05) { e.out.push(['kick', r2(e.kx), r2(e.kz)]); e.bud += Math.hypot(e.kx, e.kz) * .45; e.kx = e.kz = 0; }
    }
  },
  drop(e) { if (e.alive) { e.linked = false; kill(e, null, 'left'); } },
  // everything a joining (or returning) player needs
  full(e) { return { t: 'start', you: e.id, allies, bus: { ...bus, mesh: undefined }, clock, mages: mages.map(m => [m.id, m.name, m.robe, m.clan, m.tag, m.alive ? 1 : 0, m.bot ? 1 : 0]), loot: loot.map(packLoot), walls: built.map(packWall), at: [e.x, e.y, e.z, e.mode] }; },
  // one shared snapshot; the private part is added per player
  snap() {
    const s = { z: [zone.x, zone.z, zone.r, zone.nx, zone.nz, zone.nr, Math.min(zone.t, 1e7), zone.shrink ? 1 : 0].map(r2), b: r2(bus.t), c: r2(clock),
      m: mages.filter(m => m.alive).map(m => [m.id, r2(m.x), r2(m.y), r2(m.z), r2(m.yaw), MODES.indexOf(m.mode), KINDS.indexOf(held(m).kind), held(m).stage]), e: wire.slice() }; wire.length = 0; return s;
  },
  own(e) {
    const books = JSON.stringify(e.books.map(packBook)), p = { me: [e.hp, e.shield, e.mana, e.paper, e.slowT > 0 ? e.slow : 0, e.elims, e.casts, e.evos].map(r2), slot: e.slot, pv: e.out.splice(0) };
    if (books !== e.sent) { e.sent = books; p.bk = books; } return p;
  },
  input(e, m) {
    if (!e.alive || !e.linked) return;
    if (m.t === 'm') {
      const [x, y, z, vx, vz, yaw, mode] = m.v || []; if (![x, y, z, vx, vz, yaw].every(ok) || !ok(mode)) return;
      e.yaw = yaw; const to = MODES[mode]; if (e.mode === 'bus' || !to || to === 'bus') return;
      const d = Math.hypot(x - e.x, z - e.z), rise = y - e.y;
      if (d > e.bud + .5 || rise > e.lift + .8 || y < Math.max(heightAt(x, z), -.8) - 1.5 || Math.hypot(x, z) > 194) { if (!(e.fixAt > clock)) { e.fixAt = clock + .25; e.out.push(['fix', r2(e.x), r2(e.y), r2(e.z)]); } return; }
      e.bud -= d; if (rise > 0) e.lift -= rise; e.x = x; e.y = y; e.z = z; e.vx = clamp(vx, -20, 20); e.vz = clamp(vz, -20, 20);
      if (MODES.indexOf(e.mode) < mode && (to !== 'ground' || y - groundAt(x, z, y) < 2)) e.mode = to;
      e.ground = e.mode === 'ground';
    } else if (m.t === 'cast') { if ([m.x, m.y, m.z].every(ok)) cast(e, m.x, m.y, m.z); }
    else if (m.t === 'slot') { if (e.books[m.i] && m.i !== e.slot) { e.slot = m.i; e.cd = Math.max(e.cd, .1); } }
    else if (m.t === 'evo') { if (m.i === 0 || m.i === 1) evolve(e, m.i); }
    else if (m.t === 'take') interact(e);
    else if (m.t === 'build') { if (ok(m.yaw) && clock > (e.buildAt || 0)) { e.buildAt = clock + .12; build(e, m.k === 'ramp' ? 'ramp' : 'wall', m.yaw); } }
    else if (m.t === 'jump') { if (e.mode === 'bus') e.mode = 'fall'; }
  },
};
Match;
