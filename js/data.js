'use strict';
// The public game server. Pages hosted elsewhere link here for online play.
const ONLINE_URL = 'https://grimoire-royale.onrender.com';
// Balance and content. `mods` in an evolution: MUL keys multiply the book's stat, the rest are added.
const MUL = new Set(['dmg', 'cd', 'speed', 'size', 'life', 'cost', 'wide', 'tough']);
const PAGES = [8, 18, 30];            // pages needed for each evolution (1 per cast, +1 when it hits)
const ROMAN = ['I', 'II', 'III', 'IV'];
const SLOTS = 4, SPECIAL_CHANCE = .1;       // how often a found book is a special one

const BOOKS = {
  arcane: { name: 'Apprentice Primer', verb: 'outcast', color: 0xff5fc4, blurb: 'Quick bolts that never let you down.',
    base: { dmg: 15, cd: .32, cost: 4, speed: 75, size: .3, life: 1.5, n: 1 },
    evo: [
      [['Twin Quill', 'Two bolts per cast', { n: 1, dmg: .68 }], ['Sharp Nib', '+35% damage', { dmg: 1.35 }]],
      [['Seeking Script', 'Bolts curve to targets', { homing: 2.2 }], ['Speed Reader', 'Cast 35% faster', { cd: .65, cost: .75 }]],
      [['Star Author', 'Three more bolts', { n: 3, dmg: .72 }], ['Final Draft', 'Bolts explode', { splash: 3.5, dmg: 1.3 }]]] },
  ember: { name: 'Ember Codex', verb: 'scorched', color: 0xff6a1f, blurb: 'Exploding fireballs that leave a burn.',
    base: { dmg: 27, cd: .72, cost: 9, speed: 48, size: .5, life: 2, n: 1, splash: 3, burn: 3 },
    evo: [
      [['Wildfire', 'Burns twice as hard', { burn: 5 }], ['Great Fireball', 'Bigger blast', { splash: 1.8, size: 1.4, dmg: 1.12 }]],
      [['Twin Dragons', 'Two fireballs', { n: 1, dmg: .7 }], ['Bellows', 'Cast 30% faster', { cd: .7, cost: .75 }]],
      [['Phoenix', 'Fireballs heal and seek', { leech: .3, homing: 1.6 }], ['Meteor', 'Enormous explosion', { dmg: 1.55, splash: 3, size: 1.7 }]]] },
  frost: { name: 'Frost Folio', verb: 'froze', color: 0x3fd0ff, blurb: 'A rapid stream of shards that slows.',
    base: { dmg: 8.5, cd: .15, cost: 2.7, speed: 92, size: .22, life: 1.1, n: 1, slow: .25 },
    evo: [
      [['Deep Chill', 'Slows much more', { slow: .25 }], ['Hard Ice', '+30% damage', { dmg: 1.3 }]],
      [['Icicle', 'Shards pierce targets', { pierce: 3, dmg: 1.1 }], ['Flurry', 'Two shards per cast', { n: 1, dmg: .65 }]],
      [['Blizzard', 'Three more shards', { n: 3, dmg: .6 }], ['Glacier', 'Shards burst into ice', { splash: 2.4, dmg: 1.3 }]]] },
  storm: { name: 'Storm Atlas', verb: 'zapped', color: 0xffd91a, blurb: 'Instant lightning. Aim, and it lands.',
    base: { dmg: 21, cd: .6, cost: 9, beam: 62, n: 1, size: .3, speed: 1, life: 1 },
    evo: [
      [['Forked Bolt', 'Jumps to 1 more mage', { chain: 1 }], ['High Voltage', '+30% damage', { dmg: 1.3 }]],
      [['Rolling Thunder', 'Cast 30% faster', { cd: .7, cost: .75 }], ['Static', 'Hits slow the target', { slow: .4, dmg: 1.1 }]],
      [['Tempest', 'Jumps to 3 more mages', { chain: 3, dmg: 1.15 }], ['Thunder God', 'Strikes explode', { splash: 4, dmg: 1.35 }]]] },
  stone: { name: 'Stone Ledger', verb: 'flattened', color: 0xb98a5a, blurb: 'A close-range blast of boulders.',
    base: { dmg: 9, cd: .95, cost: 11, speed: 58, size: .3, life: .42, n: 7, scatter: .075, knock: 7 },
    evo: [
      [['More Rocks', 'Three extra boulders', { n: 3 }], ['Slingshot', 'Longer, tighter range', { life: 1.7, scatter: -.035 }]],
      [['Landslide', 'Huge knockback', { knock: 12, dmg: 1.15 }], ['Quickstone', 'Cast 30% faster', { cd: .7, cost: .75 }]],
      [['Mountain King', 'Five boulders, bigger', { n: 5, size: 1.5 }], ['Magma Core', 'Boulders burn', { burn: 9, dmg: 1.2 }]]] },
  void: { name: 'Void Tome', verb: 'erased', color: 0x9a5cff, blurb: 'Slow, heavy orbs that hunt you down.',
    base: { dmg: 42, cd: 1.15, cost: 14, speed: 25, size: .7, life: 3.4, n: 1, homing: 1.6 },
    evo: [
      [['Dark Pull', 'Orbs move 50% faster', { speed: 1.5 }], ['Collapse', 'Orbs implode', { splash: 3.5 }]],
      [['Binary Orbs', 'Two orbs per cast', { n: 1, dmg: .65 }], ['Hunger', 'Heals you on hit', { leech: .4 }]],
      [['Event Horizon', 'Gigantic implosion', { splash: 4, dmg: 1.35, size: 1.7 }], ['Starless Night', 'Two more orbs, seek harder', { n: 2, dmg: .7, homing: 1.5 }]]] },
  bloom: { name: 'Bloom Herbal', verb: 'overgrew', color: 0x4fdc5a, blurb: 'Seeking thorns that heal the caster.',
    base: { dmg: 12, cd: .32, cost: 5, speed: 46, size: .28, life: 1.8, n: 1, homing: 1.7, leech: .25 },
    evo: [
      [['Double Bud', 'Two thorns per cast', { n: 1, dmg: .65 }], ['Rich Soil', 'Heals much more', { leech: .3 }]],
      [['Poison Ivy', 'Thorns poison', { burn: 5 }], ['Spring Rush', 'Cast 30% faster', { cd: .7, cost: .75 }]],
      [['World Tree', 'Three more thorns', { n: 3, dmg: .7 }], ['Venus Trap', 'Thorns burst and slow', { splash: 3, slow: .4, dmg: 1.35 }]]] },
  // Special books: the only way to build. They do no damage and are only found on the island.
  wall: { name: 'Rampart Scroll', special: true, verb: 'walled in', color: 0xe0a100, blurb: 'Every cast raises a wall in front of you.',
    base: { build: 'wall', dmg: 0, cd: .6, cost: 22, speed: 1, size: .3, life: 1, n: 1, wide: 1, tough: 1, guard: 0, shove: 0, extra: 0 },
    evo: [
      [['Thick Cover', 'Walls are twice as strong', { tough: 2 }], ['Long Page', 'Walls are 60% wider', { wide: 1.6 }]],
      [['Quick Draft', 'Cast 35% faster for less mana', { cd: .65, cost: .7 }], ['Slam', 'New walls shove rivals away', { shove: 18 }]],
      [['Fortress', 'Walls on three sides at once', { extra: 1 }], ['Guardian', 'Each wall gives you 20 shield', { guard: 20 }]]] },
  stairs: { name: 'Stairway Saga', special: true, verb: 'climbed over', color: 0x12b5a2, blurb: 'Every cast raises a ramp to climb.',
    base: { build: 'ramp', dmg: 0, cd: .5, cost: 18, speed: 1, size: .3, life: 1, n: 1, wide: 1, tough: 1, guard: 0, shove: 0, extra: 0 },
    evo: [
      [['Oak Steps', 'Ramps are twice as strong', { tough: 2 }], ['Grand Stair', 'Ramps are 60% wider', { wide: 1.6 }]],
      [['Sprint Writer', 'Cast 35% faster for less mana', { cd: .65, cost: .7 }], ['Landslip', 'New ramps shove rivals away', { shove: 18 }]],
      [['Sky Stairs', 'Two flights at once', { extra: 1 }], ['High Ground', 'Each ramp gives you 20 shield', { guard: 20 }]]] },
};
const KINDS = Object.keys(BOOKS), SPECIAL = KINDS.filter(k => BOOKS[k].special), FIGHT = KINDS.filter(k => !BOOKS[k].special);

const ICONS = {
  wall: '<path d="M2 4h9v5H2zM13 4h9v5h-9zM2 11h4v5H2zM8 11h8v5H8zM18 11h4v5h-4zM2 18h9v4H2zM13 18h9v4h-9z"/>',
  stairs: '<path d="M2 22v-5h5v-5h5V7h5V2h5v20z"/>',
  arcane: '<path d="M12 1l2.600 8.400L23 12l-8.400 2.600L12 23l-2.600-8.400L1 12l8.400-2.600z"/>',
  ember: '<path d="M12 1c1 5 7 7 7 13a7 7 0 0 1-14 0c0-3 2-5 2.500-8 1.500 1 2.500 2 3 4C12 7.500 12.500 4 12 1z"/>',
  frost: '<g stroke="currentColor" stroke-width="2.600" stroke-linecap="round"><path d="M12 2v20M3.300 7l17.400 10M20.700 7L3.300 17"/></g>',
  storm: '<path d="M14 1L4 14h6l-2 9L20 9h-7z"/>',
  stone: '<path d="M2 19l3-10 7-5 7 5 3 10z"/>',
  void: '<path d="M12 2a10 10 0 1 0 10 10A8 8 0 0 1 12 2z"/>',
  bloom: '<path d="M21 3C9 3 3 8 3 16c0 2 .5 3 1 4 3-5 6-8 11-10-4 3-7 6-8.500 11C16 22 22 15 21 3z"/>',
};
const css = c => '#' + c.toString(16).padStart(6, '0');
const icon = k => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICONS[k]}</svg>`;

const ROBES = [0x3d5bff, 0xe8334a, 0x12a87b, 0xf2a50c, 0x7a3fe0, 0x23252e];
const NAMES = 'Merla,Oswin,Thistle,Bramble,Quillon,Hexa,Pip,Nettle,Orrin,Sable,Wick,Juniper,Fennel,Mossy,Zephyr,Corvus,Tansy,Dorrin,Ravel,Inky,Folio,Vesper,Glim,Umber,Rook,Saffron,Tock,Yarrow,Basil,Lumen'.split(',');

const LEVELS = {
  calm: { err: .075, dmg: .45, react: 1.0 },
  normal: { err: .045, dmg: .7, react: .6 },
  wild: { err: .022, dmg: 1, react: .3 },
};
// wait, shrink (seconds), final radius, damage per second
const STORM = [[55, 28, 115, 1], [32, 24, 66, 3], [26, 20, 34, 5], [20, 18, 13, 8], [15, 16, .1, 14]];

// Books a player owns. Each tier is stronger than the last, and a forged copy also gains one perk.
const TIERS = [['Common', 0xc9d3e6], ['Rare', 0x3fb4ff], ['Epic', 0xc46bff], ['Legendary', 0xffb21f], ['Mythic', 0xff4f7b]];
const TIER_DMG = .1, FORGE_DEATH = .15, FORGE_WIN = .3, FORGE_CASTS = 5, CARRY = 2, SHELF = 40;
const PERKS = { keen: ['Keen', '+6% damage', { dmg: 1.06 }], swift: ['Swift', 'Casts 7% faster', { cd: .93 }], thrifty: ['Thrifty', '12% less mana', { cost: .88 }], far: ['Far-reaching', '15% more range', { life: 1.15 }] };
const EPITHETS = 'Whispering,Gilded,Moonlit,Crooked,Laughing,Forgotten,Royal,Midnight,Wandering,Singing,Stubborn,Velvet,Thundering,Secret,Lucky,Ancient'.split(',');

const makeBook = (kind, own) => ({ kind, stage: 0, pages: 0, uses: 0, mods: [], path: [], ch: [], stats: null, tier: own?.tier || 0, perks: own?.perks || [], name: own?.name || '', own: own?.id || 0 });
function grow(b, choice) { const [n, , m] = BOOKS[b.kind].evo[b.stage][choice]; b.mods.push(m); b.path.push(n); b.ch.push(choice); b.stage++; b.pages = 0; b.stats = null; return n; }
// compact form for the network
const packBook = b => [b.kind, b.ch, b.pages, b.uses, b.tier, b.perks, b.name];
function unpackBook([kind, ch, pages, uses, tier, perks, name]) { const b = makeBook(kind, { tier, perks, name }); for (const c of ch) grow(b, c); b.pages = pages; b.uses = uses; return b; }
function stats(b) {
  if (b.stats) return b.stats;
  const s = Object.assign({ splash: 0, burn: 0, slow: 0, homing: 0, leech: 0, pierce: 0, chain: 0, knock: 0, scatter: 0 }, BOOKS[b.kind].base);
  for (const m of b.mods) for (const k in m) s[k] = MUL.has(k) ? s[k] * m[k] : s[k] + m[k];
  s.dmg *= 1 + b.tier * TIER_DMG; for (const p of b.perks) for (const k in PERKS[p][2]) s[k] *= PERKS[p][2][k];
  if (s.beam) s.beam *= s.life;
  return b.stats = s;
}
const power = b => 1 + Math.min(.5, b.uses * .005);        // every cast makes the book a little stronger
const canEvolve = b => !!b && b.stage < 3 && b.pages >= PAGES[b.stage];
const title = b => b.path.length ? b.path[b.path.length - 1] : b.name ? b.name + ' ' + BOOKS[b.kind].name : BOOKS[b.kind].name;
