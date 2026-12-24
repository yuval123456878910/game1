'use strict';
// A player's own library. The same rules run on the server (online) and in the page (offline).
const Library = {
  fresh(name) {
    const p = { name, robe: pick(ROBES), books: [], load: [], next: 1, clan: '', wins: 0, games: 0, elims: 0 };
    this.add(p, 'arcane'); this.add(p, pick(KINDS.slice(1))); p.load = p.books.map(b => b.id); return p;
  },
  add(p, kind, more) { const b = { id: p.next++, kind, tier: 0, perks: [], name: pick(EPITHETS), ...more }; p.books.push(b); return b; },
  // keep only ids that exist, never empty
  setLoad(p, ids) { const l = [...new Set(ids)].filter(i => p.books.some(b => b.id === i)).slice(0, CARRY); if (l.length) p.load = l; },
  carry(p) { return p.load.map(i => p.books.find(b => b.id === i)).filter(Boolean).map(b => makeBook(b.kind, b)); },
  // the owned book that was cast most this match
  favourite(books) { return books.filter(b => b.own && b.uses >= FORGE_CASTS).sort((a, b) => b.uses - a.uses)[0]; },
  // after your round ends: a small chance of a stronger copy
  forge(p, id, won, roll = Math.random()) {
    const src = p.books.find(b => b.id === id); if (!src || src.tier >= TIERS.length - 1 || roll > (won ? FORGE_WIN : FORGE_DEATH)) return null;
    if (p.books.length >= SHELF) { const old = p.books.filter(b => !p.load.includes(b.id) && b.id !== id).sort((a, b) => a.tier - b.tier)[0]; p.books.splice(p.books.indexOf(old), 1); }
    const free = Object.keys(PERKS).filter(k => !src.perks.includes(k)); return this.add(p, src.kind, { name: src.name, tier: src.tier + 1, perks: [...src.perks, pick(free)] });
  },
};
