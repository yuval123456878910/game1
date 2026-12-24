'use strict';
// Island: height field, colliders, scenery. Nothing here knows about mages.
const SERVER = typeof document === 'undefined';      // the game server runs these files without a page
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);
const pick = a => a[Math.random() * a.length | 0];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (a, b, v) => { v = clamp((v - a) / (b - a), 0, 1); return v * v * (3 - 2 * v); };
const lerp = (a, b, t) => a + (b - a) * t;
let seedN = 7;
const srnd = (a = 0, b = 1) => { seedN = (seedN * 16807) % 2147483647; return a + (seedN / 2147483647) * (b - a); };

const HALF = 200, CELL = 2.5, GN = HALF * 2 / CELL;
const POIS = [
  { name: 'Spine Tower', x: 0, z: -5, r: 30, h: 7, grass: 0x7cc342 },
  { name: 'Inkwell Village', x: -92, z: -58, r: 34, h: 4.5, grass: 0x5dbb4a },
  { name: 'Crystal Quarry', x: 88, z: -72, r: 28, h: 9, grass: 0x4fc3a1 },
  { name: 'Toadstool Wood', x: -96, z: 58, r: 32, h: 5, grass: 0xb06ad0 },
  { name: 'Candle Keep', x: 104, z: 40, r: 32, h: 8, grass: 0xe5b53a },
  { name: 'Rune Henge', x: 4, z: -122, r: 24, h: 6, grass: 0x8fcf3c },
  { name: 'Paper Harbour', x: 8, z: 112, r: 30, h: 3, grass: 0xf0c64e },
];

// ---- height field
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), u = smooth(0, 1, x - i), v = smooth(0, 1, z - j);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
const H = new Float32Array((GN + 1) * (GN + 1));
for (let j = 0; j <= GN; j++) for (let i = 0; i <= GN; i++) {
  const x = i * CELL - HALF, z = j * CELL - HALF;
  const r = Math.hypot(x, z) / 168 + (noise(x / 34 + 9, z / 34) - .5) * .16;
  let h = 2.5 + noise(x / 42, z / 42) * 11 + noise(x / 15, z / 15) * 2.5;
  for (const p of POIS) h = lerp(h, p.h, 1 - smooth(p.r * .75, p.r * 1.35, Math.hypot(x - p.x, z - p.z)));
  H[j * (GN + 1) + i] = lerp(h, -4, smooth(.8, 1.04, r));
}
function heightAt(x, z) {
  const gx = clamp((x + HALF) / CELL, 0, GN - .001), gz = clamp((z + HALF) / CELL, 0, GN - .001);
  const i = gx | 0, j = gz | 0, u = gx - i, v = gz - j, k = j * (GN + 1) + i;
  const a = H[k], b = H[k + 1], c = H[k + GN + 1], d = H[k + GN + 2];
  return u + v < 1 ? a + u * (b - a) + v * (c - a) : d + (1 - u) * (c - d) + (1 - v) * (b - d);
}

// ---- colliders in a hash grid
const HC = 8, HW = 64, cells = Array.from({ length: HW * HW }, () => []);
const cellI = v => clamp(Math.floor(v / HC) + HW / 2, 0, HW - 1);
function eachCell(c, f) {
  for (let j = cellI(c.z0 - 1); j <= cellI(c.z1 + 1); j++) for (let i = cellI(c.x0 - 1); i <= cellI(c.x1 + 1); i++) f(cells[j * HW + i]);
}
const addCol = c => { eachCell(c, l => l.push(c)); return c; };
const removeCol = c => eachCell(c, l => { const i = l.indexOf(c); if (i >= 0) l.splice(i, 1); });
const near = (x, z) => cells[cellI(z) * HW + cellI(x)];
const box = (x, z, w, d, y0, y1, more) => addCol({ t: 'box', x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0, y1, ...more });
const cyl = (x, z, r, y0, y1) => addCol({ t: 'cyl', x, z, r, x0: x - r, x1: x + r, z0: z - r, z1: z + r, y0, y1 });
// ramp: rises along dir (0:+x 1:-x 2:+z 3:-z)
function rampY(c, x, z) {
  const u = clamp((x - c.x0) / (c.x1 - c.x0), 0, 1), v = clamp((z - c.z0) / (c.z1 - c.z0), 0, 1);
  return lerp(c.y0, c.y1, [u, 1 - u, v, 1 - v][c.dir]);
}
const over = (c, x, z) => c.t === 'cyl' ? (x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r : x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1;
function solidAt(x, y, z) {
  for (const c of near(x, z)) {
    if (!over(c, x, z)) continue;
    if (c.t === 'ramp') { const h = rampY(c, x, z); if (y < h && y > h - .5) return c; }
    else if (y > c.y0 && y < c.y1) return c;
  }
  return null;
}
function groundAt(x, z, y) {
  let g = heightAt(x, z);
  for (const c of near(x, z)) if (over(c, x, z)) {
    const t = c.t === 'ramp' ? rampY(c, x, z) : c.y1;
    if (t > g && t <= y + .65) g = t;
  }
  return Math.max(g, -.8);
}
// distance travelled before hitting scenery
function trace(x, y, z, dx, dy, dz, max, step = .45) {
  for (let d = step; d < max; d += step) {
    const px = x + dx * d, py = y + dy * d, pz = z + dz * d;
    if (py < heightAt(px, pz) || solidAt(px, py, pz)) return d;
  }
  return max;
}
function pushOut(e, r) {
  for (const c of near(e.x, e.z)) {
    if (c.t === 'ramp' || e.y > c.y1 - .6 || e.y + 1.7 < c.y0) continue;
    if (c.t === 'cyl') {
      const dx = e.x - c.x, dz = e.z - c.z, d = Math.hypot(dx, dz) || .01, m = c.r + r;
      if (d < m) { e.x = c.x + dx / d * m; e.z = c.z + dz / d * m; }
    } else {
      const nx = clamp(e.x, c.x0, c.x1), nz = clamp(e.z, c.z0, c.z1), dx = e.x - nx, dz = e.z - nz, d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d > .001) { e.x = nx + dx / d * r; e.z = nz + dz / d * r; continue; }
      const o = [e.x - c.x0, c.x1 - e.x, e.z - c.z0, c.z1 - e.z], k = o.indexOf(Math.min(...o));
      if (k === 0) e.x = c.x0 - r; else if (k === 1) e.x = c.x1 + r; else if (k === 2) e.z = c.z0 - r; else e.z = c.z1 + r;
    }
  }
}

// ---- merged, vertex-coloured, flat-shaded geometry
const G = {
  box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(1, 1, 1, 9), cone: new THREE.ConeGeometry(1, 1, 8),
  ball: new THREE.IcosahedronGeometry(1, 1), rock: new THREE.IcosahedronGeometry(1, 0), pyr: new THREE.ConeGeometry(.7072, 1, 4).rotateY(Math.PI / 4),
  dome: new THREE.SphereGeometry(1, 12, 5, 0, 6.2832, 0, 1.5708), gem: new THREE.CylinderGeometry(.12, 1, 1, 6), fine: new THREE.SphereGeometry(1, 14, 10),
  taper: new THREE.CylinderGeometry(.55, 1, 1, 12), torus: new THREE.TorusGeometry(1, .12, 6, 28),
};
const flat = new THREE.MeshLambertMaterial({ vertexColors: true });
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _c = new THREE.Color();
class Build {
  constructor() { this.p = []; this.c = []; }
  add(g, color, x, y, z, sx = 1, sy = sx, sz = sx, ry = 0, rx = 0, rz = 0) {
    if (SERVER) return this;
    const n = g.index ? g.toNonIndexed() : g.clone();
    n.applyMatrix4(_m.compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
    _c.set(color);
    const a = n.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) { this.p.push(a[i], a[i + 1], a[i + 2]); this.c.push(_c.r, _c.g, _c.b); }
    return this;
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals();
    return g;
  }
  mesh(mat = flat, shadow = true) { const m = new THREE.Mesh(this.geo(), mat); m.castShadow = m.receiveShadow = shadow; return m; }
}

const chestSpots = [], mapCanvas = SERVER ? null : document.createElement('canvas');
let water, stormMesh, clouds;

function buildWorld(scene) {
  if (!SERVER) buildLook(scene);
  buildPlaces(scene);
}
function buildLook(scene) {
  // terrain
  const pos = [], col = [], c = new THREE.Color(), t = new THREE.Color(), img = [];
  const sand = new THREE.Color(0xf7dc9b), rock = new THREE.Color(0x9a8f9e), deep = new THREE.Color(0xd8c58c);
  const grass = POIS.map(p => new THREE.Color(p.grass));
  const tint = (x, z, h, slope) => {
    let w = 0; c.setRGB(0, 0, 0);
    POIS.forEach((p, i) => { const k = 1 / ((x - p.x) ** 2 + (z - p.z) ** 2 + 300) ** 1.6; w += k; c.r += grass[i].r * k; c.g += grass[i].g * k; c.b += grass[i].b * k; });
    c.multiplyScalar((.88 + hash(x * 3.1, z * 1.7) * .16 + (noise(x / 12, z / 12) - .5) * .25) / w);
    if (slope > .62) c.lerp(rock, smooth(.62, .95, slope));
    if (h < 1.7) c.lerp(h < 0 ? deep : sand, smooth(1.7, 1.1, h));
    return c;
  };
  const at = (i, j) => [i * CELL - HALF, H[j * (GN + 1) + i], j * CELL - HALF];
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
    const a = at(i, j), b = at(i + 1, j), d = at(i, j + 1), e = at(i + 1, j + 1);
    for (const tri of [[a, d, b], [b, d, e]]) {
      const hs = tri.map(v => v[1]), mx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, mz = (tri[0][2] + tri[1][2] + tri[2][2]) / 3;
      tint(mx, mz, (hs[0] + hs[1] + hs[2]) / 3, (Math.max(...hs) - Math.min(...hs)) / CELL);
      for (const v of tri) { pos.push(...v); col.push(c.r, c.g, c.b); }
    }
    img.push(a[1] < 0 ? 0x24a5cf : t.copy(c).getHex());
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const land = new THREE.Mesh(g, flat); land.receiveShadow = true; scene.add(land);
  mapCanvas.width = mapCanvas.height = GN;
  const mc = mapCanvas.getContext('2d'), id = mc.createImageData(GN, GN);
  img.forEach((v, i) => id.data.set([v >> 16, v >> 8 & 255, v & 255, 255], i * 4));
  mc.putImageData(id, 0, 0);

  water = new THREE.Mesh(new THREE.CircleGeometry(900, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x19a3d6, transparent: true, opacity: .8 }));
  water.position.y = -.1; scene.add(water);

  // sky and clouds
  const sky = new THREE.Mesh(new THREE.SphereGeometry(850, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying float h;void main(){h=normalize(position).y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying float h;void main(){vec3 a=vec3(1.,.86,.7),b=vec3(.45,.8,.97),c=vec3(.13,.42,.86);float t=max(h,0.);gl_FragColor=vec4(mix(mix(a,b,smoothstep(0.,.16,t)),c,smoothstep(.12,.7,t)),1.);}' }));
  scene.add(sky);
  const cb = new Build();
  for (let i = 0; i < 26; i++) {
    const a = srnd(0, 6.28), r = srnd(90, 420), x = Math.cos(a) * r, z = Math.sin(a) * r, y = srnd(105, 150);
    for (let k = 0; k < 5; k++) cb.add(G.ball, 0xffffff, x + srnd(-14, 14), y + srnd(-2, 2), z + srnd(-7, 7), srnd(6, 11), srnd(3, 6), srnd(5, 9));
  }
  clouds = cb.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x8fb4d6, emissiveIntensity: .5, fog: false }), false); scene.add(clouds);

  stormMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 170, 96, 1, true), new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide, depthWrite: false, uniforms: { t: { value: 0 }, r: { value: 1 } },
    vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float t,r;varying vec3 p;void main(){float a=atan(p.z,p.x)*max(floor(r*.35),6.);
      float w=sin(a+p.y*.12-t*1.3)+sin(a*2.+p.y*.21+t*2.1)*.6+sin(p.y*.5-t*3.+a)*.3;
      float e=smoothstep(.9,1.5,w);float f=smoothstep(85.,20.,p.y);
      gl_FragColor=vec4(mix(vec3(.36,.1,.75),vec3(1.,.55,.95),e),(.3+.35*e)*f);}` }));
  stormMesh.renderOrder = 5; scene.add(stormMesh);

}
function buildPlaces(scene) {
  seedN = 4242;         // same island in every browser and on the server
  const taken = [], put = f => { const b = new Build(); f(b); if (!SERVER) scene.add(b.mesh()); };
  const chest = (x, z, y) => chestSpots.push([x, z, y]);
  const house = (b, x, z, y, wall, roof, dir) => {
    const w = 9.5, h = 4, s = w / 2;
    b.add(G.box, 0xc9a27a, x, y - .9, z, w + .6, 2, w + .6); box(x, z, w + .6, w + .6, y - 2, y + .1);
    [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(([sx, sz], i) => {
      const px = x + sx * s, pz = z + sz * s, along = sz !== 0;
      const seg = (o, l, y0, y1) => {
        const cx = px + (along ? o : 0), cz = pz + (along ? 0 : o), ww = along ? l : .4, dd = along ? .4 : l;
        b.add(G.box, wall, cx, y + (y0 + y1) / 2, cz, ww, y1 - y0, dd); box(cx, cz, ww, dd, y + y0, y + y1);
      };
      if (i === dir || i === (dir ^ 1)) { seg(-3.15, 3.4, 0, h); seg(3.15, 3.4, 0, h); seg(0, 2.9, 3, h); }
      else { seg(0, w + .4, 0, 1.2); seg(-3.4, 3, 1.2, 2.8); seg(3.4, 3, 1.2, 2.8); seg(0, w + .4, 2.8, h); b.add(G.box, 0x5a3a2a, px, y + 1.2, pz, along ? 4 : .7, .2, along ? .7 : 4); }
    });
    for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.add(G.box, 0x5a3a2a, x + i * s, y + h / 2, z + j * s, .7, h, .7);
    b.add(G.pyr, roof, x, y + h + 2.6, z, w + 2.4, 5.2, w + 2.4);
    for (let k = 0; k < 4; k++) box(x, z, (w + 2.2) * (1 - k * .24), (w + 2.2) * (1 - k * .24), y + h + k * 1.25, y + h + .5 + k * 1.25);
    b.add(G.box, 0x7b6a75, x + 2.6, y + h + 3, z + 2, 1, 4, 1); b.add(G.ball, 0xffd45a, x + 0, y + h + 5.4, z, .4);
    chest(x + 2.6 * srnd(-1, 1), z + 2.6 * srnd(-1, 1), y + .1);
  };
  const giantBook = (b, x, z, y, w, h, d, c) => {
    b.add(G.box, c, x, y + .25, z, w, .5, d).add(G.box, c, x, y + h - .25, z, w, .5, d).add(G.box, 0xfff3d6, x + .3, y + h / 2, z, w - 1, h - 1, d - 1)
      .add(G.box, c, x - w / 2 + .3, y + h / 2, z, .6, h, d).add(G.box, 0xffd45a, x - w / 2, y + h / 2, z, .3, h * .5, d * .6)
      .add(G.box, 0xffd45a, x, y + h + .02, z, w * .5, .08, d * .5);
    for (let k = 1; k < 4; k++) b.add(G.box, 0xdcc9a0, x + .32, y + h * k / 4, z, w - .95, .07, d - .95);
    box(x, z, w, d, y, y + h);
  };

  let P = POIS[0]; taken.push(P);
  put(b => {
    let y = P.h - .2;
    [[17, 4.2, 22, 0xd9304f, 0, 0], [20, 3.6, 14, 0x2f5fe0, 1, -1], [13, 4.4, 17, 0x18a374, -1, 1], [15, 3.4, 11, 0xf09a1a, .5, 0], [9, 3.8, 12, 0x7a45d8, 0, .5]]
      .forEach(([w, h, d, c, ox, oz]) => { giantBook(b, P.x + ox, P.z + oz, y, w, h, d, c); y += h; });
    chest(P.x, P.z, y); chest(P.x + 2.5, P.z + 3, y);
    b.add(G.torus, 0xffd45a, P.x, y + 7, P.z, 3.4, 3.4, 3.4).add(G.rock, 0x5ff0ff, P.x, y + 7, P.z, 1.8, 2.6, 1.8);
    // staircase of fallen books
    [[-15, 9, 1.6], [-17, 4, 3], [-15, -2, 4]].forEach(([x, z, h], i) => giantBook(b, P.x + x, P.z + z, P.h - .2, 6, h, 5, [0x18a374, 0xf09a1a, 0x2f5fe0][i]));
    giantBook(b, P.x + 19, P.z + 12, P.h - .2, 7, 2, 9, 0x7a45d8); giantBook(b, P.x + 18, P.z - 15, P.h - .2, 9, 1.7, 6, 0xd9304f);
    chest(P.x + 14, P.z + 2, P.h); chest(P.x - 12, P.z - 13, P.h);
  });
  P = POIS[1]; taken.push(P);
  put(b => {
    [[-17, -14, 0xfff0d9, 0x2a4bd0, 0], [2, -19, 0xffd9c4, 0xc7354c, 2], [19, -8, 0xe9e0ff, 0x6a3cc8, 0], [-18, 9, 0xfff0d9, 0xd97a1c, 2], [14, 15, 0xd9f3e6, 0x178a78, 0]].forEach(([x, z, w, r, d]) => house(b, P.x + x, P.z + z, P.h, w, r, d));
    // the inkwell and its quill
    b.add(G.cyl, 0x27306e, P.x, P.h + 1.4, P.z, 3.4, 3.2, 3.4).add(G.cyl, 0x3a48a8, P.x, P.h + 3.2, P.z, 2.4, .8, 2.4).add(G.cyl, 0x0d1030, P.x, P.h + 3.65, P.z, 2, .1, 2)
      .add(G.cone, 0xffffff, P.x + 1.6, P.h + 8, P.z, 1, 10, .3, 0, 0, -.3).add(G.cyl, 0xffd45a, P.x + .3, P.h + 4, P.z, .15, 3, .15, 0, 0, -.3);
    cyl(P.x, P.z, 3.4, P.h - 1, P.h + 3.6); chest(P.x + 5, P.z + 3, P.h);
  });
  P = POIS[2]; taken.push(P);
  put(b => {
    for (let i = 0; i < 20; i++) {
      const a = i * 2.4, r = 5 + i * 1.15, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r, y = heightAt(x, z), s = srnd(1, 2.3), h = srnd(4, 11), c = [0x39e6e0, 0xff6fd0, 0x7f8cff][i % 3];
      b.add(G.gem, c, x, y + h / 2 - .6, z, s, h, s, a, srnd(-.14, .14), srnd(-.14, .14)); cyl(x, z, s * .85, y - 2, y + h * .8);
      b.add(G.gem, c, x + s, y + h * .18, z + s * .5, s * .5, h * .45, s * .5, 0, .2, -.45);
      if (i % 5 === 1) chest(x + 3, z + 1, heightAt(x + 3, z + 1));
    }
    b.add(G.gem, 0xfff2a8, P.x, P.h + 9, P.z, 3, 20, 3); cyl(P.x, P.z, 2.6, P.h - 2, P.h + 15);
  });
  P = POIS[3]; taken.push(P);
  put(b => {
    for (let i = 0; i < 17; i++) {
      const a = i * 2.39996, r = 3 + Math.sqrt(i) * 7, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r, y = heightAt(x, z), s = i % 3 ? srnd(2.2, 3.4) : srnd(4, 5.5), h = i % 3 ? srnd(3, 5) : srnd(7, 11), c = [0xff4a5e, 0xff8f2e, 0x35c7d8][i % 3];
      b.add(G.taper, 0xfff1dd, x, y + h / 2 - .4, z, s * .3, h + .8, s * .3).add(G.dome, c, x, y + h - .3, z, s, s * .75, s).add(G.cyl, 0xffd9c0, x, y + h - .35, z, s * .94, .2, s * .94);
      for (let k = 0; k < 6; k++) { const q = k * 1.05 + i; b.add(G.ball, 0xffffff, x + Math.cos(q) * s * .72, y + h - .3 + s * .5, z + Math.sin(q) * s * .72, s * .13, s * .07, s * .13); }
      cyl(x, z, s * .28, y - 1, y + h); cyl(x, z, s * .8, y + h - .4, y + h + s * .4);
      if (i % 4 === 0) chest(x + 2.4, z + 2.4, heightAt(x + 2.4, z + 2.4));
    }
  });
  P = POIS[4]; taken.push(P);
  put(b => {
    const S = 0xd8cfe0, wall = (x, z, w, d, h) => {
      b.add(G.box, S, P.x + x, P.h + h / 2 - .5, P.z + z, w, h + 1, d); box(P.x + x, P.z + z, w, d, P.h - 1, P.h + h);
      const n = Math.max(w, d) / 2.4 | 0; for (let k = 0; k < n; k++) { const o = (k - (n - 1) / 2) * 2.4; b.add(G.box, 0xb9acc6, P.x + x + (w > d ? o : 0), P.h + h + .4, P.z + z + (w > d ? 0 : o), 1.1, .8, 1.1); }
    };
    wall(-12, -18, 14, 1.4, 5); wall(12, -18, 14, 1.4, 5); wall(-18, 0, 1.4, 34, 5); wall(18, -10, 1.4, 14, 5); wall(18, 11, 1.4, 12, 3); wall(-11, 18, 14, 1.4, 3); wall(12, 18, 12, 1.4, 5);
    for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const x = P.x + i * 18, z = P.z + j * 18, h = 11 + i * 1.5 + j;
      b.add(G.cyl, 0xfff4e2, x, P.h + h / 2 - .5, z, 2.6, h + 1, 2.6).add(G.cyl, 0xffe4bd, x, P.h + h, z, 2.9, .7, 2.9).add(G.cone, 0xff8a1e, x, P.h + h + 2.6, z, 1, 3.6, 1).add(G.cone, 0xffe25e, x, P.h + h + 2, z, .7, 2.4, .7);
      for (let k = 0; k < 5; k++) b.add(G.cyl, 0xffe4bd, x + Math.cos(k * 1.3) * 2.5, P.h + h - 1.4 - k * .35, z + Math.sin(k * 1.3) * 2.5, .4, 2.2 + k * .5, .4);
      cyl(x, z, 2.7, P.h - 1, P.h + h);
    }
    house(b, P.x, P.z, P.h, 0xf3e9ff, 0xc2334d, 2); chest(P.x - 14, P.z - 14, P.h); chest(P.x + 13, P.z + 13, P.h); chest(P.x - 13, P.z + 12, P.h);
  });
  P = POIS[5]; taken.push(P);
  put(b => {
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * 6.283, x = P.x + Math.cos(a) * 14, z = P.z + Math.sin(a) * 14, y = heightAt(x, z), h = 6 + (i % 3);
      b.add(G.box, 0x8c86a6, x, y + h / 2 - .5, z, 2.6, h + 1, 1.5, -a + 1.57).add(G.box, 0x5ff0ff, x - Math.cos(a) * .8, y + h * .55, z - Math.sin(a) * .8, .5, h * .4, .12, -a + 1.57); cyl(x, z, 1.35, y - 1, y + h);
      if (i % 2) { const q = a + .314; b.add(G.box, 0xa59fc0, P.x + Math.cos(q) * 13.4, y + 7.5, P.z + Math.sin(q) * 13.4, 9, 1.2, 1.8, -q + 1.57); }
    }
    b.add(G.cyl, 0x8c86a6, P.x, P.h + .2, P.z, 5, .8, 5).add(G.torus, 0x5ff0ff, P.x, P.h + .62, P.z, 3.6, 3.6, 1, 0, Math.PI / 2); cyl(P.x, P.z, 5, P.h - 1, P.h + .6);
    chest(P.x, P.z, P.h + .6); chest(P.x + 9, P.z + 4, P.h); chest(P.x - 8, P.z + 6, P.h);
  });
  P = POIS[6]; taken.push(P);
  put(b => {
    house(b, P.x - 14, P.z - 8, P.h, 0xffffff, 0x1d8fc4, 0); house(b, P.x + 14, P.z - 10, P.h, 0xffe9c9, 0xe2543c, 2);
    for (const s of [-1, 1]) {
      const x = P.x + s * 9; b.add(G.box, 0xa8713f, x, 1.6, P.z + 34, 4.5, .4, 44); box(x, P.z + 34, 4.5, 44, 1.2, 1.8);
      for (let k = 0; k < 6; k++) for (const q of [-2, 2]) b.add(G.cyl, 0x6b4326, x + q, 0, P.z + 15 + k * 8, .3, 5, .3);
      chest(x, P.z + 50, 1.8);
      // origami boat
      const bz = P.z + 42, bx = P.x + s * 18;
      b.add(G.pyr, 0xffffff, bx, 3.2, bz, 3, 6, 9).add(G.pyr, s > 0 ? 0xff8fa8 : 0x9fd8ff, bx, .6, bz, 6, 3.6, 16, 0, Math.PI); box(bx, bz, 4, 12, -1, 2.2);
    }
    chest(P.x, P.z + 2, P.h);
  });

  // ---- scattered trees, rocks, flowers, in quadrants so far ones are culled
  const quads = Array.from({ length: 9 }, () => new Build()), Q = (x, z) => quads[clamp((x + 200) / 134 | 0, 0, 2) + 3 * clamp((z + 200) / 134 | 0, 0, 2)];
  const leaf = [0x3fae4a, 0x2f9c5a, 0xffa63d, 0xff7f9e, 0x58c04a];
  for (let i = 0, n = 0; i < 2600 && n < 330; i++) {
    const x = srnd(-165, 165), z = srnd(-165, 165), y = heightAt(x, z);
    if (y < 2 || taken.some(p => Math.hypot(x - p.x, z - p.z) < p.r * .98)) continue;
    n++; const b = Q(x, z), s = srnd(.8, 1.35), k = n % 9;
    if (k < 3) {
      b.add(G.cyl, 0x7a5233, x, y + 1, z, .35 * s, 3, .35 * s);
      for (let l = 0; l < 3; l++) b.add(G.cone, l % 2 ? 0x2c9c62 : 0x23875a, x, y + (2.8 + l * 1.7) * s, z, (2.5 - l * .6) * s, 2.8 * s, (2.5 - l * .6) * s, l);
      cyl(x, z, .4 * s, y - 1, y + 5 * s);
    } else if (k < 6) {
      const c = leaf[srnd(0, 5) | 0];
      b.add(G.cyl, 0x8a5c3a, x, y + 1.4, z, .4 * s, 4, .4 * s).add(G.ball, c, x, y + 4.4 * s, z, 2.2 * s).add(G.ball, c, x + 1.2 * s, y + 3.7 * s, z + .6, 1.4 * s).add(G.ball, c, x - 1.1 * s, y + 3.9 * s, z - .5, 1.5 * s);
      cyl(x, z, .45 * s, y - 1, y + 4 * s);
    } else if (k === 6) { b.add(G.rock, 0xa39aae, x, y + .4 * s, z, 1.7 * s, 1.3 * s, 1.5 * s, n); cyl(x, z, 1.35 * s, y - 1, y + 1.3 * s); }
    else for (let f = 0; f < 6; f++) { const fx = x + srnd(-2, 2), fz = z + srnd(-2, 2), fy = heightAt(fx, fz); b.add(G.cone, 0x4aa83d, fx, fy + .2, fz, .16, .6, .16).add(G.rock, [0xffffff, 0xff6fae, 0xffd93b][f % 3], fx, fy + .55, fz, .2); }
    if (n % 26 === 0) chest(x + 2.5, z + 2.5, heightAt(x + 2.5, z + 2.5));
  }
  quads.forEach(q => q.p.length && scene.add(q.mesh()));
}
