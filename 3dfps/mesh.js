// Turns the things of a map into triangles, one list for each material. No
// three.js in here, because tools/bake.mjs needs the same corners in the same
// order to work out the light on each.

const PART = 2.2
const HOLD = { crate: 1, vent: 1, screen: 1, glow: 1, dark: 1 }
const linear = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4
const inks = {}
export const ink = c => inks[c] ??= [1, 3, 5].map(i => linear(parseInt(c.slice(i, i + 2), 16) / 255))

class Heap {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; this.mid = [] }
  get n() { return this.pos.length / 3 }
  // mid: a point inside the face, that the light is measured closer to.
  corner(x, y, z, nx, ny, nz, u, v, c, mx, my, mz) {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(u, v); this.col.push(...c); this.mid.push(mx, my, mz)
    return this.n - 1
  }
}

// A flat piece at o with sides a and b, divided so that light can change on it.
function sheet(h, o, a, b, n, c, uv, part = PART) {
  const la = Math.hypot(...a), lb = Math.hypot(...b)
  if (la < 1e-4 || lb < 1e-4) return
  const p = Math.max(1, Math.round(la / part)), q = Math.max(1, Math.round(lb / part)), at = h.n
  const mid = [0, 1, 2].map(i => o[i] + a[i] / 2 + b[i] / 2)
  for (let j = 0; j <= q; j++) for (let i = 0; i <= p; i++) {
    const s = i / p, t = j / q, x = o[0] + a[0] * s + b[0] * t, y = o[1] + a[1] * s + b[1] * t, z = o[2] + a[2] * s + b[2] * t
    const [u, v] = uv(x, y, z, s, t)
    h.corner(x, y, z, ...n, u, v, c, ...mid)
  }
  for (let j = 0; j < q; j++) for (let i = 0; i < p; i++) {
    const k = at + j * (p + 1) + i
    h.idx.push(k, k + 1, k + p + 2, k, k + p + 2, k + p + 1)
  }
}

function box(h, b, c, world) {
  const { x1, y1, z1, x2, y2, z2 } = b, w = x2 - x1, t = y2 - y1, d = z2 - z1, own = HOLD[b.m]
  const side = own ? (x, y, z, s, q) => [s, q] : null
  // What no one can see is left out: faces against, or in, something solid.
  const hidden = (x, y, z) => world && covered(world, b, x, y, z)
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, mz = (z1 + z2) / 2, e = .02
  const all = (list) => list.every(p => hidden(...p))
  const four = (f) => all([[.02, .02], [.98, .02], [.02, .98], [.98, .98], [.5, .5]].map(([p, q]) => f(p, q)))
  if (!four((p, q) => [x1 + w * p, y2 + e, z1 + d * q])) sheet(h, [x1, y2, z2], [w, 0, 0], [0, 0, -d], [0, 1, 0], c, side || ((x, y, z) => [x, -z]))
  if (!four((p, q) => [x1 + w * p, y1 - e, z1 + d * q])) sheet(h, [x1, y1, z1], [w, 0, 0], [0, 0, d], [0, -1, 0], c, side || ((x, y, z) => [x, z]))
  if (!four((p, q) => [x1 + w * p, y1 + t * q, z2 + e])) sheet(h, [x1, y1, z2], [w, 0, 0], [0, t, 0], [0, 0, 1], c, side || ((x, y) => [x, y]))
  if (!four((p, q) => [x1 + w * p, y1 + t * q, z1 - e])) sheet(h, [x2, y1, z1], [-w, 0, 0], [0, t, 0], [0, 0, -1], c, side || ((x, y) => [-x, y]))
  if (!four((p, q) => [x2 + e, y1 + t * p, z1 + d * q])) sheet(h, [x2, y1, z2], [0, 0, -d], [0, t, 0], [1, 0, 0], c, side || ((x, y, z) => [-z, y]))
  if (!four((p, q) => [x1 - e, y1 + t * p, z1 + d * q])) sheet(h, [x1, y1, z1], [0, 0, d], [0, t, 0], [-1, 0, 0], c, side || ((x, y, z) => [z, y]))
}
const covered = (world, self, x, y, z) => world.touch(x - .001, y - .001, z - .001, x + .001, y + .001, z + .001, b => b !== self && !b.thin && b.m)

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l) }

function frame(d) {
  const s = unit(cross(d, Math.abs(d[1]) > .95 ? [1, 0, 0] : [0, 1, 0]))
  return [s, cross(s, d)]
}

function beam(h, b, c) {
  const d = sub(b.b, b.a), len = Math.hypot(...d), u = unit(d), [s, t] = frame(u), w = b.w / 2, k = b.h / 2
  const at = (p, q) => [0, 1, 2].map(i => b.a[i] + s[i] * w * p + t[i] * k * q), to = [0, 1, 2].map(i => u[i] * len)
  for (const [p, q, r, v, n] of [[1, -1, 1, 1, s], [-1, 1, -1, -1, s.map(v => -v)], [1, 1, -1, 1, t], [-1, -1, 1, -1, t.map(v => -v)]]) {
    const o = at(p, q)
    sheet(h, o, to, sub(at(r, v), o), n, c, (x, y, z, i, j) => [i * len, j * .2], 5)
  }
}

function tube(h, b, c) {
  const d = sub(b.b, b.a), len = Math.hypot(...d), u = unit(d), [s, t] = frame(u), n = b.sides, rows = Math.max(1, Math.min(8, Math.round(len / 3)))
  const at = h.n, slope = (b.r - b.r2) / (len || 1)
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) {
    const a = i / n * Math.PI * 2, p = Math.cos(a), q = Math.sin(a), k = j / rows, r = b.r + (b.r2 - b.r) * k
    const e = [0, 1, 2].map(m => s[m] * p + t[m] * q), o = [0, 1, 2].map(m => b.a[m] + d[m] * k)
    h.corner(o[0] + e[0] * r, o[1] + e[1] * r, o[2] + e[2] * r, ...unit(e.map((v, m) => v + u[m] * slope)), i / n * Math.max(1, Math.round(b.r * 6.28)), k * len, c, o[0] + e[0] * r, o[1] + e[1] * r, o[2] + e[2] * r)
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const k = at + j * (n + 1) + i; h.idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2) }
  if (b.cap) for (const [o, r, w] of [[b.a, b.r, -1], [b.b, b.r2, 1]]) {
    if (r < .03) continue
    const m = h.corner(...o, ...u.map(v => v * w), .5, .5, c, ...o)
    for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI * 2, p = Math.cos(a) * r, q = Math.sin(a) * r
      h.corner(o[0] + s[0] * p + t[0] * q, o[1] + s[1] * p + t[1] * q, o[2] + s[2] * p + t[2] * q, ...u.map(v => v * w), .5 + p, .5 + q, c, ...o)
      if (i) w > 0 ? h.idx.push(m, m + i + 1, m + i) : h.idx.push(m, m + i, m + i + 1)
    }
  }
}

// { material: { pos, nor, uv, col, idx, mid } }
export function shapes(map, world) {
  const out = {}
  for (const l of map.looks) {
    const h = out[l.m] ??= new Heap(), c = ink(l.c || '#ffffff')
    if (l.tube) tube(h, l, c)
    else if (l.beam) beam(h, l, c)
    else box(h, l, c, world)
  }
  return out
}
// Says whether baked light belongs to this shape.
export const print = s => { let v = 7; for (const k of Object.keys(s).sort()) { const p = s[k].pos; v = Math.imul(v, 31) + p.length | 0; for (let i = 0; i < p.length; i += 17) v = Math.imul(v, 33) + Math.round(p[i] * 50) | 0 } return v }
