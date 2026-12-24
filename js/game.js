'use strict';
// Boot, input, camera, screens.
{
  const touch = matchMedia('(pointer: coarse)').matches, keys = new Set(), look = { yaw: 0, pitch: -.12 };
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('grimoire-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('grimoire-' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
  let state = 'menu', robe = store.get('robe', ROBES[0]), lvl = store.get('level', 'normal'), firing = false, locked = false, model, watch = null, endT = 0, stick = null, edge = 0, sun, renderer, camD = 4.6;

  try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' }); } catch { $('nogl').hidden = false; $('menu').hidden = true; throw new Error('WebGL is not available'); }
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xa9dcf2, 90, 420); camera = new THREE.PerspectiveCamera(68, 1, .1, 1200);
  scene.add(new THREE.HemisphereLight(0xcfeaff, 0xb79a78, 2.1));
  sun = new THREE.DirectionalLight(0xfff0d0, 2.9); sun.castShadow = true; sun.shadow.mapSize.set(touch ? 1024 : 2048, touch ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 1, far: 220 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .06; scene.add(sun, sun.target);
  Dust.init(); buildWorld(scene);

  // the flying book that carries everyone in
  bus.mesh = new THREE.Group(); bus.wings = [-1, 1].map(s => {
    const w = new THREE.Group(), m = new Build().add(G.box, 0xd9304f, s * 6, 0, 0, 12, .5, 14).add(G.box, 0xfff3d6, s * 5.6, .6, 0, 11, .8, 13).add(G.box, 0xffd45a, s * 11.6, .1, 6.4, 1.4, .8, 1.4).add(G.box, 0xffd45a, s * 11.6, .1, -6.4, 1.4, .8, 1.4);
    for (let k = 0; k < 6; k++) m.add(G.box, 0x6b52c8, s * 5.6, 1.03, -4.6 + k * 1.8, 8 - k % 3, .06, .35); w.add(m.mesh()); bus.mesh.add(w); return w;
  });
  bus.mesh.visible = false; scene.add(bus.mesh);

  // ---- menu
  const spot = { x: -61, z: -37 }; spot.y = heightAt(spot.x, spot.z);
  function menuMage() { if (model) scene.remove(model.g); model = makeMage('You', robe, true); const b = makeBook('ember'); b.stage = 3; model.books = [b]; model.x = spot.x; model.y = spot.y; model.z = spot.z; dress(model); }
  function drawMenu() {
    $('robes').innerHTML = ROBES.map((c, i) => `<button data-robe="${c}" aria-pressed="${c === robe}" aria-label="Robe ${i + 1}" style="background:${css(c)}"></button>`).join('');
    $('levels').innerHTML = [['calm', 'Calm'], ['normal', 'Normal'], ['wild', 'Wild']].map(([k, n]) => `<button data-level="${k}" aria-pressed="${k === lvl}">${n}</button>`).join('');
    const s = store.get('best', { wins: 0, games: 0, elims: 0 }); $('record').textContent = s.games ? `${s.wins} ${s.wins === 1 ? 'win' : 'wins'} in ${s.games} ${s.games === 1 ? 'match' : 'matches'}, best ${s.elims} eliminations` : '24 mages, 7 books, one winner';
  }
  $('books').innerHTML = KINDS.map(k => { const b = BOOKS[k]; return `<article style="--c:${css(b.color)}"><h3>${icon(k)}${b.name}</h3><p>${b.blurb}</p>${b.evo.map((p, i) => `<div><em>${ROMAN[i + 1]}</em>${p.map(([n, d]) => `<span><b>${n}</b>${d}</span>`).join('')}</div>`).join('')}</article>`; }).join('');

  function clearMatch() {
    for (const e of mages) scene.remove(e.g); mages.length = 0; for (const s of shots) scene.remove(s.m); shots.length = 0; for (const l of loot) scene.remove(l.m); loot.length = 0;
    while (built.length) breakWall(built[0]); $('feed').innerHTML = ''; Hud.cache = {}; Hud.hurtA = 0; for (const f of Hud.floats) f.el.remove(); Hud.floats.length = 0;
  }
  function start() {
    Sound.start(); clearMatch(); over = false; level = LEVELS[lvl]; clock = 0; watch = null; keys.clear(); firing = false; model.g.visible = false; Hud.mapBig = false; $('bigmap').hidden = true;
    Object.assign(zone, { x: 0, z: 0, r: 215, fx: 0, fz: 0, fr: 215, i: 0, t: STORM[0][0], shrink: false }); nextZone();
    const a = rnd(6.283), o = rnd(-45, 45); Object.assign(bus, { t: 0, dx: Math.cos(a), dz: Math.sin(a), ox: -Math.sin(a) * o, oz: Math.cos(a) * o }); bus.x = bus.ox - bus.dx * bus.len / 2; bus.z = bus.oz - bus.dz * bus.len / 2; bus.mesh.visible = true; bus.mesh.rotation.y = -a + Math.PI / 2;
    me = makeMage('You', robe, true); mages.push(me);
    const names = NAMES.slice().sort(() => Math.random() - .5);
    for (let i = 0; i < 23; i++) {
      const e = makeMage(names[i], pick(ROBES), false), p = pick(POIS), q = rnd(6.283), r = Math.sqrt(Math.random()) * 30; e.bot.land = Math.random() < .75 ? { x: p.x + Math.cos(q) * r, z: p.z + Math.sin(q) * r } : { x: Math.cos(q) * r * 4, z: Math.sin(q) * r * 4 };
      const along = (e.bot.land.x - bus.ox) * bus.dx + (e.bot.land.z - bus.oz) * bus.dz; e.bot.jumpAt = clamp((along + bus.len / 2 - 25) / bus.speed + rnd(-1, 1), .8, bus.len / bus.speed - 1); mages.push(e);
    }
    for (const e of mages) { e.mode = 'bus'; e.ground = false; e.x = bus.x; e.z = bus.z; e.y = bus.y; dress(e); pose(e, 0); }
    for (const [x, z, y] of chestSpots) drop('chest', x, z, y);
    for (let i = 0, n = 0; i < 900 && n < 95; i++) { const p = Math.random() < .7 ? pick(POIS) : null, q = rnd(6.283), r = Math.sqrt(Math.random()), x = p ? p.x + Math.cos(q) * r * p.r : Math.cos(q) * r * 150, z = p ? p.z + Math.sin(q) * r * p.r : Math.sin(q) * r * 150, y = heightAt(x, z); if (y < 1 || solidAt(x, y + .5, z)) continue; n++; n % 5 < 2 ? drop('book', x, z, y, randomBook()) : drop(n % 5 === 2 ? 'shield' : n % 5 === 3 ? 'heal' : 'paper', x, z, y); }
    look.yaw = Math.atan2(-bus.dx, -bus.dz); look.pitch = -.35; state = 'play'; show(); lock();
  }
  function show() { $('menu').hidden = state !== 'menu'; $('hud').hidden = state === 'menu' || state === 'end'; $('pause').hidden = state !== 'pause'; $('end').hidden = state !== 'end'; document.body.dataset.state = state; }
  function finish(win, by) {
    const s = store.get('best', { wins: 0, games: 0, elims: 0 }); s.games++; if (win) s.wins++; s.elims = Math.max(s.elims, me.elims); store.set('best', s);
    const top = me.books.slice().sort((a, b) => b.stage - a.stage || b.uses - a.uses)[0];
    $('endt').textContent = win ? 'Archmage of the isle' : `You placed ${me.place} of ${mages.length}`;
    $('ends').textContent = win ? 'Every other book is closed.' : by ? `${by.name} beat you with ${title(held(by))}.` : 'The storm caught you.';
    $('stats').innerHTML = [[me.elims, 'eliminations'], [me.casts, 'spells cast'], [me.evos, 'evolutions'], [ROMAN[top.stage], title(top)]].map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('');
    win ? Sound.win() : Sound.lose(); endT = clock + (win ? 2.6 : 1.8); watch = win ? me : by;
    if (win) for (let i = 0; i < 7; i++) setTimeout(() => { const x = me.x + rnd(-6, 6), z = me.z + rnd(-6, 6); Dust.puff(x, me.y + rnd(4, 8), z, BOOKS[KINDS[i]].color, 70, 9, .6, 1.4); }, i * 260);
  }
  let over = false;
  Object.assign(hooks, { feed: (...a) => Hud.feed(...a), hurt: d => Hud.hurt(d), hit: (...a) => Hud.hit(...a), evolved: (...a) => Hud.evolved(...a), toast: t => Hud.toast(t), died: (o, by) => { over = true; finish(false, by); }, won: w => { if (w === me && !over) { over = true; finish(true); } } });

  // ---- input
  const canvas = $('view');
  function lock() { if (touch) return; try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* the page works without it: mouse steers, screen edges keep turning */ } }
  const unlock = () => { if (document.pointerLockElement) document.exitPointerLock(); };
  function pause() { if (state === 'play' && !over) { state = 'pause'; firing = false; keys.clear(); show(); unlock(); } }
  function resume() { state = 'play'; show(); lock(); }
  function toMenu() { unlock(); clearMatch(); me = null; bus.mesh.visible = false; over = false; state = 'menu'; menuMage(); drawMenu(); show(); }
  document.addEventListener('pointerlockchange', () => { const now = document.pointerLockElement === canvas; if (locked && !now) pause(); locked = now; });
  const turn = (dx, dy, k = .0023) => { look.yaw -= dx * k; look.pitch = clamp(look.pitch - dy * k, -1.35, 1.2); };
  document.addEventListener('mousemove', e => { if (state !== 'play' || touch) return; turn(clamp(e.movementX, -180, 180), clamp(e.movementY, -180, 180)); const u = e.clientX / innerWidth; edge = locked ? 0 : u < .08 ? -1 : u > .92 ? 1 : 0; });
  canvas.addEventListener('mousedown', e => { if (state !== 'play' || touch) return; if (!locked) lock(); if (e.button === 0) firing = true; });
  addEventListener('mouseup', () => { if (!touch) firing = false; }); addEventListener('blur', pause); canvas.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('wheel', e => { if (state === 'play' && me.alive) choose((me.slot + (e.deltaY > 0 ? 1 : -1) + me.books.length) % me.books.length); }, { passive: true });
  function choose(i) { if (me.books[i] && i !== me.slot) { me.slot = i; me.cd = Math.max(me.cd, .15); dress(me); Sound.tone(500, 640, .06, .06, 'triangle'); } }
  function jump() { if (me.mode === 'bus') me.mode = 'fall'; else if (me.mode === 'fall') me.mode = 'glide'; else me.jump = true; }
  function make(kind) { me.yaw = look.yaw; if (!build(me, kind) && me.mode === 'ground') Hud.toast('Not enough paper'); }
  const bigMap = () => { Hud.mapBig = !Hud.mapBig; $('bigmap').hidden = !Hud.mapBig; };
  addEventListener('keydown', e => {
    if (e.code === 'Escape' && !$('codex').hidden) { $('codex').hidden = true; return; }
    if (state !== 'play') { if (state === 'pause' && e.code === 'Escape' && !e.repeat) resume(); return; }
    if (e.ctrlKey || e.metaKey) return;
    if (['Space', 'Tab'].includes(e.code) || e.code.startsWith('Arrow')) e.preventDefault(); if (e.repeat) return; keys.add(e.code);
    if (e.code === 'Escape' && !locked) return pause(); if (e.code === 'KeyM' || e.code === 'Tab') return bigMap(); if (!me.alive) return;
    if (e.code === 'Space') jump(); else if (e.code === 'KeyE' || e.code === 'KeyF') interact(me); else if (e.code === 'KeyQ') make('wall'); else if (e.code === 'KeyC') make('ramp'); else if (e.code === 'KeyZ') evolve(me, 0); else if (e.code === 'KeyX') evolve(me, 1); else if (/^Digit[1-4]$/.test(e.code)) choose(e.code[5] - 1);
  });
  addEventListener('keyup', e => keys.delete(e.code));
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset; b.blur();
    if (d.robe) { robe = +d.robe; store.set('robe', robe); menuMage(); drawMenu(); } else if (d.level) { lvl = d.level; store.set('level', lvl); drawMenu(); }
    else if (d.slot) choose(+d.slot); else if (d.evo) evolve(me, +d.evo);
    else if (d.do === 'play') { over = false; start(); } else if (d.do === 'codex') $('codex').hidden = false; else if (d.do === 'close') $('codex').hidden = true; else if (d.do === 'resume') resume(); else if (d.do === 'menu') toMenu(); else if (d.do === 'pause') pause(); else if (d.do === 'map') bigMap();
    else if (d.do === 'sound') { Sound.on = !Sound.on; for (const s of document.querySelectorAll('[data-do=sound]')) s.textContent = Sound.on ? 'Sound on' : 'Sound off'; }
  });
  // touch: left half is a stick, the rest of the screen looks around
  if (touch) {
    document.body.classList.add('touch'); const looks = new Map();
    canvas.addEventListener('pointerdown', e => { if (state !== 'play') return; if (e.clientX < innerWidth * .42 && !stick) { stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; $('stick').style.cssText = `left:${e.clientX}px;top:${e.clientY}px;opacity:1`; } else looks.set(e.pointerId, [e.clientX, e.clientY]); });
    addEventListener('pointermove', e => {
      if (stick?.id === e.pointerId) { const x = e.clientX - stick.x, y = e.clientY - stick.y, l = Math.max(48, Math.hypot(x, y)); stick.dx = x / l; stick.dy = y / l; $('knob').style.transform = `translate(${stick.dx * 44}px,${stick.dy * 44}px)`; }
      const p = looks.get(e.pointerId); if (p) { turn(e.clientX - p[0], e.clientY - p[1], .006); p[0] = e.clientX; p[1] = e.clientY; }
    });
    const end = e => { if (stick?.id === e.pointerId) { stick = null; $('stick').style.opacity = 0; $('knob').style.transform = ''; } looks.delete(e.pointerId); };
    addEventListener('pointerup', end); addEventListener('pointercancel', end);
    const hold = (id, on, off) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); if (state === 'play' && me.alive) on(e); }); for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, () => off?.()); };
    hold('tcast', e => { firing = true; looks.set(e.pointerId, [e.clientX, e.clientY]); }, () => { firing = false; }); hold('tjump', jump); hold('twall', () => make('wall')); hold('tramp', () => make('ramp')); hold('prompt', () => interact(me));
  }

  // ---- camera and frame
  function control(dt) {
    if (edge) look.yaw -= edge * dt * 2.2;
    const k = (a, b) => keys.has(a) || keys.has(b) ? 1 : 0; let f = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), r = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'); if (stick) { f = -stick.dy; r = stick.dx; }
    const l = Math.max(1, Math.hypot(f, r)), s = Math.sin(look.yaw), c = Math.cos(look.yaw); me.wishX = (-s * f + c * r) / l; me.wishZ = (-c * f - s * r) / l; me.yaw = look.yaw;
    if (firing && me.cd <= 0) {
      const d = camera.getWorldDirection(new THREE.Vector3()), p = camera.position, near = camD + .6; let t = trace(p.x + d.x * near, p.y + d.y * near, p.z + d.z * near, d.x, d.y, d.z, 90, .5) + near;
      for (const o of mages) if (o !== me && o.alive && o.mode === 'ground') { const x = o.x - p.x, y = o.y + 1 - p.y, z = o.z - p.z, q = x * d.x + y * d.y + z * d.z; if (q > near && q < t && Math.hypot(x - d.x * q, z - d.z * q) < .9 && Math.abs(y - d.y * q) < 1.2) t = q; }
      cast(me, p.x + d.x * t, p.y + d.y * t, p.z + d.z * t);
    }
  }
  function followCam(dt) {
    const e = me.alive ? me : watch?.alive ? watch : me; if (!me.alive && state !== 'pause') look.yaw += dt * .12;
    const cp = Math.cos(look.pitch), d = [-Math.sin(look.yaw) * cp, Math.sin(look.pitch), -Math.cos(look.yaw) * cp], air = e.mode !== 'ground', side = me.alive && !air ? .85 : 0, want = e.mode === 'bus' ? 30 : air ? 9 : me.alive ? 4.4 : 9;
    const px = e.x + Math.cos(look.yaw) * side, py = e.y + 1.95, pz = e.z - Math.sin(look.yaw) * side, free = trace(px, py, pz, -d[0], -d[1], -d[2], want, .2) - .3;
    camD = free < camD ? Math.max(.4, free) : lerp(camD, free, Math.min(1, dt * 6)); camera.position.set(px - d[0] * camD, Math.max(.4, py - d[1] * camD), pz - d[2] * camD); camera.lookAt(px + d[0] * 20, py + d[1] * 20, pz + d[2] * 20);
    e.g.visible = camD > 1.1;
  }
  function menuCam(t) {
    const wide = innerWidth / innerHeight > .95, a = .45 + Math.sin(t * .13) * .12; clock = t; model.yaw = a + Math.PI + (wide ? .25 : 0) + Math.PI; pose(model, .001); model.g.rotation.y = a - (wide ? .2 : 0); model.book.position.set(.72, .98 + Math.sin(t * 2) * .05, .42); model.book.scale.setScalar(1.05); model.arms[1].rotation.x = -.75; model.arms[0].rotation.x = -.1;
    const R = wide ? 4.9 : 6.4, x = spot.x + Math.sin(a) * R, z = spot.z + Math.cos(a) * R; camera.position.set(x, Math.max(heightAt(x, z) + .7, spot.y + 1.25), z);
    const o = wide ? -1.45 : 0; camera.lookAt(spot.x + Math.cos(a) * o, spot.y + (wide ? 1.65 : .7), spot.z - Math.sin(a) * o);
  }
  function draw(dt, t) {
    water.position.y = -.1 + Math.sin(t * .8) * .06; clouds.rotation.y = t * .004; const u = stormMesh.material.uniforms; u.t.value = t; u.r.value = Math.max(1, zone.r); stormMesh.visible = state !== 'menu'; stormMesh.position.set(zone.x, 70, zone.z); stormMesh.scale.set(Math.max(.1, zone.r), 1, Math.max(.1, zone.r));
    const f = me ?? spot; sun.target.position.set(f.x, f.y, f.z); sun.position.set(f.x + 45, f.y + 85, f.z + 38);
    for (const l of loot) { const d = (l.x - camera.position.x) ** 2 + (l.z - camera.position.z) ** 2; l.m.visible = d < 11000; if (l.kind !== 'chest' && l.m.visible) { l.m.rotation.y = t * 1.6 + l.x; l.m.position.y = l.y + .25 + Math.sin(t * 2.4 + l.z) * .12; } }
    renderer.render(scene, camera);
  }
  function tick(dt) { if (me.alive) control(dt); stepMatch(dt); if (over && clock > endT && state === 'play') { state = 'end'; show(); unlock(); } }
  function resize() { renderer.setPixelRatio(Math.min(devicePixelRatio || 1, touch ? 1.5 : 1.75)); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize(); menuMage(); drawMenu(); show(); $('load').remove();
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now; const t = now / 1000;
    if (state === 'menu') menuCam(t); else { if (state !== 'pause') { tick(dt); Dust.step(dt); stepFx(dt); } followCam(dt); if (state === 'play') Hud.tick(dt, touch); }
    draw(dt, t); requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  // for tests: run the simulation without waiting for frames
  window.GR = { start, tick, look, get me() { return me; }, get state() { return state; }, mages, zone, bus, loot, shots, built, cast, evolve, build, harm, fire: v => { firing = v; }, frameStep() { followCam(.05); Hud.tick(.05, touch); } };
}
