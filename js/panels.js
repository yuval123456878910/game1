'use strict';
// Menu panels: library, rooms, clans.
const Panels = {
  html(id, h) { if (this[id] !== h) { this[id] = h; $(id).innerHTML = h; } },
  tag: t => t ? `<em class="tag">${esc(t)}</em>` : '',
  card(b, load) {
    const [tier, color] = TIERS[b.tier], s = stats(makeBook(b.kind, b)), on = load?.includes(b.id);
    return `<article class="own" style="--c:${css(BOOKS[b.kind].color)};--t:${css(color)}"><h3>${icon(b.kind)}${esc(b.name)} ${BOOKS[b.kind].name}</h3><p><b class="tier">${tier}</b>${BOOKS[b.kind].blurb}</p>
      <ul><li><b>${(s.dmg * s.n).toFixed(0)}</b> damage a cast</li><li><b>${(1 / s.cd).toFixed(1)}</b> casts a second</li>${b.perks.map(p => `<li><b>${PERKS[p][0]}</b> ${PERKS[p][1]}</li>`).join('')}</ul>${load ? `<button data-bring="${b.id}" aria-pressed="${on}">${on ? 'Bringing this' : 'Bring to match'}</button>` : ''}</article>`;
  },
  library(p) {
    this.html('shelf', p.books.slice().sort((a, b) => p.load.includes(b.id) - p.load.includes(a.id) || b.tier - a.tier || a.id - b.id).map(b => this.card(b, p.load)).join(''));
    Hud.set('shelfn', `${p.load.length} of ${CARRY} chosen, ${p.books.length} ${p.books.length === 1 ? 'book' : 'books'} owned`);
  },
  forged(b, tried, won) {
    $('forged').innerHTML = b ? `<h3>You forged a stronger copy</h3>${this.card(b)}<p>It's in your library. Choose it before your next match.</p>` : `<p>${tried ? `No stronger copy this time. The chance was ${Math.round((won ? FORGE_WIN : FORGE_DEATH) * 100)}%.` : `Cast one of your own books at least ${FORGE_CASTS} times for a chance to forge a stronger copy.`}</p>`;
  },
  lobby(r) {
    Hud.set('lobbyt', r.pub ? 'Quick match' : 'Room ' + r.code); $('invite').hidden = r.pub;
    this.html('who', r.who.map(w => `<li style="--c:${css(w.robe)}"><i></i>${this.tag(w.tag)}<b>${esc(w.name)}</b><span>${w.host && !r.pub ? 'Host' : w.here ? '' : 'In match'}</span></li>`).join(''));
    const sw = (k, on, l) => `<button data-set="${k}" data-v="${!on}" aria-pressed="${on}" ${r.host ? '' : 'disabled'}>${l}</button>`;
    this.html('rules', r.pub ? '' : `<div>${[['calm', 'Calm'], ['normal', 'Normal'], ['wild', 'Wild']].map(([k, n]) => `<button data-set="level" data-v="${k}" aria-pressed="${r.set.level === k}" ${r.host ? '' : 'disabled'}>${n}</button>`).join('')}</div><div>${sw('bots', r.set.bots, 'Fill with computer mages')}${sw('allies', r.set.allies, 'Clan mates are a team')}</div>`);
    $('go').hidden = r.pub || !r.host || r.playing;
    Hud.set('lobbys', r.playing ? `Match in progress, ${r.left} still standing. You join the next one.` : r.pub ? (r.wait ? `Starting in ${r.wait}. Computer mages fill the empty places.` : 'Getting ready') : r.host ? (r.who.length < 2 ? 'Send the invite link to your friends, then start.' : 'Start when everyone is in.') : 'Waiting for the host to start.');
  },
  account(p) { $('acctin').hidden = !p.user; $('acctout').hidden = !!p.user; if (p.user) Hud.set('acctname', 'Signed in as ' + p.user); },
  clan(c, top) {
    $('clannew').hidden = !!c; $('clanmine').hidden = !c;
    if (c) this.html('clanmine', `<h3>${this.tag(c.tag)}${esc(c.name)}</h3><p>Invite code <b class="code">${c.code}</b><button data-do="copyclan">Copy</button></p><p>${c.wins} ${c.wins === 1 ? 'win' : 'wins'}, ${c.elims} eliminations</p><ul class="who">${c.members.map(m => `<li class="${m.on ? 'on' : ''}"><i></i><b>${esc(m.name)}</b><span>${m.owner ? 'Founder, ' : ''}${m.wins} ${m.wins === 1 ? 'win' : 'wins'}</span></li>`).join('')}</ul><button data-do="clanleave">Leave clan</button>`);
    this.html('clantop', top.length ? `<h3>Top clans</h3><ol>${top.map(k => `<li>${this.tag(k.tag)}<b>${esc(k.name)}</b><span>${k.wins} ${k.wins === 1 ? 'win' : 'wins'}, ${k.size} ${k.size === 1 ? 'member' : 'members'}</span></li>`).join('')}</ol>` : '');
  },
};
