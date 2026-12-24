'use strict';
// Boot, input, camera, screens.
{
  const touch = matchMedia('(pointer: coarse)').matches, keys = new Set(), look = { yaw: 0, pitch: -.12 };
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('grimoire-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('grimoire-' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
  let home = store.get('library', null) || Library.fresh('Mage'), result = null, state = 'menu', robe = store.get('robe', ROBES[0]), lvl = store.get('level', 'normal'), firing = false, locked = false, model, watch = null, endT = 0, stick = null, edge = 0, sun, renderer, camD = 4.6;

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
  bus.mesh.visible = false; scene.add(bus.mesh); store.set('library', home);
  const mine = () => Net.on ? Net.p : home;

  // ---- menu
  const spot = { x: -61, z: -37 }; spot.y = heightAt(spot.x, spot.z);
  function menuMage() { if (model) scene.remove(model.g); model = makeMage({ name: 'You', robe, isMe: true }); const b = makeBook('ember'); b.stage = 3; model.books = [b]; model.x = spot.x; model.y = spot.y; model.z = spot.z; dress(model); }
  function drawMenu() {
    $('robes').innerHTML = ROBES.map((c, i) => `<button data-robe="${c}" aria-pressed="${c === robe}" aria-label="Robe ${i + 1}" style="background:${css(c)}"></button>`).join('');
    $('levels').innerHTML = [['calm', 'Calm'], ['normal', 'Normal'], ['wild', 'Wild']].map(([k, n]) => `<button data-level="${k}" aria-pressed="${k === lvl}">${n}</button>`).join('');
    const s = store.get('best', { wins: 0, games: 0, elims: 0 }); const p = mine(); $('shelfb').textContent = `My books (${p.books.length})`; $('clanb').textContent = Net.clan && Net.on ? `Clan ${Net.clan.tag}` : 'Clan'; Panels.library(p); if (Net.on) Panels.clan(Net.clan, Net.top);
    $('acctb').hidden = !Net.on; $('acctb').textContent = Net.on && Net.p.user ? 'Account' : 'Sign in'; if (Net.on) Panels.account(Net.p); $('friendsb').disabled = $('clanb').disabled = !Net.on; $('soloB').hidden = !Net.on; $('playb').dataset.do = Net.on ? 'quick' : 'play'; $('playb').textContent = Net.on ? 'Play online' : 'Play'; if (Net.kicked) { $('playb').dataset.do = 'reload'; $('playb').textContent = 'Play here'; } $('gonline').hidden = Net.on || !ONLINE_URL; $('gonline').href = ONLINE_URL || '#'; $('friendsb').hidden = $('clanb').hidden = !Net.on && !!ONLINE_URL;
    if (Net.on) { $('record').textContent = p.games ? `${p.wins} ${p.wins === 1 ? 'win' : 'wins'} in ${p.games} online ${p.games === 1 ? 'match' : 'matches'}, ${p.elims} eliminations` : '24 mages, 9 kinds of book, one winner'; return; }
    $('record').textContent = s.games ? `${s.wins} ${s.wins === 1 ? 'win' : 'wins'} in ${s.games} ${s.games === 1 ? 'match' : 'matches'}, best ${s.elims} eliminations` : '24 mages, 9 kinds of book, one winner';
  }
  $('books').innerHTML = KINDS.map(k => { const b = BOOKS[k]; return `<article style="--c:${css(b.color)}"><h3>${icon(k)}${b.name}${b.special ? '<em class="tag">Special</em>' : ''}</h3><p>${b.blurb}</p>${b.evo.map((p, i) => `<div><em>${ROMAN[i + 1]}</em>${p.map(([n, d]) => `<span><b>${n}</b>${d}</span>`).join('')}</div>`).join('')}</article>`; }).join('');

  function fresh() { Sound.start(); over = false; result = null; clearMatch(); $('feed').innerHTML = ''; Hud.cache = {}; Hud.hurtA = 0; for (const f of Hud.floats) f.el.remove(); Hud.floats.length = 0; $('floats').innerHTML = ''; watch = null; keys.clear(); firing = false; model.g.visible = false; Hud.mapBig = false; $('bigmap').hidden = true; closeAll(); }
  function launch() { look.yaw = Math.atan2(-bus.dx, -bus.dz); look.pitch = -.35; state = 'play'; show(); }
  function start() {                                       // practice: the whole match runs in this page
    fresh(); net = false; allies = false; level = LEVELS[lvl]; setupMatch([{ name: 'You', robe, isMe: true, books: Library.carry(mine()) }], 24); me = mages[0]; Net.send('soloStart'); launch(); lock();
  }
  const closeAll = () => { for (const p of document.querySelectorAll('.panel')) p.hidden = true; };
  const open = id => { closeAll(); $(id).hidden = false; };
  function show() { $('pausen').hidden = !net; $('menu').hidden = state !== 'menu'; $('hud').hidden = state === 'menu' || state === 'end'; $('pause').hidden = state !== 'pause'; $('end').hidden = state !== 'end'; document.body.dataset.state = state; }
  // r: how the match went for this player
  function finish(r) {
    over = true; const win = r.place === 1, by = r.by;
    if (!net) {
      const s = store.get('best', { wins: 0, games: 0, elims: 0 }); s.games++; if (win) s.wins++; s.elims = Math.max(s.elims, r.elims); store.set('best', s);
      const fav = Library.favourite(me.mine); r.tried = !!fav;
      if (fav && Net.on) Net.send('soloEnd', { id: fav.own, won: win }); else if (fav) { r.forged = Library.forge(home, fav.own, win); store.set('library', home); }
    }
    const top = me.books.slice().sort((a, b) => b.stage - a.stage || b.uses - a.uses)[0]; result = r;
    $('endt').textContent = win ? 'Archmage of the isle' : `You placed ${r.place} of ${r.total}`;
    $('ends').textContent = win ? (allies && me.clan && mages.some(m => m !== me && team(m) === team(me)) ? 'Your clan holds the last open books.' : 'Every other book is closed.') : by ? `${by.name} beat you with ${title(held(by))}.` : 'The storm caught you.';
    $('stats').innerHTML = [[r.elims, 'eliminations'], [r.casts, 'spells cast'], [r.evos, 'evolutions'], [ROMAN[top.stage], esc(title(top))]].map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('');
    Panels.forged(r.forged, r.tried, win); $('again').textContent = net ? 'Back to room' : 'Play again'; $('again').dataset.do = net ? 'back' : 'play';
    win ? Sound.win() : Sound.lose(); endT = clock + (win ? 2.6 : 1.8); watch = win ? me : by;
    if (win) for (let i = 0; i < FIGHT.length; i++) setTimeout(() => { if (!me) return; const x = me.x + rnd(-6, 6), z = me.z + rnd(-6, 6); Dust.puff(x, me.y + rnd(4, 8), z, BOOKS[FIGHT[i]].color, 70, 9, .6, 1.4); }, i * 260);
  }
  let over = false;
  const outcome = by => ({ place: me.place, total: mages.length, by, elims: me.elims, casts: me.casts, evos: me.evos });
  Object.assign(hooks, { feed: (...a) => Hud.feed(...a), died: (o, by) => { if (!net) finish(outcome(by)); }, won: l => { if (!net && l.includes(me) && !over) finish(outcome(null)); } });
  Object.assign(tells, {
    toast: t => Hud.toast(t), land() { Sound.hiss(300, .2, .15); Hud.toast('Find chests and books'); }, ready: () => Sound.ready(), pick: () => Sound.pick(),
    evolved(...a) { Sound.evolve(); Hud.evolved(...a); }, hit(id, dmg, crit) { const o = Net.find(id); if (o) Hud.hit(o, dmg, crit); Sound.hit(crit); },
    hurt(d, soft) { Hud.hurt(d); if (!soft || Math.random() < .08) Sound.hurt(); }, elim(id, kind) { const o = Net.find(id); Sound.elim(); Hud.toast('You ' + (BOOKS[kind]?.verb || 'beat') + ' ' + (o?.name || 'a mage')); },
  });

  // ---- online
  const say = t => { const d = $('note'); d.textContent = t; d.classList.remove('go'); void d.offsetWidth; d.classList.add('go'); };
  const invited = () => /^#room-([a-z]{4})$/i.exec(location.hash)?.[1];
  let wantRoom = invited();
  Object.assign(Net.handle, {
    you() {
      robe = Net.p.robe; if (document.activeElement !== $('name')) $('name').value = Net.p.name; if (state === 'menu') { if (model.robe !== robe) menuMage(); drawMenu(); }
      if (wantRoom) { Net.send('join', { code: wantRoom }); wantRoom = null; history.replaceState(null, '', location.pathname); }
    },
    down(was) { if (was && !Net.kicked) { say('Connection lost. Trying to reconnect.'); if (state === 'menu') closeAll(); } drawMenu(); },
    room(r) { Net.room = r; Panels.lobby(r); if (state === 'menu' && $('lobby').hidden && !r.quiet) open('lobby'); },
    start(m) { fresh(); Net.begin(m); launch(); lock(); },
    over(m) { if (net && me && !over) { me.place = m.place; me.alive = m.place === 1 && me.alive; finish({ ...m, by: Net.find(m.by) }); } },
    end() { if (net && !over && state !== 'menu') toLobby(); },
    token(m) { Net.keep(m.token); $('pass').value = $('newpass').value = ''; if (m.fresh) { try { localStorage.removeItem('grimoire-save'); } catch { /* private mode */ } location.reload(); } else say(m.why); },
    signedout() { Net.forget(); Net.kicked = true; store.set('msg', 'Please sign in again.'); location.reload(); },
    solo(m) { if (result && !net) Panels.forged(m.forged, result.tried, result.place === 1); },
    oops: m => say(m.why), bye(m) { if (state !== 'menu') toMenu(); closeAll(); say(m.why); },
  });
  function toLobby() { toMenu(); Net.send('back'); if (Net.room) open('lobby'); }
  // ---- input
  const canvas = $('view');
  function lock() { if (touch) return; try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* the page works without it: mouse steers, screen edges keep turning */ } }
  const unlock = () => { if (document.pointerLockElement) document.exitPointerLock(); };
  function pause() { if (state === 'play' && !over) { state = 'pause'; firing = false; keys.clear(); show(); unlock(); } }
  function resume() { state = 'play'; show(); lock(); }
  function toMenu() { unlock(); net = false; clearMatch(); $('floats').innerHTML = ''; me = null; bus.on = false; over = false; state = 'menu'; menuMage(); drawMenu(); show(); }
  document.addEventListener('pointerlockchange', () => { const now = document.pointerLockElement === canvas; if (locked && !now) pause(); locked = now; });
  const turn = (dx, dy, k = .0023) => { look.yaw -= dx * k; look.pitch = clamp(look.pitch - dy * k, -1.35, 1.2); };
  document.addEventListener('mousemove', e => { if (state !== 'play' || touch) return; turn(clamp(e.movementX, -180, 180), clamp(e.movementY, -180, 180)); const u = e.clientX / innerWidth; edge = locked ? 0 : u < .08 ? -1 : u > .92 ? 1 : 0; });
  canvas.addEventListener('mousedown', e => { if (state !== 'play' || touch) return; if (!locked) lock(); if (e.button === 0) firing = true; });
  addEventListener('mouseup', () => { if (!touch) firing = false; }); addEventListener('blur', () => { firing = false; keys.clear(); if (!net) pause(); }); canvas.addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('wheel', e => { if (state === 'play' && me.alive) choose((me.slot + (e.deltaY > 0 ? 1 : -1) + me.books.length) % me.books.length); }, { passive: true });
  function choose(i) { if (me.books[i] && i !== me.slot) { Act.slot(i); Sound.tone(500, 640, .06, .06, 'triangle'); } }
  function jump() { if (me.mode === 'bus') me.mode = 'fall'; else if (me.mode === 'fall') me.mode = 'glide'; else me.jump = true; }
  const bigMap = () => { Hud.mapBig = !Hud.mapBig; $('bigmap').hidden = !Hud.mapBig; };
  addEventListener('keydown', e => {
    if (e.code === 'Escape' && !$('codex').hidden) { $('codex').hidden = true; return; }
    if (e.code === 'Escape' && state === 'menu' && $('lobby').hidden) return closeAll();
    if (state !== 'play') { if (state === 'pause' && e.code === 'Escape' && !e.repeat) resume(); if (state === 'menu' && e.code === 'Enter' && e.target.dataset?.enter) $(e.target.dataset.enter).click(); return; }
    if (e.ctrlKey || e.metaKey) return;
    if (['Space', 'Tab'].includes(e.code) || e.code.startsWith('Arrow')) e.preventDefault(); if (e.repeat) return; keys.add(e.code);
    if (e.code === 'Escape' && !locked) return pause(); if (e.code === 'KeyM' || e.code === 'Tab') return bigMap(); if (!me.alive) return;
    if (e.code === 'Space') jump(); else if (e.code === 'KeyE' || e.code === 'KeyF') Act.take(); else if (e.code === 'KeyZ') Act.evolve(0); else if (e.code === 'KeyX') Act.evolve(1); else if (/^Digit[1-4]$/.test(e.code)) choose(e.code[5] - 1);
  });
  addEventListener('keyup', e => keys.delete(e.code));
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset; b.blur();
    if (d.robe) { robe = +d.robe; store.set('robe', robe); Net.send('profile', { robe }); menuMage(); drawMenu(); } else if (d.level) { lvl = d.level; store.set('level', lvl); drawMenu(); }
    else if (d.slot) choose(+d.slot); else if (d.evo) Act.evolve(+d.evo);
    else if (d.open) { open(d.open); drawMenu(); } else if (d.bring) bring(+d.bring); else if (d.set) Net.send('set', { [d.set]: d.set === 'level' ? d.v : d.v === 'true' });
    else if (d.do === 'play') start(); else if (d.do === 'quick') { Sound.start(); Net.send('quick'); } else if (d.do === 'create') Net.send('create'); else if (d.do === 'join') Net.send('join', { code: $('roomcode').value }); else if (d.do === 'go') Net.send('go'); else if (d.do === 'back') toLobby(); else if (d.do === 'leave') { Net.send('leave'); Net.room = null; closeAll(); }
    else if (d.do === 'shut') closeAll(); else if (d.do === 'closelib') Net.on && Net.room ? open('lobby') : closeAll(); else if (d.do === 'copyroom') copy(location.origin + location.pathname + '#room-' + Net.room.code); else if (d.do === 'copyclan') copy(Net.clan.code);
    else if (d.do === 'signup' || d.do === 'login' || d.do === 'repass') { const u = $('user').value.trim(), pass = $(d.do === 'repass' ? 'newpass' : 'pass').value; Net.send(d.do, { user: u, pass }); } else if (d.do === 'reload') location.reload(); else if (d.do === 'signout') { Net.forget(); location.reload(); } else if (d.do === 'clannew') Net.send('clanNew', { name: $('clanname').value, tag: $('clantag').value }); else if (d.do === 'clanjoin') Net.send('clanJoin', { code: $('clancode').value }); else if (d.do === 'clanleave') { if (b.dataset.sure) Net.send('clanLeave'); else { b.dataset.sure = 1; b.textContent = 'Press again to leave'; } }
    else if (d.do === 'codex') $('codex').hidden = false; else if (d.do === 'close') $('codex').hidden = true; else if (d.do === 'resume') resume(); else if (d.do === 'menu') { if (net) { Net.send('leave'); Net.room = null; } toMenu(); } else if (d.do === 'pause') pause(); else if (d.do === 'map') bigMap();
    else if (d.do === 'sound') { Sound.on = !Sound.on; for (const s of document.querySelectorAll('[data-do=sound]')) s.textContent = Sound.on ? 'Sound on' : 'Sound off'; }
  });
  async function copy(t) { try { await navigator.clipboard.writeText(t); say('Copied ' + t); } catch { say(t); } }
  function bring(id) { const p = mine(), l = p.load.includes(id) ? p.load.filter(i => i !== id) : [...p.load, id].slice(-CARRY); if (!l.length) return say('Bring at least one book.'); if (Net.on) Net.send('profile', { load: l }); else { Library.setLoad(home, l); store.set('library', home); drawMenu(); } }
  $('name').value = store.get('nick', ''); $('name').addEventListener('change', () => { const n = $('name').value.trim(); store.set('nick', n); try { localStorage.setItem('grimoire-name', n); } catch { /* private mode */ } Net.send('profile', { name: n }); });
  addEventListener('hashchange', () => { const r = invited(); if (r && state === 'menu') { if (Net.on) Net.send('join', { code: r }); else wantRoom = r; } });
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
    hold('tcast', e => { firing = true; looks.set(e.pointerId, [e.clientX, e.clientY]); }, () => { firing = false; }); hold('tjump', jump); hold('prompt', () => Act.take());
  }

  // ---- camera and frame
  function control(dt) {
    if (edge) look.yaw -= edge * dt * 2.2;
    const k = (a, b) => keys.has(a) || keys.has(b) ? 1 : 0; let f = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), r = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'); if (stick) { f = -stick.dy; r = stick.dx; }
    const l = Math.max(1, Math.hypot(f, r)), s = Math.sin(look.yaw), c = Math.cos(look.yaw); me.wishX = (-s * f + c * r) / l; me.wishZ = (-c * f - s * r) / l; me.yaw = look.yaw;
    if (firing && me.cd <= 0) {
      const d = camera.getWorldDirection(new THREE.Vector3()), p = camera.position, near = camD + .6; let t = trace(p.x + d.x * near, p.y + d.y * near, p.z + d.z * near, d.x, d.y, d.z, 90, .5) + near;
      for (const o of mages) if (foe(me, o) && o.alive && o.mode === 'ground') { const x = o.x - p.x, y = o.y + 1 - p.y, z = o.z - p.z, q = x * d.x + y * d.y + z * d.z; if (q > near && q < t && Math.hypot(x - d.x * q, z - d.z * q) < .9 && Math.abs(y - d.y * q) < 1.2) t = q; }
      Act.cast(p.x + d.x * t, p.y + d.y * t, p.z + d.z * t);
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
    bus.mesh.visible = bus.on; if (bus.on) { bus.mesh.rotation.y = -Math.atan2(bus.dz, bus.dx) + Math.PI / 2; bus.mesh.position.set(bus.x, bus.y + 1.5 + Math.sin(clock * 2) * .6, bus.z); bus.wings.forEach((w, i) => { w.rotation.z = (i ? 1 : -1) * (.28 + Math.sin(clock * 5) * .22); }); }
    water.position.y = -.1 + Math.sin(t * .8) * .06; clouds.rotation.y = t * .004; const u = stormMesh.material.uniforms; u.t.value = t; u.r.value = Math.max(1, zone.r); stormMesh.visible = state !== 'menu'; stormMesh.position.set(zone.x, 70, zone.z); stormMesh.scale.set(Math.max(.1, zone.r), 1, Math.max(.1, zone.r));
    const f = me ?? spot; sun.target.position.set(f.x, f.y, f.z); sun.position.set(f.x + 45, f.y + 85, f.z + 38);
    for (const l of loot) { const d = (l.x - camera.position.x) ** 2 + (l.z - camera.position.z) ** 2; l.m.visible = d < 11000; if (l.kind !== 'chest' && l.m.visible) { l.m.rotation.y = t * 1.6 + l.x; l.m.position.y = l.y + .25 + Math.sin(t * 2.4 + l.z) * .12; } }
    renderer.render(scene, camera);
  }
  function tick(dt) { if (me.alive) control(dt); net ? Net.step(dt) : stepMatch(dt); if (over && clock > endT && (state === 'play' || state === 'pause')) { state = 'end'; show(); unlock(); } }
  function resize() { renderer.setPixelRatio(Math.min(devicePixelRatio || 1, touch ? 1.5 : 1.75)); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize(); menuMage(); drawMenu(); show(); $('load').remove(); Net.connect(); if (store.get('msg', '')) { say(store.get('msg', '')); store.set('msg', ''); }
  let last = performance.now();
  function frame(now) {
    let real = Math.min(net ? .6 : .05, (now - last) / 1000); const dt = Math.min(.05, real); last = now; const t = now / 1000;
    if (state === 'menu') menuCam(t); else { if (state !== 'pause' || net) { for (; real > .0005 && me; real -= .05) tick(Math.min(.05, real)); Dust.step(dt); stepFx(dt); } if (me) followCam(dt); if (state === 'play') Hud.tick(dt, touch); }
    draw(dt, t); requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  // for tests: run the simulation without waiting for frames
  window.GR = { start, tick, look, get me() { return me; }, get state() { return state; }, mages, zone, bus, loot, Net, Act, shots, built, cast, evolve, harm, fire: v => { firing = v; }, frameStep() { followCam(.05); Hud.tick(.05, touch); } };
}
