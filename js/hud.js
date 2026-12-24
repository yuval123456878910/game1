'use strict';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const Hud = {
  cache: {}, floats: [], hurtA: 0, mapBig: false,
  set(id, v, prop = 'textContent') { const k = id + prop; if (this.cache[k] !== v) { this.cache[k] = v; $(id)[prop] = v; } },
  width(id, v) { v = Math.max(0, Math.round(v)) + '%'; if (this.cache[id] !== v) { this.cache[id] = v; $(id).style.width = v; } },
  toast(t) { const d = $('toast'); d.textContent = t; d.classList.remove('go'); void d.offsetWidth; d.classList.add('go'); },
  feed(o, by, kind) {
    const li = document.createElement('li'), n = m => `<b class="${m.isMe ? 'me' : ''}">${esc(m.isMe ? 'You' : m.name)}</b>`, tg = m => m.tag ? `<em class="tag">${esc(m.tag)}</em>` : '';
    li.innerHTML = by ? `${tg(by)}${n(by)} <i style="color:${css(BOOKS[kind].color)}">${icon(kind)}</i> ${BOOKS[kind].verb} ${tg(o)}${n(o)}` : `${tg(o)}${n(o)} ${kind === 'left' ? 'left the match' : 'lost to the storm'}`;
    $('feed').prepend(li); while ($('feed').children.length > 5) $('feed').lastChild.remove(); setTimeout(() => li.remove(), 6500);
  },
  hit(o, dmg, crit) {
    $('cross').classList.remove('hit'); void $('cross').offsetWidth; $('cross').classList.add('hit');
    const last = this.floats.find(f => f.o === o && f.t < .12);
    if (last) { last.d += dmg; last.el.textContent = Math.round(last.d); return; }
    const el = document.createElement('span'); el.textContent = Math.round(dmg); el.className = crit ? 'crit' : ''; $('floats').append(el);
    this.floats.push({ o, d: dmg, el, t: 0, x: o.x + rnd(-.4, .4), y: o.y + 2.3, z: o.z });
  },
  hurt(d) { this.hurtA = Math.min(1, this.hurtA + d / 22); },
  evolved(kind, stage, name) { const d = $('evolved'); d.style.setProperty('--c', css(BOOKS[kind].color)); d.innerHTML = `${icon(kind)}<b>${name}</b><span>${BOOKS[kind].name} evolved to stage ${ROMAN[stage]}</span>`; d.classList.remove('go'); void d.offsetWidth; d.classList.add('go'); },
  slots(e) {
    const key = e.books.map(b => b.kind + b.stage + b.pages + '/' + Math.floor(b.uses / 2)).join() + e.slot + e.alive; if (this.cache.slots === key) return; this.cache.slots = key;
    $('slots').innerHTML = Array.from({ length: SLOTS }, (_, i) => {
      const b = e.books[i]; if (!b) return `<button class="empty" disabled aria-label="Empty slot ${i + 1}"><kbd>${i + 1}</kbd></button>`;
      const f = b.stage > 2 ? 100 : b.pages / PAGES[b.stage] * 100;
      return `<button data-slot="${i}" class="${i === e.slot ? 'on' : ''} ${canEvolve(b) ? 'ready' : ''}" style="--c:${css(BOOKS[b.kind].color)}" aria-label="${esc(title(b))}, stage ${ROMAN[b.stage]}"><kbd>${i + 1}</kbd>${icon(b.kind)}<em>${ROMAN[b.stage]}</em><u><s style="width:${f}%"></s></u></button>`;
    }).join('');
    const b = held(e); this.set('bname', title(b));
    this.set('bpages', (b.stage > 2 ? 'Fully evolved' : canEvolve(b) ? 'Ready to evolve' : `${b.pages} of ${PAGES[b.stage]} pages`) + `, power +${Math.round((power(b) - 1) * 100)}%`);
    const p = $('evolve'); p.hidden = !e.alive || !canEvolve(b);
    if (!p.hidden) { p.style.setProperty('--c', css(BOOKS[b.kind].color)); p.innerHTML = '<h2>Evolve your book</h2>' + BOOKS[b.kind].evo[b.stage].map(([n, d], i) => `<button data-evo="${i}"><kbd>${'ZX'[i]}</kbd><b>${n}</b><span>${d}</span></button>`).join(''); }
  },
  map(cv, full) {
    const c = cv.getContext('2d'), W = cv.width, R = full ? 200 : 75, cx = full ? 0 : me.x, cz = full ? 0 : me.z, k = W / (R * 2), X = x => (x - cx + R) * k, Y = z => (z - cz + R) * k;
    c.fillStyle = '#24a5cf'; c.fillRect(0, 0, W, W); c.imageSmoothingEnabled = true; c.drawImage(mapCanvas, X(-HALF), Y(-HALF), HALF * 2 * k, HALF * 2 * k);
    c.fillStyle = 'rgba(110,40,200,.45)'; c.beginPath(); c.rect(0, 0, W, W); c.moveTo(X(zone.x) + zone.r * k, Y(zone.z)); c.arc(X(zone.x), Y(zone.z), Math.max(0, zone.r * k), 0, Math.PI * 2); c.fill('evenodd');
    c.strokeStyle = '#fff'; c.lineWidth = W / 110; c.beginPath(); c.arc(X(zone.nx), Y(zone.nz), zone.nr * k, 0, 7); c.stroke();
    if (!full) { for (const l of loot) if (l.kind === 'chest') { c.fillStyle = '#ffd93b'; c.fillRect(X(l.x) - 3, Y(l.z) - 3, 6, 6); } }
    c.font = `${W / (full ? 34 : 20)}px "Lilita One", sans-serif`; c.textAlign = 'center'; c.lineWidth = W / 130; c.strokeStyle = '#1a1440'; c.fillStyle = '#fff';
    if (full) for (const p of POIS) { c.strokeText(p.name, X(p.x), Y(p.z)); c.fillText(p.name, X(p.x), Y(p.z)); }
    for (const m of mages) if (m !== me && m.alive && m.mode !== 'bus' && team(m) === team(me)) { c.fillStyle = '#43ff8a'; c.beginPath(); c.arc(X(m.x), Y(m.z), W / 45, 0, 7); c.fill(); }
    if (bus.on) { c.setLineDash([W / 40, W / 60]); c.strokeStyle = '#fff'; c.beginPath(); c.moveTo(X(bus.x), Y(bus.z)); c.lineTo(X(bus.ox + bus.dx * bus.len / 2), Y(bus.oz + bus.dz * bus.len / 2)); c.stroke(); c.setLineDash([]); }
    c.save(); c.translate(X(me.x), Y(me.z)); c.rotate(-me.yaw); c.fillStyle = '#fff'; c.strokeStyle = '#1a1440'; c.lineWidth = W / 130; const s = W / (full ? 46 : 22); c.beginPath(); c.moveTo(0, -s); c.lineTo(s * .75, s * .8); c.lineTo(0, s * .35); c.lineTo(-s * .75, s * .8); c.closePath(); c.fill(); c.stroke(); c.restore();
  },
  tick(dt, touch) {
    const e = me;
    this.width('hp', e.hp); this.width('sh', e.shield); this.width('mana', e.mana); this.set('hpn', Math.ceil(e.hp)); this.set('shn', Math.round(e.shield)); this.set('paper', e.paper);
    this.set('alive', mages.filter(m => m.alive).length); this.set('elims', e.elims);
    const t = Math.max(0, Math.ceil(zone.t)); this.set('storm', zone.t > 1e6 ? 'Storm has closed' : `${zone.shrink ? 'Closing' : 'Storm in'} ${t / 60 | 0}:${String(t % 60).padStart(2, '0')}`);
    this.slots(e);
    const l = e.alive && e.mode === 'ground' ? nearLoot(e) : null, key = touch ? 'Tap' : 'E';
    const msg = e.mode === 'bus' ? `<kbd>${touch ? 'Jump' : 'Space'}</kbd> Jump from the flying book` : e.mode === 'fall' ? `<kbd>${touch ? 'Jump' : 'Space'}</kbd> Open your glider` : !l ? '' : l.kind === 'chest' ? `<kbd>${key}</kbd> Open chest` : (() => { const b = l.b, s = e.books.find(q => q.kind === b.kind); return `<kbd>${key}</kbd> ${s ? (s.stage >= b.stage ? 'Absorb 8 pages from' : 'Upgrade to') : e.books.length < SLOTS ? 'Take' : 'Swap for'} ${esc(title(b))} ${ROMAN[b.stage]}`; })();
    this.set('prompt', msg, 'innerHTML'); $('prompt').hidden = !msg;
    const out = e.alive && Math.hypot(e.x - zone.x, e.z - zone.z) > zone.r; $('stormed').hidden = !out;
    this.hurtA = Math.max(0, this.hurtA - dt * 1.7); $('hurt').style.opacity = this.hurtA;
    const v = new THREE.Vector3();
    for (const m of mages) {
      const show = allies && m !== me && m.alive && m.mode !== 'bus' && team(m) === team(me); if (!show) { if (m.tagEl) { m.tagEl.remove(); m.tagEl = null; } continue; }
      if (!m.tagEl) { m.tagEl = document.createElement('b'); m.tagEl.className = 'mate'; m.tagEl.textContent = m.name; $('floats').append(m.tagEl); }
      v.set(m.x, m.y + 2.8, m.z).project(camera); m.tagEl.style.transform = `translate(${(v.x + 1) / 2 * innerWidth}px,${(1 - v.y) / 2 * innerHeight}px) translate(-50%,-50%)`; m.tagEl.style.opacity = v.z > 1 ? 0 : 1;
    }
    for (let i = this.floats.length; i--;) { const f = this.floats[i]; f.t += dt; if (f.t > .85) { f.el.remove(); this.floats.splice(i, 1); continue; } v.set(f.x, f.y + f.t * 1.6, f.z).project(camera); f.el.style.transform = `translate(${(v.x + 1) / 2 * innerWidth}px,${(1 - v.y) / 2 * innerHeight}px) translate(-50%,-50%) scale(${1.25 - f.t * .5})`; f.el.style.opacity = v.z > 1 ? 0 : Math.min(1, (0.85 - f.t) * 4); }
    if (this.mapBig) this.map($('bigmap'), true); else this.map($('mini'), false);
  },
};
