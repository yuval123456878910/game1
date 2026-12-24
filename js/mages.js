'use strict';
// Mages: model, movement, spells, damage, evolution, bots.
const mages = [], shots = [], loot = [], built = [], fx = [];
let scene, camera, me = null, clock = 0, level = LEVELS.normal;
const zone = { x: 0, z: 0, r: 215, fx: 0, fz: 0, fr: 215, nx: 0, nz: 0, nr: 115, i: 0, t: 55, shrink: false, dps: 1 };
const bus = { t: 0, len: 340, x: 0, z: 0, dx: 1, dz: 0, mesh: null, y: 92, speed: 23 };
const hooks = { feed() {}, hurt() {}, hit() {}, evolved() {}, died() {}, toast() {}, won() {} };
const glow = {};
for (const k of KINDS) glow[k] = new THREE.MeshBasicMaterial({ color: BOOKS[k].color });

// ---- particles: one ring buffer of points
const Dust = {
  n: 1800, i: 0,
  init() {
    const g = this.g = new THREE.BufferGeometry();
    this.p = new Float32Array(this.n * 3); this.v = new Float32Array(this.n * 3); this.c = new Float32Array(this.n * 3); this.s = new Float32Array(this.n); this.l = new Float32Array(this.n); this.k = new Float32Array(this.n);
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setAttribute('c', new THREE.BufferAttribute(this.c, 3)); g.setAttribute('s', new THREE.BufferAttribute(this.s, 1));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec3 c;attribute float s;varying vec3 k;void main(){k=c;vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=min(s*520./-p.z,120.);gl_Position=projectionMatrix*p;}',
      fragmentShader: 'varying vec3 k;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;gl_FragColor=vec4(k,smoothstep(.5,.1,d));}' }));
    m.frustumCulled = false; m.renderOrder = 6; scene.add(m);
  },
  puff(x, y, z, color, n, speed, size, life, up = 0) {
    if (camera && (x - camera.position.x) ** 2 + (z - camera.position.z) ** 2 > 12000) return;
    _c.set(color);
    for (let q = 0; q < n; q++) {
      const i = this.i = (this.i + 1) % this.n, a = Math.random() * 6.283, b = Math.random() * 2 - 1, s = Math.sqrt(1 - b * b), v = speed * (.4 + Math.random() * .6);
      this.p.set([x, y, z], i * 3); this.v.set([Math.cos(a) * s * v, b * v + up, Math.sin(a) * s * v], i * 3);
      this.c.set([_c.r, _c.g, _c.b], i * 3); this.k[i] = size * (.6 + Math.random() * .8); this.l[i] = life * (.6 + Math.random() * .4);
    }
  },
  step(dt) {
    for (let i = 0; i < this.n; i++) {
      if (this.l[i] <= 0) { this.s[i] = 0; continue; }
      this.l[i] -= dt; const f = 1 - dt * 2.2;
      for (let k = 0; k < 3; k++) { this.p[i * 3 + k] += this.v[i * 3 + k] * dt; this.v[i * 3 + k] *= f; }
      this.s[i] = this.k[i] * Math.min(1, this.l[i] * 3);
    }
    for (const a of ['position', 'c', 's']) this.g.attributes[a].needsUpdate = true;
  },
};
const addMat = (c, o = .8) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
function ring(x, y, z, color, size, life = .5) {
  const m = new THREE.Mesh(G.torus, addMat(color)); m.position.set(x, y, z); m.rotation.x = Math.PI / 2; scene.add(m);
  fx.push({ m, life, t: 0, f: (m, k) => { const s = .2 + size * (1 - (1 - k) ** 3); m.scale.set(s, s, s * .6); m.material.opacity = .8 * (1 - k); } });
}
function orbFlash(x, y, z, color, size) {
  const m = new THREE.Mesh(G.fine, addMat(color, .5)); m.position.set(x, y, z); scene.add(m);
  fx.push({ m, life: .28, t: 0, f: (m, k) => { m.scale.setScalar(size * (.3 + .7 * Math.sqrt(k))); m.material.opacity = .55 * (1 - k); } });
}
const up = new THREE.Vector3(0, 1, 0);
function bolt(a, b, color) {
  const g = new THREE.Group(), n = 7, mat = addMat(color, 1); let p = a.clone();
  for (let i = 1; i <= n; i++) {
    const q = a.clone().lerp(b, i / n); if (i < n) q.add(new THREE.Vector3(rnd(-.5, .5), rnd(-.5, .5), rnd(-.5, .5)));
    const d = q.clone().sub(p), l = d.length() || .01, m = new THREE.Mesh(G.cyl, mat); m.position.copy(p).addScaledVector(d, .5); m.scale.set(.06, l, .06); m.quaternion.setFromUnitVectors(up, d.divideScalar(l)); g.add(m); p = q;
  }
  scene.add(g); fx.push({ m: g, life: .17, t: 0, mat, f: (_, k) => { mat.opacity = 1 - k; } });
}
function stepFx(dt) {
  for (let i = fx.length; i--;) { const f = fx[i]; f.t += dt; if (f.t >= f.life) { scene.remove(f.m); (f.mat || f.m.material).dispose(); fx.splice(i, 1); } else f.f(f.m, f.t / f.life); }
}

// ---- models
const bookGeo = {}, wispGeo = new THREE.BoxGeometry(.2, .28, .02);
function openBook(kind) {
  return bookGeo[kind] ??= new Build().add(G.box, BOOKS[kind].color, -.24, 0, 0, .5, .05, .66, 0, 0, -.3).add(G.box, BOOKS[kind].color, .24, 0, 0, .5, .05, .66, 0, 0, .3)
    .add(G.box, 0xfff6df, -.23, .05, 0, .44, .07, .58, 0, 0, -.3).add(G.box, 0xfff6df, .23, .05, 0, .44, .07, .58, 0, 0, .3).add(G.box, 0xffd45a, 0, -.06, 0, .08, .08, .7).geo();
}
function mageGeo(robe, skin, hair) {
  const dark = new THREE.Color(robe).multiplyScalar(.55), lite = new THREE.Color(robe).lerp(new THREE.Color(0xffffff), .35), gold = 0xffd045;
  const b = new Build();
  b.add(G.taper, robe, 0, .72, 0, .5, 1.05, .44).add(G.cyl, gold, 0, .24, 0, .51, .09, .45).add(G.cyl, dark, 0, .78, 0, .41, .11, .36).add(G.box, gold, 0, .78, .36, .16, .15, .06)
    .add(G.box, lite, 0, 1.02, .3, .16, .4, .1, 0, -.16).add(G.taper, dark, 0, 1.24, 0, .42, .16, .36)
    .add(G.fine, skin, 0, 1.52, 0, .31, .3, .29).add(G.ball, hair, 0, 1.52, -.08, .34, .32, .3).add(G.ball, skin, 0, 1.47, .3, .06)
    .add(G.fine, 0xffffff, -.12, 1.55, .25, .075, .1, .05).add(G.fine, 0xffffff, .12, 1.55, .25, .075, .1, .05).add(G.fine, 0x15131f, -.11, 1.55, .29, .04, .065, .03).add(G.fine, 0x15131f, .11, 1.55, .29, .04, .065, .03)
    .add(G.cyl, robe, 0, 1.72, 0, .56, .05, .54).add(G.cyl, gold, 0, 1.8, 0, .33, .12, .32).add(G.cone, robe, 0, 2.06, -.02, .33, .6, .32, 0, -.1).add(G.cone, dark, 0, 2.34, -.14, .17, .42, .17, 0, -.75).add(G.ball, gold, 0, 2.44, -.32, .075)
    .add(G.box, dark, 0, .82, -.38, .74, 1.1, .05, 0, .2);
  return b.geo();
}
const limbCache = {};
function makeMage(name, robe, isMe) {
  const skin = pick([0xffd9b8, 0xe8b088, 0xb97a4e, 0x7d4c2e]), hair = pick([0x3a2418, 0xf0c050, 0xc8452c, 0x20202c, 0xe8e8f4]);
  const g = new THREE.Group(), body = new THREE.Mesh(mageGeo(robe, skin, hair), flat); body.castShadow = true; g.add(body);
  const lk = robe + '/' + skin, L = limbCache[lk] ??= {
    arm: new Build().add(G.taper, robe, 0, -.26, 0, .16, .52, .16).add(G.cyl, 0xffd045, 0, -.5, 0, .165, .05, .165).add(G.ball, skin, 0, -.58, 0, .1).geo(),
    foot: new Build().add(G.box, 0x4a2f22, 0, 0, .06, .2, .16, .36).geo() };
  const arms = [-1, 1].map(s => { const a = new THREE.Mesh(L.arm, flat); a.position.set(s * .42, 1.2, 0); a.rotation.z = s * .35; g.add(a); return a; });
  const feet = [-1, 1].map(s => { const f = new THREE.Mesh(L.foot, flat); f.position.set(s * .17, .08, 0); g.add(f); return f; });
  const book = new THREE.Mesh(openBook('arcane'), flat); g.add(book);
  const wisps = [0, 1, 2].map(() => { const w = new THREE.Mesh(wispGeo, glow.arcane); w.visible = false; g.add(w); return w; });
  const halo = new THREE.Mesh(G.torus, glow.arcane); halo.rotation.x = Math.PI / 2; halo.scale.set(.75, .75, .3); halo.position.y = .06; halo.visible = false; g.add(halo);
  const glider = new THREE.Mesh(openBook('arcane'), flat); glider.scale.set(4.4, 4, 3.2); glider.position.y = 3.3; glider.rotation.x = Math.PI; glider.visible = false; g.add(glider);
  scene.add(g);
  return { name, robe, isMe, g, body, arms, feet, book, wisps, halo, glider, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, kx: 0, kz: 0, yaw: 0, pitch: 0, ground: true, mode: 'ground', hp: 100, shield: 0, mana: 100, paper: 40, alive: true, elims: 0, casts: 0, evos: 0,
    books: [makeBook('arcane')], slot: 0, cd: 0, slowT: 0, slow: 0, burnT: 0, burn: 0, burnBy: null, burnK: 'ember', walk: 0, castT: 0, by: null, wishX: 0, wishZ: 0, jump: false, place: 0,
    bot: isMe ? null : { think: rnd(.4), target: null, goal: null, goalT: 0, strafe: 1, strafeT: 0, skill: rnd(.75, 1.35), jumpAt: 0, stuck: 0, dodge: 0, dodgeA: 0, seen: 0, bad: null } };
}
const held = e => e.books[e.slot];
function dress(e) {
  const b = held(e); e.book.geometry = openBook(b.kind); e.halo.material = glow[b.kind]; e.halo.visible = b.stage > 1;
  e.wisps.forEach((w, i) => { w.material = glow[b.kind]; w.visible = b.stage > i; });
}
function pose(e, dt) {
  const g = e.g, sp = Math.hypot(e.vx, e.vz), air = !e.ground;
  g.position.set(e.x, e.y, e.z); g.rotation.y = e.yaw + Math.PI;
  e.walk += dt * sp * 1.55; e.castT = Math.max(0, e.castT - dt * 4);
  const s = Math.sin(e.walk), k = Math.min(1, sp / 6);
  e.body.position.y = Math.abs(Math.cos(e.walk)) * .07 * k; e.body.rotation.z = s * .05 * k; e.body.rotation.x = e.mode === 'fall' ? .9 : .09 * k;
  e.feet.forEach((f, i) => { const q = i ? s : -s; f.position.z = q * .3 * k; f.position.y = .08 + Math.max(0, (i ? 1 : -1) * Math.cos(e.walk)) * .16 * k + (air ? .08 : 0); });
  e.arms[1].rotation.x = e.mode === 'glide' ? 3 : -s * .7 * k - .2; e.arms[0].rotation.x = e.mode === 'glide' ? 3 : -.9 - e.castT * 1.1;
  const t = clock * 2 + e.walk * .1, st = held(e).stage, bs = 1 + st * .16 + e.castT * .25;
  e.book.position.set(-.55, 1.28 + Math.sin(t) * .06, .5 + e.castT * .2); e.book.rotation.set(.55 - e.castT * .4, 0, 0); e.book.scale.setScalar(bs);
  e.wisps.forEach((w, i) => { if (w.visible) { const a = t * 1.3 + i * 2.094; w.position.set(Math.cos(a) * .95, 1.1 + Math.sin(t + i * 2) * .3, Math.sin(a) * .95); w.rotation.set(.2, -a, .3); } });
  e.halo.scale.setScalar(.75 + Math.sin(t * 2) * .06); e.glider.visible = e.mode === 'glide';
}

// ---- movement
const SPEED = 7.4;
function moveMage(e, dt) {
  if (e.mode === 'bus') { e.x = bus.x; e.z = bus.z; e.y = bus.y; return; }
  const free = e.mode !== 'ground';
  let sp = e.mode === 'fall' ? 17 : e.mode === 'glide' ? 13 : SPEED * (e.bot ? .88 : 1);
  if (!free) { if (e.slowT > 0) sp *= 1 - Math.min(.65, e.slow); if (e.y < -.5) sp *= .6; }
  const a = Math.min(1, dt * (e.ground ? 13 : 4));
  e.vx += (e.wishX * sp - e.vx) * a; e.vz += (e.wishZ * sp - e.vz) * a;
  e.kx *= 1 - Math.min(1, dt * 4); e.kz *= 1 - Math.min(1, dt * 4);
  e.x += (e.vx + e.kx) * dt; e.z += (e.vz + e.kz) * dt;
  const far = Math.hypot(e.x, e.z); if (far > 192) { e.x *= 192 / far; e.z *= 192 / far; }
  pushOut(e, .45);
  if (e.jump && e.ground && !free) { e.vy = 9.2; e.ground = false; if (e.isMe) Sound.tone(260, 420, .1, .05); }
  e.jump = false;
  if (e.mode === 'fall') { e.vy = -27; if (e.y - groundAt(e.x, e.z, e.y) < 24) e.mode = 'glide'; }
  else if (e.mode === 'glide') e.vy = -7;
  else e.vy -= 25 * dt;
  const oldY = e.y; e.y += e.vy * dt;
  if (e.vy > 0) { const c = solidAt(e.x, e.y + 1.8, e.z); if (c && c.t !== 'ramp' && c.y0 > oldY + 1.2) { e.vy = 0; e.y = oldY; } }
  const g = groundAt(e.x, e.z, oldY);
  if (e.y <= g || (e.ground && e.vy <= 0 && e.y - g < .55)) {
    if (free) { e.mode = 'ground'; ring(e.x, g + .1, e.z, 0xffffff, 2.5); if (e.isMe) { Sound.hiss(300, .2, .15); hooks.toast('Find chests and books'); } }
    e.y = g; e.vy = 0; e.ground = true;
  } else e.ground = false;
}

// ---- spells
function feedPages(e, b, n) {
  if (b.stage >= 3) return;
  const was = canEvolve(b); b.pages = Math.min(PAGES[b.stage], b.pages + n);
  if (!was && canEvolve(b) && e.isMe) Sound.ready();
}
function evolve(e, choice) {
  const b = held(e); if (!e.alive || !canEvolve(b)) return false;
  const [name, , mods] = BOOKS[b.kind].evo[b.stage][choice];
  b.mods.push(mods); b.path.push(name); b.stage++; b.pages = 0; b.stats = null; e.evos++;
  e.shield = Math.min(100, e.shield + 25); e.mana = 100; dress(e);
  const c = BOOKS[b.kind].color; ring(e.x, e.y + .3, e.z, c, 7, .8); ring(e.x, e.y + 1.4, e.z, 0xffffff, 4, .6); orbFlash(e.x, e.y + 1.2, e.z, c, 3); Dust.puff(e.x, e.y + 1, e.z, c, 50, 9, .5, 1, 3);
  for (const o of mages) { const d = Math.hypot(o.x - e.x, o.z - e.z); if (o !== e && o.alive && o.mode === 'ground' && d < 7 && Math.abs(o.y - e.y) < 4) { o.kx += (o.x - e.x) / (d || 1) * 16; o.kz += (o.z - e.z) / (d || 1) * 16; } }
  if (e.isMe) { Sound.evolve(); hooks.evolved(b, name); }
  return true;
}
const vol = (x, z) => me ? clamp(1 - Math.hypot(x - me.x, z - me.z) / 75, 0, 1) ** 1.6 : 0;
function handPos(e) { const fx = -Math.sin(e.yaw), fz = -Math.cos(e.yaw); return [e.x + fx * .7 - fz * .45, e.y + 1.35, e.z + fz * .7 + fx * .45]; }
function cast(e, tx, ty, tz) {
  const b = held(e), s = stats(b);
  if (!e.alive || e.mode !== 'ground' || e.cd > 0 || e.mana < s.cost) return false;
  e.cd = s.cd; e.mana -= s.cost; e.castT = 1; e.casts++; b.uses++;
  const [x, y, z] = handPos(e); let dx = tx - x, dy = ty - y, dz = tz - z; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
  const src = { e, b, hit: false, s, k: b.kind, dmg: s.dmg * power(b) };
  if (s.beam) castBeam(src, x, y, z, dx, dy, dz);
  else for (let i = 0; i < s.n; i++) {
    let a = (i - (s.n - 1) / 2) * .055, v = 0;
    if (s.scatter) { a = rnd(-1, 1) * s.scatter * 1.6; v = rnd(-1, 1) * s.scatter; }
    const c = Math.cos(a), q = Math.sin(a), sp = s.speed * (s.scatter ? rnd(.9, 1.1) : 1);
    const m = new THREE.Mesh(b.kind === 'stone' ? G.rock : b.kind === 'frost' ? G.gem : G.ball, b.kind === 'stone' ? new THREE.MeshLambertMaterial({ color: s.burn ? 0xff6a2a : 0xb08a68, flatShading: true }) : glow[b.kind]);
    const d = new THREE.Vector3(dx * c - dz * q, dy + v, dx * q + dz * c).normalize();
    if (b.kind === 'frost') { m.scale.set(s.size * .7, s.size * 4.5, s.size * .7); m.quaternion.setFromUnitVectors(up, d); } else m.scale.setScalar(s.size);
    m.position.set(x, y, z); scene.add(m);
    shots.push({ src, x, y, z, vx: d.x * sp, vy: d.y * sp, vz: d.z * sp, sp, m, life: s.life, size: s.size, pierce: s.pierce, done: [], tail: 0 });
  }
  Dust.puff(x, y, z, BOOKS[b.kind].color, 5, 3, .3, .3); Sound.cast(b.kind, e.isMe ? 1 : vol(e.x, e.z) * .7);
  feedPages(e, b, 1);
  return true;
}
function castBeam(src, x, y, z, dx, dy, dz) {
  const { e, s, k } = src, max = trace(x, y, z, dx, dy, dz, s.beam, .3); let best = null, bd = max;
  for (const o of mages) {
    if (o === e || !o.alive || o.mode === 'bus') continue;
    const ox = o.x - x, oy = o.y + .95 - y, oz = o.z - z, t = ox * dx + oy * dy + oz * dz; if (t < 0 || t > bd) continue;
    if (Math.hypot(ox - dx * t, oz - dz * t) < .85 && Math.abs(oy - dy * t) < 1.25) { best = o; bd = t; }
  }
  const a = new THREE.Vector3(x, y, z), c = new THREE.Vector3(x + dx * bd, y + dy * bd, z + dz * bd), col = BOOKS[k].color;
  bolt(a, c, col); bolt(a, c, 0xffffff); Dust.puff(c.x, c.y, c.z, col, 14, 6, .35, .4);
  if (!best) { const w = solidAt(c.x + dx * .3, c.y + dy * .3, c.z + dz * .3); if (w?.hp) hitWall(w, src.dmg); }
  else {
    struck(src, best, src.dmg, c.y > best.y + 1.4); let from = best; const got = [best, e];
    for (let i = 0; i < s.chain; i++) {
      let n = null, nd = 14; for (const o of mages) { const d = Math.hypot(o.x - from.x, o.y - from.y, o.z - from.z); if (o.alive && o.mode !== 'bus' && !got.includes(o) && d < nd) { n = o; nd = d; } }
      if (!n) break; got.push(n); bolt(new THREE.Vector3(from.x, from.y + 1.1, from.z), new THREE.Vector3(n.x, n.y + 1.1, n.z), col); struck(src, n, src.dmg * .65); from = n;
    }
  }
  if (s.splash) explode(src, c.x, c.y, c.z, best);
}
function explode(src, x, y, z, skip) {
  const R = src.s.splash, c = BOOKS[src.k].color; orbFlash(x, y, z, c, R); ring(x, y, z, c, R * 1.1, .4); Dust.puff(x, y, z, c, 12 + R * 4, R * 3, .5, .6, 2); Sound.boom(vol(x, z) * Math.min(1, R / 5));
  for (const o of mages) if (o !== src.e && o !== skip && o.alive && o.mode !== 'bus') { const d = Math.hypot(o.x - x, o.y + .9 - y, o.z - z); if (d < R + .4) struck(src, o, src.dmg * .7 * (1 - .55 * d / (R + .4))); }
  for (const w of built.slice()) if (x > w.x0 - R / 2 && x < w.x1 + R / 2 && z > w.z0 - R / 2 && z < w.z1 + R / 2 && y > w.y0 - 1 && y < w.y1 + 1) hitWall(w, src.dmg * .8);
}
function struck(src, o, dmg, crit) {
  const { e, s, k } = src; if (crit) dmg *= 1.4; if (!e.isMe) dmg *= o.isMe ? level.dmg : .2;
  if (!src.hit) { src.hit = true; feedPages(e, src.b, 1); }
  if (s.slow) { o.slowT = 1.6; o.slow = s.slow; }
  if (s.burn) { o.burnT = 3; o.burn = s.burn * (e.isMe || !o.isMe ? 1 : level.dmg); o.burnBy = e; o.burnK = k; }
  if (s.leech && e.alive) e.hp = Math.min(100, e.hp + dmg * s.leech);
  if (s.knock) { const d = Math.hypot(o.x - e.x, o.z - e.z) || 1; o.kx += (o.x - e.x) / d * s.knock * .5; o.kz += (o.z - e.z) / d * s.knock * .5; }
  if (e.isMe) { hooks.hit(o, dmg, crit); Sound.hit(crit); }
  harm(o, dmg, e, k);
}
function harm(o, dmg, by, kind) {
  if (!o.alive || o.mode === 'bus') return;
  const sh = kind === 'zone' ? 0 : Math.min(o.shield, dmg); o.shield -= sh; o.hp -= dmg - sh;
  if (by) { o.by = by; if (o.bot && (!o.bot.target || Math.random() < .4)) { o.bot.target = by; o.bot.seen = clock; } if (o.bot && o.paper >= WALL_COST && Math.random() < .12 * o.bot.skill) build(o, 'wall', Math.atan2(o.x - by.x, o.z - by.z)); }
  if (o.isMe) { hooks.hurt(dmg, by); if (kind !== 'zone' || Math.random() < .3) Sound.hurt(); }
  if (o.hp <= 0) kill(o, by, kind);
}
function kill(o, by, kind) {
  o.alive = false; o.hp = 0; o.place = mages.filter(m => m.alive).length + 1; scene.remove(o.g);
  const c = BOOKS[held(o).kind].color; Dust.puff(o.x, o.y + 1, o.z, c, 60, 8, .5, 1.1, 4); Dust.puff(o.x, o.y + 1, o.z, 0xffffff, 20, 5, .3, 1, 5); ring(o.x, o.y + .3, o.z, c, 4);
  o.books.forEach((b, i) => { if (b.stage || b.kind !== 'arcane') drop('book', o.x + Math.cos(i * 1.7) * 1.4, o.z + Math.sin(i * 1.7) * 1.4, o.y + .3, b); });
  drop('shield', o.x + .8, o.z - 1.2, o.y + .3); if (Math.random() < .5) drop('heal', o.x - 1.2, o.z + .4, o.y + .3); drop('paper', o.x, o.z + 1.7, o.y + .3);
  if (by) { by.elims++; by.mana = 100; by.hp = Math.min(100, by.hp + 20); feedPages(by, held(by), 4); }
  hooks.feed(o, by, kind);
  if (by?.isMe) { Sound.elim(); hooks.toast('You ' + (BOOKS[kind]?.verb || 'beat') + ' ' + o.name); }
  const left = mages.filter(m => m.alive);
  if (o.isMe) hooks.died(o, by);
  if (left.length === 1) { left[0].place = 1; hooks.won(left[0]); }
}
function stepShots(dt) {
  for (let i = shots.length; i--;) {
    const p = shots[i], { src } = p, s = src.s; p.life -= dt; let dead = p.life <= 0, blast = dead && s.splash > 0;
    if (s.homing && !dead) {
      let t = null, bd = 26; const hv = [p.vx / p.sp, p.vy / p.sp, p.vz / p.sp];
      for (const o of mages) if (o !== src.e && o.alive && o.mode !== 'bus' && !p.done.includes(o)) { const x = o.x - p.x, y = o.y + 1 - p.y, z = o.z - p.z, d = Math.hypot(x, y, z); if (d < bd && (x * hv[0] + y * hv[1] + z * hv[2]) / d > .55) { bd = d; t = [x / d, y / d, z / d]; } }
      if (t) { const k = Math.min(1, s.homing * dt * 1.6); let x = hv[0] + (t[0] - hv[0]) * k, y = hv[1] + (t[1] - hv[1]) * k, z = hv[2] + (t[2] - hv[2]) * k; const l = Math.hypot(x, y, z) || 1; p.vx = x / l * p.sp; p.vy = y / l * p.sp; p.vz = z / l * p.sp; }
    }
    if (src.k === 'stone') p.vy -= 9 * dt;
    const n = Math.max(1, Math.ceil(p.sp * dt / .35));
    for (let q = 0; q < n && !dead; q++) {
      p.x += p.vx * dt / n; p.y += p.vy * dt / n; p.z += p.vz * dt / n;
      for (const o of mages) {
        if (o === src.e || !o.alive || o.mode === 'bus' || p.done.includes(o)) continue;
        const dy = p.y - (o.y + .95), r = .55 + p.size * .8; if (Math.abs(dy) > 1.1 + p.size * .6 || (o.x - p.x) ** 2 + (o.z - p.z) ** 2 > r * r) continue;
        struck(src, o, src.dmg, dy > .5 && !s.homing); p.done.push(o);
        if (s.splash) explode(src, p.x, p.y, p.z, o);
        if (p.pierce-- <= 0) dead = true; break;
      }
      if (dead) break;
      const c = p.y < heightAt(p.x, p.z) || p.y < -.1 ? 1 : solidAt(p.x, p.y, p.z);
      if (c) { dead = true; if (c.hp) hitWall(c, src.dmg); blast = s.splash > 0; }
    }
    if (blast) explode(src, p.x, p.y, p.z);
    if (dead) { if (!blast) Dust.puff(p.x, p.y, p.z, BOOKS[src.k].color, 7, 4, .3, .35); scene.remove(p.m); if (src.k === 'stone') p.m.material.dispose(); shots.splice(i, 1); continue; }
    p.m.position.set(p.x, p.y, p.z); if (src.k === 'stone') p.m.rotation.x += dt * 9;
    if ((p.tail -= dt) < 0) { p.tail = .025; Dust.puff(p.x, p.y, p.z, BOOKS[src.k].color, src.k === 'void' ? 3 : 1, .8, Math.max(.25, p.size * .9), src.k === 'frost' ? .15 : .35); }
  }
}

// ---- conjured paper walls and ramps
let pageMat;
function pageMaterial() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#fff3d2'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#6b52c8'; g.lineWidth = 5; g.strokeRect(5, 5, 118, 118);
  g.lineWidth = 3; for (let i = 0; i < 7; i++) { g.beginPath(); for (let x = 18; x < 110 - (i % 3) * 14; x += 5) g.lineTo(x, 24 + i * 13 + Math.sin(x * .9 + i * 5) * 2.6); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshLambertMaterial({ map: t, emissive: 0x5a3fb0, emissiveIntensity: .25, side: THREE.DoubleSide });
}
function build(e, kind, yaw = e.yaw) {
  if (!e.alive || e.mode !== 'ground' || e.paper < WALL_COST) return false;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), alongX = Math.abs(fx) > Math.abs(fz), dir = alongX ? (fx > 0 ? 0 : 1) : (fz > 0 ? 2 : 3), sx = alongX ? Math.sign(fx) : 0, sz = alongX ? 0 : Math.sign(fz);
  const y = Math.max(e.y, groundAt(e.x, e.z, e.y)), L = 4.6; let c, m;
  pageMat ??= pageMaterial();
  if (kind === 'wall') {
    c = box(e.x + sx * 2.1, e.z + sz * 2.1, alongX ? .4 : 4.6, alongX ? 4.6 : .4, y - 1, y + 3.4, { hp: 110 });
    m = new THREE.Mesh(G.box, pageMat); m.scale.set(c.x1 - c.x0, 4.4, c.z1 - c.z0); m.position.set((c.x0 + c.x1) / 2, y + 1.2, (c.z0 + c.z1) / 2);
  } else {
    const cx = e.x + sx * (L / 2 + .5), cz = e.z + sz * (L / 2 + .5);
    c = addCol({ t: 'ramp', dir, x0: cx - L / 2, x1: cx + L / 2, z0: cz - L / 2, z1: cz + L / 2, y0: y - .05, y1: y + 3.4, hp: 110 });
    const h = 3.45, len = Math.hypot(L, h); m = new THREE.Mesh(G.box, pageMat); m.scale.set(L, .2, len); m.position.set(cx, y + h / 2 - .15, cz);
    m.rotation.order = 'YXZ'; m.rotation.y = [Math.PI / 2, -Math.PI / 2, 0, Math.PI][dir]; m.rotation.x = -Math.atan2(h, L);
  }
  m.castShadow = m.receiveShadow = true; scene.add(m); c.mesh = m; built.push(c); e.paper -= WALL_COST;
  Dust.puff(m.position.x, m.position.y, m.position.z, 0xc9b6ff, 16, 5, .35, .4); if (e.isMe) Sound.build();
  if (built.length > 160) breakWall(built[0]);
  return true;
}
function breakWall(w) { const i = built.indexOf(w); if (i < 0) return; built.splice(i, 1); removeCol(w); scene.remove(w.mesh); Dust.puff(w.mesh.position.x, w.mesh.position.y, w.mesh.position.z, 0xfff0c8, 26, 6, .4, .7); }
function hitWall(w, d) { if (w.hp > 0 && (w.hp -= d) <= 0) breakWall(w); }

// ---- loot
const lootGeo = {}, beamGeo = new THREE.CylinderGeometry(.22, .22, 5, 8, 1, true).translate(0, 2.6, 0), beamMat = {};
function lootMesh(kind, b) {
  const key = kind === 'book' ? b.kind : kind, color = { chest: 0xffd045, shield: 0x4db8ff, heal: 0xff5577, paper: 0xfff0c0 }[kind] ?? BOOKS[b.kind].color;
  const g = lootGeo[key] ??= kind === 'book' ? new Build().add(G.box, color, 0, .5, 0, .8, 1, .1).add(G.box, 0xfff3d6, .03, .5, .12, .72, .92, .16).add(G.box, color, 0, .5, .24, .8, 1, .1).add(G.box, color, -.4, .5, .12, .1, 1, .32).add(G.rock, 0xffffff, 0, .5, .3, .16).geo()
    : kind === 'chest' ? new Build().add(G.box, 0x8a4b2a, 0, .4, 0, 1.4, .8, .9).add(G.cyl, 0xa85c32, 0, .8, 0, .46, 1.4, .46, 0, 0, Math.PI / 2).add(G.box, 0xffd045, -.5, .55, 0, .14, 1.32, 1).add(G.box, 0xffd045, .5, .55, 0, .14, 1.32, 1).add(G.box, 0xffd045, 0, .7, .47, .3, .36, .1).geo()
    : kind === 'paper' ? new Build().add(G.box, 0xfff3d6, 0, .25, 0, .6, .12, .8, .2).add(G.box, 0xffffff, 0, .4, 0, .6, .12, .8, -.2).add(G.box, 0xfff3d6, 0, .55, 0, .6, .12, .8, .1).geo()
    : new Build().add(G.fine, color, 0, .36, 0, .34).add(G.cyl, 0xe8f6ff, 0, .72, 0, .13, .26, .13).add(G.cyl, 0xa8703c, 0, .9, 0, .15, .14, .15).geo();
  const m = new THREE.Mesh(g, flat); m.castShadow = true; const r = new THREE.Mesh(beamGeo, beamMat[key] ??= addMat(color, .3));
  if (b?.stage) r.scale.set(1 + b.stage * .5, 1 + b.stage * .5, 1 + b.stage * .5); m.add(r); return m;
}
function drop(kind, x, z, y, b = null) { const m = lootMesh(kind, b); const l = { kind, x, z, y: groundAt(x, z, y + .3), b, m }; m.position.set(x, l.y, z); scene.add(m); loot.push(l); return l; }
function lift(l) { const i = loot.indexOf(l); if (i < 0) return false; loot.splice(i, 1); scene.remove(l.m); return true; }
function randomBook() { const b = makeBook(pick(KINDS.slice(1))); if (Math.random() < .28) { const c = Math.random() * 2 | 0, [n, , m] = BOOKS[b.kind].evo[0][c]; b.stage = 1; b.mods.push(m); b.path.push(n); } return b; }
function openChest(l, e) {
  if (!lift(l)) return; const { x, y, z } = l; Dust.puff(x, y + .8, z, 0xffd045, 40, 7, .4, .8, 4); ring(x, y + .3, z, 0xffd045, 3); if (e.isMe) Sound.pick();
  const a = Math.atan2(e.z - z, e.x - x); drop('book', x + Math.cos(a) * .8, z + Math.sin(a) * .8, y, randomBook());
  drop(Math.random() < .7 ? 'shield' : 'heal', x + Math.cos(a + 1.4) * 1.3, z + Math.sin(a + 1.4) * 1.3, y); drop('paper', x + Math.cos(a - 1.4) * 1.3, z + Math.sin(a - 1.4) * 1.3, y);
}
function takeBook(e, l) {
  if (!lift(l)) return; const same = e.books.findIndex(b => b.kind === l.b.kind);
  if (same >= 0 && e.books[same].stage >= l.b.stage) { feedPages(e, e.books[same], 8); if (e.isMe) hooks.toast(title(e.books[same]) + ' absorbed 8 pages'); }
  else if (same >= 0) { e.books[same] = l.b; if (e.isMe) hooks.toast('Upgraded to ' + title(l.b)); }
  else if (e.books.length < SLOTS) { e.books.push(l.b); if (e.books.length === 2) e.slot = 1; if (e.isMe) hooks.toast('Found ' + title(l.b)); }
  else { drop('book', e.x, e.z, e.y, held(e)); e.books[e.slot] = l.b; if (e.isMe) hooks.toast('Swapped for ' + title(l.b)); }
  dress(e); if (e.isMe) Sound.pick();
}
const REACH = 2.6;
function interact(e) { const l = nearLoot(e); if (!l) return false; l.kind === 'chest' ? openChest(l, e) : takeBook(e, l); return true; }
function nearLoot(e) { let b = null, bd = REACH; for (const l of loot) if (l.kind === 'chest' || l.kind === 'book') { const d = Math.hypot(l.x - e.x, l.z - e.z); if (d < bd && Math.abs(l.y - e.y) < 2) { b = l; bd = d; } } return b; }
function autoTake(e) {
  for (const l of loot) {
    if (l.kind === 'chest' || l.kind === 'book' || Math.abs(l.x - e.x) > 1.5 || Math.abs(l.z - e.z) > 1.5 || Math.abs(l.y - e.y) > 1.8) continue;
    if (l.kind === 'shield' && e.shield < 100) e.shield = Math.min(100, e.shield + 50); else if (l.kind === 'heal' && e.hp < 100) e.hp = Math.min(100, e.hp + 50); else if (l.kind === 'paper' && e.paper < MAX_PAPER) e.paper = Math.min(MAX_PAPER, e.paper + 40); else continue;
    if (e.isMe) { Sound.pick(); hooks.toast({ shield: '+50 shield', heal: '+50 health', paper: '+40 paper' }[l.kind]); }
    lift(l); return;
  }
}

// ---- bots
const RANGE = { arcane: 18, ember: 20, frost: 15, storm: 26, stone: 7, void: 22, bloom: 15 };
const canSee = (e, o) => { const x = o.x - e.x, y = o.y - e.y, z = o.z - e.z, d = Math.hypot(x, y, z) || 1; return trace(e.x, e.y + 1.5, e.z, x / d, y / d, z / d, d, .8) >= d - .9; };
function botThink(e) {
  const B = e.bot; B.think = rnd(.25, .45);
  if (canEvolve(held(e)) && Math.random() < .35) evolve(e, Math.random() * 2 | 0);
  if (B.target && (!B.target.alive || clock - B.seen > 4)) B.target = null;
  let bd = B.target ? Math.hypot(B.target.x - e.x, B.target.z - e.z) * .7 : clock < 50 ? 18 : 34;
  for (const o of mages) { if (o === e || !o.alive || o.mode !== 'ground') continue; const d = Math.hypot(o.x - e.x, o.z - e.z); if (d < bd && canSee(e, o)) { if (B.target !== o) B.react = clock + level.react * rnd(.6, 1.4); B.target = o; bd = d; } }
  if (B.target && canSee(e, B.target)) { B.seen = clock; B.los = true; } else B.los = false;
  if (B.target && Math.random() < .25) { const w = RANGE, d = bd; let best = e.slot, bs = -1; e.books.forEach((b, i) => { const s = b.stage * 8 + (b.kind === 'arcane' ? 0 : 5) - Math.abs(w[b.kind] - d) * .5; if (s > bs) { bs = s; best = i; } }); if (best !== e.slot) { e.slot = best; dress(e); } }
  const danger = Math.hypot(e.x - zone.nx, e.z - zone.nz) > zone.nr * .92 && (zone.shrink || zone.t < 16);
  const l = nearLoot(e); if (l && (l.kind === 'chest' || !e.books.some(b => b.kind === l.b.kind) && e.books.length < SLOTS || Math.random() < .1)) interact(e);
  if (danger) { if (!B.fleeing || clock > B.goalT) { const a = rnd(6.283), r = Math.sqrt(Math.random()) * zone.nr * .7; B.goal = { x: zone.nx + Math.cos(a) * r, z: zone.nz + Math.sin(a) * r }; B.goalT = clock + 14; B.fleeing = true; } return; }
  B.fleeing = false;
  if (B.goal && (clock > B.goalT || Math.hypot(B.goal.x - e.x, B.goal.z - e.z) < 1.8 || (B.goal.loot && !loot.includes(B.goal.loot)))) { if (B.goal.loot && clock > B.goalT) B.bad = B.goal.loot; B.goal = null; }
  if (!B.goal) {
    let g = null, gd = 36; for (const k of loot) if (k !== B.bad && Math.abs(k.y - e.y) < 5 && (k.kind !== 'book' || e.books.length < SLOTS)) { const d = Math.hypot(k.x - e.x, k.z - e.z); if (d < gd && Math.hypot(k.x - zone.nx, k.z - zone.nz) < zone.nr) { gd = d; g = k; } }
    if (g) { B.goal = { x: g.x, z: g.z, loot: g }; B.goalT = clock + 8; }
    else { const p = pick(POIS), a = rnd(6.283), r = Math.sqrt(Math.random()) * zone.nr * .8, inside = Math.hypot(p.x - zone.nx, p.z - zone.nz) < zone.nr; B.goal = inside && Math.random() < .5 ? { x: p.x + rnd(-15, 15), z: p.z + rnd(-15, 15) } : { x: zone.nx + Math.cos(a) * r, z: zone.nz + Math.sin(a) * r }; B.goalT = clock + 16; }
  }
}
function stepBot(e, dt) {
  const B = e.bot; let wx = 0, wz = 0;
  if (e.mode === 'bus') { if (bus.t > B.jumpAt) e.mode = 'fall'; return; }
  if (e.mode !== 'ground') { const d = Math.hypot(B.land.x - e.x, B.land.z - e.z); if (d > 2) { wx = (B.land.x - e.x) / d; wz = (B.land.z - e.z) / d; e.yaw = Math.atan2(-wx, -wz); } e.wishX = wx; e.wishZ = wz; return; }
  if ((B.think -= dt) < 0) botThink(e);
  const T = B.target; let face = null;
  if (B.goal) { const d = Math.hypot(B.goal.x - e.x, B.goal.z - e.z) || 1; wx = (B.goal.x - e.x) / d; wz = (B.goal.z - e.z) / d; face = Math.atan2(-wx, -wz); }
  if (T) {
    const dx = T.x - e.x, dz = T.z - e.z, d = Math.hypot(dx, dz) || 1; face = Math.atan2(-dx, -dz);
    if (B.los) {
      if ((B.strafeT -= dt) < 0) { B.strafeT = rnd(.6, 1.8); B.strafe = Math.random() < .5 ? -1 : 1; if (Math.random() < .3) e.jump = true; }
      const s = stats(held(e)), want = RANGE[held(e).kind], k = clamp((d - want) / 6, -1, 1);
      if (!B.fleeing) { wx = dx / d * k - dz / d * B.strafe * .8; wz = dz / d * k + dx / d * B.strafe * .8; }
      const reach = s.beam || s.speed * s.life;
      if (clock > (B.react || 0) && d < reach && e.cd <= 0 && e.mana > s.cost) {
        const lead = s.beam ? 0 : Math.min(1, d / s.speed) * .8, er = d * level.err / B.skill * (T.isMe ? 1.2 : .8);
        e.yaw = face; cast(e, T.x + T.vx * lead + rnd(-er, er), T.y + (s.splash ? .4 : 1) + rnd(-er, er) * .6, T.z + T.vz * lead + rnd(-er, er)); e.cd *= rnd(1, 1.7) / Math.min(1, B.skill);
      }
    } else if (!B.fleeing) { wx = dx / d; wz = dz / d; }
  }
  const l = Math.hypot(wx, wz); if (l > 1) { wx /= l; wz /= l; }
  if (B.dodge > 0) { B.dodge -= dt; const c = Math.cos(B.dodgeA), s = Math.sin(B.dodgeA); [wx, wz] = [wx * c - wz * s, wx * s + wz * c]; }
  else if (l > .4) { const mv = Math.hypot(e.x - (B.px ?? 0), e.z - (B.pz ?? 0)); B.stuck = mv < dt * 2 ? B.stuck + dt : 0; if (B.stuck > .3) { B.stuck = 0; e.jump = true; B.dodge = rnd(.4, 1.1); B.dodgeA = (Math.random() < .5 ? -1 : 1) * rnd(1, 2); } }
  B.px = e.x; B.pz = e.z;
  if (face !== null) { let q = (face - e.yaw + Math.PI) % (Math.PI * 2); if (q < 0) q += Math.PI * 2; e.yaw += (q - Math.PI) * Math.min(1, dt * 9); }
  e.wishX = wx; e.wishZ = wz;
}

// ---- one tick of the match
function stepZone(dt) {
  zone.t -= dt;
  if (zone.shrink) { const S = STORM[zone.i], k = clamp(1 - zone.t / S[1], 0, 1); zone.r = lerp(zone.fr, zone.nr, k); zone.x = lerp(zone.fx, zone.nx, k); zone.z = lerp(zone.fz, zone.nz, k); }
  if (zone.t > 0) return;
  if (!zone.shrink) { zone.shrink = true; zone.t = STORM[zone.i][1]; zone.fr = zone.r; zone.fx = zone.x; zone.fz = zone.z; hooks.toast('The storm is closing in'); return; }
  if (zone.i === STORM.length - 1) { zone.t = 1e9; zone.shrink = false; return; }
  zone.i++; zone.shrink = false; zone.t = STORM[zone.i][0]; nextZone();
}
function nextZone() {
  const S = STORM[zone.i]; zone.nr = S[2]; zone.dps = S[3];
  for (let k = 0; k < 30; k++) { const a = rnd(6.283), r = rnd() * Math.max(0, zone.r - zone.nr) * .55; zone.nx = zone.x + Math.cos(a) * r; zone.nz = zone.z + Math.sin(a) * r; if (Math.hypot(zone.nx, zone.nz) < 115 && heightAt(zone.nx, zone.nz) > 1.5) break; }
}
function stepMatch(dt) {
  clock += dt; stepZone(dt);
  if (bus.mesh.visible) {
    bus.t += dt; const d = bus.t * bus.speed - bus.len / 2; bus.x = bus.ox + bus.dx * d; bus.z = bus.oz + bus.dz * d; bus.mesh.position.set(bus.x, bus.y + 1.5 + Math.sin(clock * 2) * .6, bus.z);
    bus.wings.forEach((w, i) => { w.rotation.z = (i ? 1 : -1) * (.28 + Math.sin(clock * 5) * .22); });
    if (d > bus.len / 2 - 12) for (const e of mages) if (e.mode === 'bus') e.mode = 'fall';
    if (d > bus.len / 2 + 60) bus.mesh.visible = false;
  }
  for (const e of mages) {
    if (!e.alive) continue;
    e.cd -= dt; e.mana = Math.min(100, e.mana + 15 * dt); e.slowT -= dt;
    if (e.bot) stepBot(e, dt);
    moveMage(e, dt);
    if (e.mode === 'ground') {
      autoTake(e);
      if (e.burnT > 0) { e.burnT -= dt; if (Math.random() < dt * 14) Dust.puff(e.x, e.y + rnd(.3, 1.6), e.z, BOOKS[e.burnK].color, 1, 1, .4, .5, 2); harm(e, e.burn * dt, e.burnBy, e.burnK); }
      if (e.alive && Math.hypot(e.x - zone.x, e.z - zone.z) > zone.r) harm(e, zone.dps * dt, null, 'zone');
    }
    if (e.alive) pose(e, dt);
  }
  stepShots(dt);
}
