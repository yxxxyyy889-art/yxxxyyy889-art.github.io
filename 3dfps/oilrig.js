// The first map. Two ends that are the same to walk but not to look at: the pump
// station in the west, the living quarters in the east. Between them the drill
// floor, with a container yard north of it, tanks south of it, and a catwalk
// under the deck. x goes east, z south, y up, all in meters.

const BLUE = '#3f6f94', RUST = '#a4553a', SAND = '#b9a98a', TEAL = '#3c7d78', WHITE = '#d6d8d4', GRAY = '#7f8a90', DARK = '#4a5258', YELLOW = '#d9a52a', GREEN = '#5e7a52', ORANGE = '#cf6a2a', RED = '#9c3b32'

class Build {
  constructor() {
    this.solids = []
    this.looks = []
    this.ladders = []
    this.rails = []
    this.lamps = []
    this.signs = []
  }

  // Solid, and seen unless m is missing. thin: bullets go through.
  box(x1, y1, z1, x2, y2, z2, m, c = '#ffffff', more) {
    const b = { x1: Math.min(x1, x2), y1: Math.min(y1, y2), z1: Math.min(z1, z2), x2: Math.max(x1, x2), y2: Math.max(y1, y2), z2: Math.max(z1, z2), m, c, ...more }
    this.solids.push(b)
    if (m) this.looks.push(b)
    return b
  }

  // Only seen.
  look(x1, y1, z1, x2, y2, z2, m, c = '#ffffff', more) {
    this.looks.push({ x1: Math.min(x1, x2), y1: Math.min(y1, y2), z1: Math.min(z1, z2), x2: Math.max(x1, x2), y2: Math.max(y1, y2), z2: Math.max(z1, z2), m, c, ...more })
  }

  // A round thing from one point to another. Upright ones and those along an
  // axis can be solid.
  tube(ax, ay, az, bx, by, bz, r, m, c = '#ffffff', { solid = false, sides = 10, cap = true, r2 = r } = {}) {
    this.looks.push({ tube: true, a: [ax, ay, az], b: [bx, by, bz], r, r2, m, c, sides, cap })
    if (!solid) return
    const lo = Math.min(ay, by), hi = Math.max(ay, by)
    if (ax === bx && az === bz) for (const [p, q] of r < .7 ? [[.88, .88]] : [[.95, .38], [.38, .95], [.74, .74]]) this.box(ax - r * p, lo, az - r * q, ax + r * p, hi, az + r * q)
    else for (const [p, q] of [[.93, .45], [.45, .93], [.74, .74]]) {
      if (az === bz) this.box(ax, ay - r * p, az - r * q, bx, ay + r * p, az + r * q)
      else this.box(ax - r * q, ay - r * p, az, ax + r * q, ay + r * p, bz)
    }
  }

  // A floor with holes in it, its top at y.
  slab(x1, z1, x2, z2, y, thick, m, c, holes = []) {
    let parts = [[x1, z1, x2, z2]]
    for (const [a, b, d, e] of holes) parts = parts.flatMap(([p, q, r, s]) => {
      if (a >= r || d <= p || b >= s || e <= q) return [[p, q, r, s]]
      const l = Math.max(a, p), n = Math.max(b, q), o = Math.min(d, r), u = Math.min(e, s)
      return [[p, q, r, n], [p, u, r, s], [p, n, l, u], [o, n, r, u]].filter(v => v[2] - v[0] > .001 && v[3] - v[1] > .001)
    })
    for (const [p, q, r, s] of parts) this.box(p, y - thick, q, r, y, s, m, c)
  }

  // A wall along x or z at a place across, with openings [from, to, low, high].
  wall(along, at, from, to, y1, y2, m, c, openings = [], thick = .3) {
    const put = (a, b, lo, hi, mat = m, more) => {
      if (b - a < .001 || hi - lo < .001) return
      if (along === 'x') this.box(a, lo, at - thick / 2, b, hi, at + thick / 2, mat, c, more)
      else this.box(at - thick / 2, lo, a, at + thick / 2, hi, b, mat, c, more)
    }
    const frame = (a, b, lo, hi) => {
      const t = thick / 2 + .05, w = .1
      const f = (p, q, r, s) => along === 'x' ? this.look(p, r, at - t, q, s, at + t, 'steel', DARK) : this.look(at - t, r, p, at + t, s, q, 'steel', DARK)
      f(a - w, a, lo, hi + w); f(b, b + w, lo, hi + w); f(a, b, hi, hi + w)
      if (lo > y1 + .1) f(a - w, b + w, lo - w, lo)
    }
    let x = from
    for (const [a, b, lo = 0, hi = 2.4] of openings.toSorted((p, q) => p[0] - q[0])) {
      put(x, a, y1, y2)
      put(a, b, y1, y1 + lo)
      put(a, b, y1 + hi, y2)
      frame(a, b, y1 + lo, y1 + hi)
      // Bullets and looks go through a window, people do not.
      if (lo > .5) put(a, b, y1 + lo, y1 + hi, null, { thin: true })
      x = b
    }
    put(x, to, y1, y2)
  }

  // dir: the way that goes up. (x, z) is the low end, in the middle of it.
  stairs(x, z, dir, y1, y2, wide = 2) {
    const n = Math.round((y2 - y1) / .25), rise = (y2 - y1) / n, run = .36, w = wide / 2
    const dx = dir === 'e' ? 1 : dir === 'w' ? -1 : 0, dz = dir === 's' ? 1 : dir === 'n' ? -1 : 0
    for (let i = 0; i < n; i++) {
      const a = i * run, b = a + run, top = y1 + rise * (i + 1), low = Math.max(y1, top - .32)
      this.box(x + dx * a - Math.abs(dz) * w, low, z + dz * a - Math.abs(dx) * w, x + dx * b + Math.abs(dz) * w, top, z + dz * b + Math.abs(dx) * w, 'grate', '#c9ced0', { step: true })
    }
    const len = n * run
    for (const s of [-1, 1]) {
      const px = x + Math.abs(dz) * s * (w + .04), pz = z + Math.abs(dx) * s * (w + .04)
      this.beam(px, y1 + .1, pz, px + dx * len, y2 - .05, pz + dz * len, .09, YELLOW, .3)
      this.beam(px, y1 + 1.05, pz, px + dx * len, y2 + 1, pz + dz * len, .05, YELLOW)
      for (let k = 0; k <= 3; k++) { const t = k / 3; this.beam(px + dx * len * t, y1 + (y2 - y1) * t, pz + dz * len * t, px + dx * len * t, y1 + (y2 - y1) * t + 1.02, pz + dz * len * t, .05, YELLOW) }
      // The sides are closed, so that nobody walks off by accident.
      for (let k = 0; k < 4; k++) {
        const a = len * k / 4, b = len * (k + 1) / 4, y = y1 + (y2 - y1) * (k + 1) / 4
        this.box(px + dx * a - .03, y - 1, pz + dz * a - .03, px + dx * b + .03, y + 1, pz + dz * b + .03, null, '', { thin: true })
      }
    }
    return [x + dx * len, z + dz * len]
  }

  beam(ax, ay, az, bx, by, bz, w, c = GRAY, h = w, m = 'paint') { this.looks.push({ beam: true, a: [ax, ay, az], b: [bx, by, bz], w, h, m, c }) }

  // A railing. Bullets go through, one can jump over it.
  rail(x1, z1, x2, z2, y, c = YELLOW) {
    const len = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.round(len / 2))
    this.box(Math.min(x1, x2) - .04, y, Math.min(z1, z2) - .04, Math.max(x1, x2) + .04, y + 1.05, Math.max(z1, z2) + .04, null, '', { thin: true, rail: true })
    for (const h of [.55, 1.05]) this.beam(x1, y + h, z1, x2, y + h, z2, .06, c)
    this.beam(x1, y + .08, z1, x2, y + .08, z2, .04, c, .16)
    for (let i = 0; i <= n; i++) { const x = x1 + (x2 - x1) * i / n, z = z1 + (z2 - z1) * i / n; this.beam(x, y, z, x, y + 1.05, z, .06, c) }
  }
  // All around, but for the gaps [side, from, to].
  fence(x1, z1, x2, z2, y, gaps = [], make = (...a) => this.rail(...a)) {
    for (const [s, a, b, at] of [['n', x1, x2, z1], ['s', x1, x2, z2], ['w', z1, z2, x1], ['e', z1, z2, x2]]) {
      let p = a
      const seg = (u, v) => { if (v - u > .05) s === 'n' || s === 's' ? make(u, at, v, at, y) : make(at, u, at, v, y) }
      for (const [, g, h] of gaps.filter(g => g[0] === s).sort((q, r) => q[1] - r[1])) { seg(p, g); p = h }
      seg(p, b)
    }
  }
  // A low wall that stops bullets.
  parapet(high, c) {
    return (x1, z1, x2, z2, y) => {
      const t = .14
      this.box(Math.min(x1, x2) - (x1 === x2 ? t : 0), y, Math.min(z1, z2) - (z1 === z2 ? t : 0), Math.max(x1, x2) + (x1 === x2 ? t : 0), y + high, Math.max(z1, z2) + (z1 === z2 ? t : 0), 'panel', c)
      this.look(Math.min(x1, x2) - t - .03, y + high, Math.min(z1, z2) - t - .03, Math.max(x1, x2) + t + .03, y + high + .06, Math.max(z1, z2) + t + .03, 'steel', DARK)
    }
  }

  // (x, z) is where one hangs, dir the way one looks while climbing.
  ladder(x, z, dir, y1, y2) {
    const dx = dir === 'e' ? 1 : dir === 'w' ? -1 : 0, dz = dir === 's' ? 1 : dir === 'n' ? -1 : 0
    this.ladders.push({ x, z, x1: x - .62, x2: x + .62, z1: z - .62, z2: z + .62, y1, y2, dx, dz })
    const px = x + dx * .42, pz = z + dz * .42
    // Something to lean on, or one would climb in under the floor above.
    this.box(px - Math.abs(dz) * .4 - Math.abs(dx) * .04, y1, pz - Math.abs(dx) * .4 - Math.abs(dz) * .04, px + Math.abs(dz) * .4 + Math.abs(dx) * .04, y2 - .02, pz + Math.abs(dx) * .4 + Math.abs(dz) * .04, null, '', { thin: true })
    for (const s of [-1, 1]) this.beam(px + dz * s * .28, y1, pz + dx * s * .28, px + dz * s * .28, y2 + 1, pz + dx * s * .28, .07, YELLOW)
    for (let y = y1 + .3; y < y2 + .1; y += .33) this.beam(px + dz * .28, y, pz + dx * .28, px - dz * .28, y, pz - dx * .28, .045, YELLOW)
  }

  lamp(x, y, z, bright = 1) {
    this.lamps.push({ x, y: y - .25, z, bright })
    this.look(x - .3, y - .1, z - .09, x + .3, y, z + .09, 'glow')
  }

  container(x, y, z, along, c, open = false) {
    const l = 3.05, w = 1.22, h = 2.6
    const [a, b] = along === 'x' ? [l, w] : [w, l]
    if (!open) this.box(x - a, y, z - b, x + a, y + h, z + b, 'corr', c, { up: along })
    else {
      this.box(x - a, y, z - b, x + a, y + .1, z + b, 'steel', DARK)
      this.box(x - a, y + h - .1, z - b, x + a, y + h, z + b, 'corr', c)
      for (const s of [-1, 1]) along === 'x' ? this.box(x - a, y + .1, z + s * (b - .05) - .05, x + a, y + h - .1, z + s * (b - .05) + .05, 'corr', c) : this.box(x + s * (a - .05) - .05, y + .1, z - b, x + s * (a - .05) + .05, y + h - .1, z + b, 'corr', c)
    }
    for (const p of [-1, 1]) for (const q of [-1, 1]) this.look(x + p * a - .08, y, z + q * b - .08, x + p * a + .08, y + h + .01, z + q * b + .08, 'steel', c)
    if (!open) for (const s of [-1, 1]) along === 'x' ? this.look(x + s * a, y + .15, z - .03, x + s * (a + .04), y + h - .15, z + .03, 'steel', DARK) : this.look(x - .03, y + .15, z + s * b, x + .03, y + h - .15, z + s * (b + .04), 'steel', DARK)
  }
  crate(x, y, z, s = 1.2, c = '#b08a5c') { this.box(x - s / 2, y, z - s / 2, x + s / 2, y + s, z + s / 2, 'crate', c) }
  barrel(x, y, z, c = BLUE) {
    this.tube(x, y, z, x, y + .95, z, .32, 'paint', c, { solid: true, sides: 12 })
    for (const h of [.3, .62]) this.tube(x, y + h, z, x, y + h + .04, z, .34, 'paint', c, { sides: 12 })
  }
  machine(x1, z1, x2, z2, y, h, c) {
    this.box(x1, y, z1, x2, y + h, z2, 'panel', c)
    this.look(x1 - .08, y, z1 - .08, x2 + .08, y + .18, z2 + .08, 'steel', DARK)
    this.look(x1 - .05, y + h - .12, z1 - .05, x2 + .05, y + h + .03, z2 + .05, 'steel', DARK)
    const along = x2 - x1 > z2 - z1, mx = (x1 + x2) / 2, mz = (z1 + z2) / 2, n = Math.max(1, Math.floor(Math.max(x2 - x1, z2 - z1) / 1.7))
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const t = (i + .5) / n
      if (along) { const x = x1 + (x2 - x1) * t; this.look(x - .5, y + h * .35, mz + s * ((z2 - z1) / 2 + .02) - .02, x + .5, y + h * .8, mz + s * ((z2 - z1) / 2 + .02) + .02, 'vent', GRAY) }
      else { const z = z1 + (z2 - z1) * t; this.look(mx + s * ((x2 - x1) / 2 + .02) - .02, y + h * .35, z - .5, mx + s * ((x2 - x1) / 2 + .02) + .02, y + h * .8, z + .5, 'vent', GRAY) }
    }
  }
  // Long pipes in a cradle, to hide behind.
  pipes(x, z, along, len, y = 0, c = RUST) {
    const l = len / 2, r = .3
    const put = (off, h) => along === 'x' ? this.tube(x - l, h, z + off, x + l, h, z + off, r, 'paint', c, { sides: 9 }) : this.tube(x + off, h, z - l, x + off, h, z + l, r, 'paint', c, { sides: 9 })
    for (const o of [-.6, 0, .6]) put(o, y + .42)
    for (const o of [-.3, .3]) put(o, y + .94)
    if (along === 'x') this.box(x - l, y, z - .9, x + l, y + .72, z + .9), this.box(x - l, y + .72, z - .6, x + l, y + 1.24, z + .6)
    else this.box(x - .9, y, z - l, x + .9, y + .72, z + l), this.box(x - .6, y + .72, z - l, x + .6, y + 1.24, z + l)
    for (const t of [-.35, .35]) along === 'x' ? this.look(x + t * len - .1, y, z - .98, x + t * len + .1, y + .14, z + .98, 'steel', DARK) : this.look(x - .98, y, z + t * len - .1, x + .98, y + .14, z + t * len + .1, 'steel', DARK)
    for (const t of [-.35, .35]) for (const s of [-1, 1]) along === 'x' ? this.look(x + t * len - .1, y, z + s * .95 - .05, x + t * len + .1, y + 1.1, z + s * .95 + .05, 'steel', DARK) : this.look(x + s * .95 - .05, y, z + t * len - .1, x + s * .95 + .05, y + 1.1, z + t * len + .1, 'steel', DARK)
  }
}

export function oilrig() {
  const b = new Build(), both = f => { f(-1); f(1) }

  // ---- the main deck, and what holds it
  const hatches = [[-30.2, 20, -24, 22.4], [24, 20, 30.2, 22.4], [-1.5, 5.2, 1.5, 11], [-2.6, -2.6, 2.6, 2.6]]
  b.slab(-54, -26, 54, 26, 0, .5, 'deck', '#ffffff', hatches)
  b.fence(-54, -26, 54, 26, 0, [['n', -30.5, -27.5], ['n', 27.5, 30.5]])
  b.fence(-2.6, -2.6, 2.6, 2.6, 0)
  for (const x of [-40, -14, 14, 40]) for (const z of [-16, 15.5]) {
    b.tube(x, -30, z, x, -.5, z, 2.1, 'paint', '#c98f2e', { sides: 14, cap: false })
    b.tube(x, -17, z, x, -13.5, z, 2.16, 'rust', '#8a5a44', { sides: 14, cap: false })
  }
  for (const z of [-16, 15.5]) for (const [p, q] of [[-40, -14], [-14, 14], [14, 40]]) {
    b.tube(p, -13, z, q, -3, z, .55, 'paint', '#a87a2c', { sides: 8, cap: false })
    b.tube(p, -3, z, q, -13, z, .55, 'paint', '#a87a2c', { sides: 8, cap: false })
  }
  for (const x of [-40, -14, 14, 40]) b.tube(x, -12, -16, x, -3, 15.5, .5, 'paint', '#a87a2c', { sides: 8, cap: false })
  for (let x = -50; x <= 50; x += 10) b.look(x - .25, -1.2, -25.8, x + .25, -.5, 25.8, 'steel', DARK)
  for (const z of [-25.5, 25.5]) b.look(-54, -1.3, z - .25, 54, -.5, z + .25, 'steel', YELLOW)

  // ---- the catwalk under it
  b.slab(-24.1, 19.4, 24.1, 23, -4, .25, 'grate', '#c9ced0')
  b.fence(-24.1, 19.4, 24.1, 23, -4, [['n', -1.5, 1.5], ['w', 20, 22.4], ['e', 20, 22.4]])
  b.stairs(-24.2, 21.2, 'w', -4, 0, 2.2)
  b.stairs(24.2, 21.2, 'e', -4, 0, 2.2)
  b.fence(-30.2, 20, -24, 22.4, 0, [['w', 20, 22.4]])
  b.fence(24, 20, 30.2, 22.4, 0, [['e', 20, 22.4]])
  b.slab(-1.5, 10.9, 1.5, 19.4, -4, .25, 'grate', '#c9ced0')
  b.rail(-1.5, 10.9, -1.5, 19.4, -4); b.rail(1.5, 10.9, 1.5, 19.4, -4)
  b.stairs(0, 11, 'n', -4, 0, 2.6)
  b.fence(-1.5, 5.2, 1.5, 11, 0, [['n', -1.5, 1.5]])
  both(s => {
    for (const x of [8, 20]) b.beam(s * x, -4, 19.6, s * x, -.5, 19.6, .15, DARK)
    for (const x of [8, 20]) b.beam(s * x, -4, 22.8, s * x, -.5, 22.8, .15, DARK)
    b.crate(s * 9, -4, 22.3, 1.1); b.crate(s * 17, -4, 20.1, 1.1, '#7d8f98'); b.barrel(s * 13, -4, 22.5, RED)
    b.lamp(s * 6, -.6, 21.2, .9); b.lamp(s * 18, -.6, 21.2, .9)
  })
  b.lamp(0, -.6, 15, .8)
  for (const z of [18.2, 18.6, 24]) b.tube(-50, -1.6, z, 50, -1.6, z, .16, 'paint', z === 24 ? RED : TEAL, { sides: 7 })

  // ---- the drill floor, with what is under it
  b.slab(-8, -8, 8, 8, 4, .4, 'plate', '#a9b0ae')
  b.fence(-8, -8, 8, 8, 4, [['w', -1.5, 1.5], ['e', -1.5, 1.5], ['n', -3.5, 1.5], ['s', -1.5, 3.5]])
  for (const x of [-7.6, 7.6]) for (const z of [-7.6, 7.6]) b.box(x - .4, 0, z - .4, x + .4, 3.6, z + .4, 'steel', YELLOW)
  both(s => b.wall('z', s * 7.85, -7.2, 7.2, 0, 3.6, 'panel', '#8a9a93', [[-6, -3.6], [3.6, 6], [-1.6, 1.6, 1.1, 2.2]]))
  b.wall('x', -7.85, -7.2, 7.2, 0, 3.6, 'panel', '#8a9a93', [[-1.6, 1.6]])
  b.wall('x', 7.85, -7.2, 7.2, 0, 3.6, 'panel', '#8a9a93', [[-4.4, 4.4, 0, 2.8]])
  b.machine(-6.6, -2, -5, 2, 0, 1.5, TEAL); b.machine(5, -2, 6.6, 2, 0, 1.5, TEAL)
  b.barrel(4.2, 0, -6.6, RED); b.barrel(4.9, 0, -6.4, RED); b.crate(-4.6, 0, -6.5); b.crate(5.2, 0, 6.6, 1); b.barrel(-6.8, 0, 6.9, YELLOW)
  both(s => { b.lamp(s * 4.4, 3.6, -4.4); b.lamp(s * 4.4, 3.6, 4.4) })
  b.tube(0, -20, 0, 0, 3.6, 0, .5, 'rust', '#8f6a52', { solid: true, sides: 12 })
  b.stairs(-9.3, -9.15, 'e', 0, 4, 2)
  b.slab(-3.54, -10.2, -1.5, -8, 4, .25, 'grate', '#c9ced0'); b.rail(-3.54, -10.2, -1.5, -10.2, 4)
  b.stairs(9.3, 9.15, 'w', 0, 4, 2)
  b.slab(1.5, 8, 3.54, 10.2, 4, .25, 'grate', '#c9ced0'); b.rail(-1.5, 10.2, 3.54, 10.2, 4)
  b.slab(-1.5, 8, 1.5, 10.2, 4, .25, 'grate', '#c9ced0'); b.rail(-1.5, 8, -1.5, 10.2, 4)

  // The derrick.
  b.box(-1, 4, -1, 1, 4.35, 1, 'steel', RED)
  b.tube(0, 4.35, 0, 0, 15, 0, .16, 'steel', GRAY, { solid: true, sides: 8 })
  b.box(-.5, 12, -.5, .5, 14.4, .5, 'paint', YELLOW)
  b.tube(0, 14.4, 0, 0, 34, 0, .05, 'steel', DARK, { sides: 5 })
  const leg = (y, s) => { const t = (y - 4) / 31, r = 6.3 - 4.6 * t; return [s[0] * r, y, s[1] * r] }
  const feet = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
  for (const f of feet) {
    b.box(f[0] * 6.3 - .28, 4, f[1] * 6.3 - .28, f[0] * 6.3 + .28, 7, f[1] * 6.3 + .28)
    b.beam(...leg(4, f), ...leg(35, f), .38, '#d8d3c8')
  }
  for (let i = 0; i < 8; i++) {
    const y1 = 4 + 31 * (1 - (1 - i / 8) ** 1.25), y2 = 4 + 31 * (1 - (1 - (i + 1) / 8) ** 1.25)
    feet.forEach((f, k) => {
      const g = feet[(k + 1) % 4]
      if (i) { b.beam(...leg(y1, f), ...leg(y2, g), .14, '#c9c4b8'); b.beam(...leg(y1, g), ...leg(y2, f), .14, '#c9c4b8') }
      b.beam(...leg(y2, f), ...leg(y2, g), .2, i % 2 ? '#c4473a' : '#d8d3c8')
    })
  }
  b.look(-2.2, 35, -2.2, 2.2, 35.4, 2.2, 'steel', DARK); b.look(-1, 35.4, -1, 1, 37, 1, 'paint', YELLOW)
  b.machine(3.4, -6, 6.4, -3.6, 4, 1.9, '#b4562f')
  b.tube(3.6, 6.3, -4.8, 6.2, 6.3, -4.8, .55, 'steel', GRAY, { sides: 12 })
  // The driller's cabin.
  b.wall('z', -6.9, 2.6, 6.9, 4, 6.6, 'panel', WHITE, [[3.4, 6.1, 1.1, 2]], .16)
  b.wall('x', 6.9, -6.9, -3, 4, 6.6, 'panel', WHITE, [[-6.2, -3.8, 1.1, 2]], .16)
  b.wall('z', -3, 2.6, 6.9, 4, 6.6, 'panel', WHITE, [[3.2, 4.6, 0, 2.15], [5.2, 6.4, 1.1, 2]], .16)
  b.wall('x', 2.6, -6.9, -3, 4, 6.6, 'panel', WHITE, [[-6.2, -3.8, 1.1, 2]], .16)
  b.slab(-7.1, 2.4, -2.8, 7.1, 6.75, .15, 'panel', WHITE)
  b.lamp(-5, 6.6, 4.8, .6)
  b.crate(4.6, 4, 5.4); b.crate(5.9, 4, 5.2, 1); b.pipes(-4.6, -5.4, 'x', 4.2, 4, '#7d868a')
  b.barrel(6.9, 4, 1.9, ORANGE)

  // ---- catwalks from roof to roof, and to the crane
  both(s => {
    const x1 = Math.min(s * 8, s * 26), x2 = Math.max(s * 8, s * 26)
    b.slab(x1, -1.5, x2, 1.5, 4, .25, 'grate', '#c9ced0')
    b.rail(x1, -1.5, x2, -1.5, 4); b.rail(x1, 1.5, x2, 1.5, 4)
    for (const z of [-1.3, 1.3]) b.box(s * 17 - .15, 0, z - .15, s * 17 + .15, 3.75, z + .15, 'steel', YELLOW)
    b.box(s * 14 - .5, 4, -1.4, s * 14 + .5, 5.1, -.5, 'crate', '#7d8f98')
    b.box(s * 20.5 - .5, 4, .5, s * 20.5 + .5, 5.1, 1.4, 'crate', '#7d8f98')
  })
  b.slab(-1.5, -16.5, 1.5, -8, 4, .25, 'grate', '#c9ced0')
  b.rail(-1.5, -16.5, -1.5, -10.2, 4); b.rail(1.5, -16.5, 1.5, -8, 4)
  b.slab(-3.5, -22.5, 3.5, -16.5, 4, .25, 'grate', '#c9ced0', [[-1.3, -20.3, 1.3, -17.7]])
  b.fence(-3.5, -22.5, 3.5, -16.5, 4, [['s', -1.5, 1.5], ['e', -20.6, -19.4]])
  b.tube(0, 0, -19, 0, 10.6, -19, 1.5, 'paint', YELLOW, { solid: true, sides: 16 })
  for (const x of [-3.2, 3.2]) for (const z of [-22.2, -16.8]) b.box(x - .15, 0, z - .15, x + .15, 3.75, z + .15, 'steel', DARK)
  b.ladder(4.1, -20, 'w', 0, 4)
  b.ladder(-2.6, -17, 'n', 4, 7.6)
  b.slab(-3.5, -22.5, 3.5, -17.5, 7.6, .25, 'grate', '#c9ced0', [[-1.3, -20.3, 1.3, -17.7]])
  b.fence(-3.5, -22.5, 3.5, -17.5, 7.6, [['s', -3.3, -1.9]], (x1, z1, x2, z2, y) => { b.rail(x1, z1, x2, z2, y); if (z1 === z2 && z1 < -20) b.box(x1, y, z1 - .05, x2, y + .85, z1 + .05, 'panel', YELLOW) })
  b.box(1.9, 7.6, -18.9, 3.3, 8.5, -17.6, 'panel', YELLOW)
  b.look(-1.8, 10.6, -21.4, 1.8, 13, -17.2, 'panel', YELLOW); b.look(-1.4, 11.2, -17.2, 1.4, 12.6, -17.15, 'dark', '#1d2a33')
  b.look(-1.5, 11, -24.5, 1.5, 12.6, -21.4, 'steel', DARK)
  for (const [x, y] of [[-.6, 11.2], [.6, 11.2], [0, 12.2]]) b.beam(x, y, -17.4, x * .4 - 24, y + 13, 1.5, .16, YELLOW)
  for (let i = 0; i < 16; i++) { const t = i / 16, u = (i + .5) / 16, v = (i + 1) / 16, at = (q, o, h) => [o * (1 - q * .6) - 24 * q, h + 13 * q, -17.4 + 18.9 * q]; b.beam(...at(t, -.6, 11.2), ...at(u, 0, 12.2), .09, YELLOW); b.beam(...at(u, 0, 12.2), ...at(v, .6, 11.2), .09, YELLOW); b.beam(...at(t, .6, 11.2), ...at(v, -.6, 11.2), .08, YELLOW) }
  b.tube(-24, 24.6, 1.5, -24, 12, 1.5, .04, 'steel', DARK, { sides: 5 }); b.look(-24.3, 11.2, 1.2, -23.7, 12, 1.8, 'paint', RED)
  b.beam(0, 13, -22, -24, 25.2, 1.5, .05, DARK)

  // ---- the two ends
  both(s => {
    const blue = s < 0, c = blue ? '#5d8f96' : '#c9c2ae', c2 = blue ? '#4d7780' : '#b3a98f'
    const X = v => s * v, span = (a, z) => [Math.min(X(a), X(z)), Math.max(X(a), X(z))]
    // Openings along x, turned over with the side.
    const ox = l => l.map(([p, q, ...r]) => [...span(p, q), ...r])
    const wx = (z, p, q, y1, y2, col, o, t) => b.wall('x', z, ...span(p, q), y1, y2, 'panel', col, ox(o), t)
    const wz = (x, p, q, y1, y2, col, o, t) => b.wall('z', X(x), p, q, y1, y2, 'panel', col, o, t)
    const boxed = (p, y1, z1, q, y2, z2, ...r) => b.box(X(p), y1, z1, X(q), y2, z2, ...r)
    const hole = [...span(37, 43)].flatMap((v, i) => i ? [v, 13.7] : [v, 11.3])
    const win = [1.1, 2.2]

    // Ground floor.
    wz(26.15, -14, 14, 0, 3.6, c, [[-10.2, -8], [8, 10.2], [-1.6, 1.6, 0, 2.6], [-6.4, -3.4, ...win], [3.4, 6.4, ...win]])
    wz(45.85, -14, 14, 0, 3.6, c, [[-9.4, -7], [7, 9.4], [-1.4, 1.4]])
    wx(-13.85, 26.3, 45.7, 0, 3.6, c, [[37.4, 39.6], [28, 31, ...win]])
    wx(13.85, 26.3, 45.7, 0, 3.6, c, [[33.4, 35.6], [28, 31, ...win]])
    for (const z of [-2.8, 2.8]) wx(z, 26.3, 45.7, 0, 3.6, c2, [[29, 31.2], [41, 43.2], [35.2, 37.2, ...win]], .2)
    wz(34.5, -13.7, -2.9, 0, 3.6, c2, [[-9.4, -7]], .2)
    wz(36.6, 2.9, 10, 0, 3.6, c2, [[5.4, 7.6]], .2)
    b.slab(...[span(26, 46)].flatMap(v => [v[0], -14, v[1], 14]), 4, .4, 'plate', blue ? '#8b9da0' : '#a39c8c', [hole])
    b.stairs(X(37.1), 12.5, blue ? 'w' : 'e', 0, 4, 2.1)
    for (const x of [30, 38.5]) for (const z of [-8.5, 0, 7]) b.lamp(X(x), 3.6, z)
    b.lamp(X(43), 3.6, -8)

    // The roof of it, the same height as the catwalks and the drill floor.
    const wall4 = b.parapet(1, c2), gx = (p, q) => span(p, q)
    b.fence(...[span(26, 46)].flatMap(v => [v[0] + .15, -13.85, v[1] - .15, 13.85]), 4, [[blue ? 'e' : 'w', -1.5, 1.5], ['s', ...gx(26.6, 29)], ...blue ? [['n', ...gx(29.4, 30.6)]] : [['n', ...gx(29.4, 30.6)]]], wall4)
    b.rail(X(37), 11.3, X(43), 11.3, 4); b.rail(X(37), 11.3, X(37), 13.7, 4)
    b.ladder(X(30), -14.5, 's', 0, 4)

    // The upper house.
    wz(32, -7, 7, 4, 7.6, c, [[-1.3, 1.3], [-5.6, -3, ...win], [3, 5.6, ...win]], .25)
    wz(43, -7, 7, 4, 7.6, c, [[-1.3, 1.3], [-5.6, -3, ...win], [3, 5.6, ...win]], .25)
    wx(-7, 32, 43, 4, 7.6, c, [[33.2, 36.2, ...win], [38, 40.2]], .25)
    wx(7, 32, 43, 4, 7.6, c, [[33.2, 36.2, ...win], [38, 40.2]], .25)
    wz(37.3, -6.9, 6.9, 4, 7.6, c2, [[-1.2, 1.2]], .2)
    b.slab(...[span(31.8, 43.2)].flatMap(v => [v[0], -7.2, v[1], 7.2]), 8, .4, 'plate', blue ? '#8b9da0' : '#a39c8c')
    b.fence(...[span(31.95, 43.05)].flatMap(v => [v[0], -7.05, v[1], 7.05]), 8, [[blue ? 'w' : 'e', -5.6, -4.4]], b.parapet(.8, c2))
    b.ladder(X(43.75), -5, blue ? 'e' : 'w', 4, 8)
    for (const x of [34.6, 40.4]) for (const z of [-3.6, 3.6]) b.lamp(X(x), 7.6, z)

    // Bridge, high deck over the south lane, its stairs.
    b.slab(...[span(26.6, 29)].flatMap(v => [v[0], 14, v[1], 16.6]), 4, .25, 'grate', '#c9ced0')
    b.rail(X(26.6), 14, X(26.6), 16.6, 4); b.rail(X(29), 14, X(29), 16.6, 4)
    b.slab(...[span(26.6, 43)].flatMap(v => [v[0], 16.6, v[1], 30]), 4, .4, blue ? 'plate' : 'pad', blue ? '#8b9da0' : '#ffffff')
    b.fence(...[span(26.6, 43)].flatMap(v => [v[0], 16.6, v[1], 30]), 4, [['n', ...gx(26.6, 29)], [blue ? 'w' : 'e', 22.6, 25]])
    b.stairs(X(44.1), 16.9, 's', 0, 4, 2.1)
    b.slab(...[span(43, 45.2)].flatMap(v => [v[0], 22.6, v[1], 25]), 4, .25, 'grate', '#c9ced0')
    b.rail(X(43), 25, X(45.2), 25, 4); b.rail(X(45.2), 22.6, X(45.2), 25, 4)
    for (const x of [28, 41.6]) for (const z of [17.5, 25.2]) b.box(X(x) - .25, 0, z - .25, X(x) + .25, 3.6, z + .25, 'steel', YELLOW)
    for (const x of [28, 41.6]) b.beam(X(x), 3.6, 29.6, X(x), -1, 25.6, .3, YELLOW)
    b.lamp(X(35), 3.6, 21, .8)

    // What stands around at the start.
    b.container(X(50.2), 0, -15.4, 'x', blue ? BLUE : RED); b.container(X(50.2), 0, 15.6, 'x', blue ? TEAL : SAND)
    b.crate(X(48.6), 0, -4.6); b.crate(X(48.8), 0, 5); b.crate(X(48.7), 1.2, 5, 1); b.barrel(X(52.8), 0, -10.4, blue ? BLUE : RED); b.barrel(X(52.6), 0, -9.6, blue ? BLUE : RED)
    // Lifeboats.
    for (const z of [-7, 7]) {
      b.tube(X(56.4), .7, z - 2.4, X(56.4), .7, z + 2.4, 1.1, 'paint', ORANGE, { sides: 12 })
      b.look(X(55.8), 1.6, z - 1, X(57), 2.2, z + .6, 'paint', ORANGE)
      for (const q of [-2, 2]) { b.beam(X(53.8), 0, z + q, X(54.6), 3.4, z + q, .16, WHITE); b.beam(X(54.6), 3.4, z + q, X(56.6), 3.2, z + q, .16, WHITE); b.beam(X(56.4), 3.2, z + q, X(56.4), 1.6, z + q, .05, DARK) }
    }

    if (blue) {
      // Pumps: a motor, a fat pipe and a wheel.
      for (const [x, z] of [[30.6, -8.4], [40.4, -11], [40.4, -5.6], [30.6, 6.4], [41, 7.4]]) {
        b.box(X(x) - 1.5, 0, z - .8, X(x) + 1.5, .35, z + .8, 'steel', DARK)
        b.tube(X(x) - 1.3, 1, z, X(x) + .4, 1, z, .62, 'paint', '#3e74a0', { solid: true, sides: 14 })
        b.tube(X(x) + .6, 1, z, X(x) + 1.1, 1, z, .8, 'paint', '#c9892c', { sides: 14 })
        b.box(X(x) + .4, .35, z - .6, X(x) + 1.2, 1.7, z + .6)
        b.tube(X(x) + .85, 1.6, z, X(x) + .85, 3.6, z, .2, 'paint', TEAL, { sides: 8 })
      }
      for (const z of [-3.3, 3.3]) for (const y of [2.75, 3.15]) b.tube(-45.6, y, z, -26.4, y, z, .14, 'paint', y > 3 ? RED : TEAL, { sides: 7 })
      for (const z of [-2.35, 2.35]) b.tube(-45.6, 3.2, z, -26.4, 3.2, z, .18, 'paint', '#c9892c', { sides: 7 })
      b.machine(-34.8, -2.6, -32.6, -1.3, 0, 1.3, GREEN); b.machine(-40, 1.3, -37.6, 2.6, 0, 1.3, GREEN)
      // Upstairs: the control room.
      b.box(-36.2, 4, -5.8, -34, 4.95, -4.8, 'panel', '#56626a'); b.box(-41.6, 4, 4.6, -38.8, 4.95, 5.6, 'panel', '#56626a')
      b.look(-36, 4.95, -5.6, -34.2, 5.5, -5.4, 'screen'); b.look(-41.4, 4.95, 5.2, -39, 5.5, 5.4, 'screen')
      // On the roofs.
      b.tube(-29.4, 4, -10.6, -29.4, 6.6, -10.6, 1.5, 'paint', WHITE, { solid: true, sides: 16 })
      b.tube(-29, 4, 7.6, -29, 6.4, 7.6, 1.3, 'paint', WHITE, { solid: true, sides: 16 })
      b.machine(-36.8, -11.8, -33, -9.8, 4, 1.3, GRAY); b.machine(-45, -1.2, -43.9, 3.4, 4, 1.3, GRAY)
      b.machine(-39.6, -2, -36.4, 1.4, 8, 1.15, GRAY)
      b.tube(-41, 8, 4, -41, 15.5, 4, .3, 'paint', '#c4473a', { solid: true, sides: 8 }); b.tube(-39.8, 8, 5, -39.8, 13, 5, .22, 'paint', WHITE, { solid: true, sides: 8 })
      // Tanks on the high deck.
      for (const [x, z] of [[-32, 25.6], [-37.6, 25.8], [-37.2, 19.8]]) { b.tube(x, 4, z, x, 6.7, z, 1.6, 'paint', SAND, { solid: true, sides: 18 }); b.tube(x, 6.7, z, x, 7.1, z, 1.6, 'paint', SAND, { sides: 18, r2: .5 }); b.tube(x, 5.2, z, x, 5.3, z, 1.63, 'paint', RUST, { sides: 18, cap: false }) }
      b.crate(-31.6, 4, 20.2, 1.1)
      // The flare.
      for (const o of [-.5, .5]) { b.beam(-50, .4, -25.6 + o * 0, -70 + o, 13, -43 + o, .16, WHITE); b.beam(-50, 1.8, -25.6, -70, 14, -43, .16, WHITE) }
      for (let i = 0; i < 12; i++) { const t = i / 12, u = (i + 1) / 12, at = (q, h) => [-50 - 20 * q, (h ? 1.8 : .4) + (h ? 12.2 : 12.6) * q, -25.6 - 17.4 * q]; b.beam(...at(t, i % 2), ...at(u, 1 - i % 2), .09, WHITE) }
      b.tube(-70, 13, -43, -71, 15.6, -44, .3, 'rust', '#8a5a44', { sides: 8 })
    } else {
      // Mess and gym below, bunks above.
      for (const [x, z] of [[29.4, -9.6], [32, -5.4]]) { b.box(x - 1.3, .72, z - .5, x + 1.3, .8, z + .5, 'paint', '#d9d4c5'); b.box(x - .15, 0, z - .15, x + .15, .72, z + .15, 'steel', DARK); for (const q of [-.95, .95]) b.box(x - 1.2, .38, z + q - .18, x + 1.2, .46, z + q + .18, 'paint', RED) }
      b.box(37.6, 0, -4.6, 41, 1.05, -3.8, 'panel', '#c8cdca'); b.box(36, 0, -13.5, 37.1, 2.1, -12.5, 'paint', WHITE); b.box(43.6, 0, -13.5, 45.4, 1.1, -11.6, 'crate', '#b08a5c')
      b.box(28.6, 0, 6.6, 31, .5, 7.8, 'paint', '#3b4147'); b.box(39.6, 0, 6, 42, 1.2, 7.4, 'panel', '#6e7a80'); b.machine(43.6, 4, 44.9, 6.4, 0, 1.8, GRAY)
      b.machine(32.6, -2.6, 34.8, -1.5, 0, 1.2, '#8d6f4e'); b.machine(37.6, 1.5, 40, 2.6, 0, 1.2, '#8d6f4e')
      for (const [x, z] of [[35.6, -5.8], [35.6, 5.8], [40.6, -5.8], [41.4, 5.8]]) { b.box(x - 1.1, 4, z - .5, x + 1.1, 4.55, z + .5, 'paint', '#48617a'); b.box(x - 1.1, 5.35, z - .5, x + 1.1, 5.6, z + .5, 'paint', '#48617a'); for (const q of [-1.05, 1.05]) for (const r of [-.45, .45]) b.look(x + q - .04, 4, z + r - .04, x + q + .04, 5.9, z + r + .04, 'steel', DARK) }
      b.machine(28, -11.8, 31, -9.4, 4, 1.4, GRAY); b.machine(28, 6.4, 30.2, 9, 4, 1.4, GRAY); b.machine(33, -12, 36.8, -10, 4, 1.3, GRAY); b.machine(43.9, -1.2, 45, 3.4, 4, 1.3, GRAY)
      b.machine(36.4, -2, 39.6, 1.4, 8, 1.15, GRAY)
      b.tube(41, 8, 4, 41, 17, 4, .1, 'paint', '#c4473a', { sides: 6 }); b.tube(39.8, 8.9, 5, 39.8, 8, 5, .12, 'paint', WHITE, { sides: 6 })
      b.tube(39.8, 9.2, 5, 39.5, 9.5, 4.6, .2, 'paint', WHITE, { sides: 14, r2: .95 })
      // On the pad.
      b.crate(31, 4, 19, 1.1); b.crate(39.4, 4, 27.6); b.crate(40.7, 4, 27.4, 1); b.crate(38.4, 4, 19.4, 1.1, '#7d8f98'); b.barrel(31.6, 4, 27.8, RED); b.barrel(32.4, 4, 27.9, RED)
    }
    // Under the high deck.
    b.pipes(X(34.6), 18.2, 'x', 5, 0, blue ? TEAL : '#7d868a'); b.crate(X(38.8), 0, 23.8); b.crate(X(37.4), 0, 24, 1); b.crate(X(32), 0, 24.4)
  })

  // ---- the north lane: containers
  const yard = [[-21, 0, -21.6, 'x', BLUE], [-21, 2.6, -21.6, 'x', RUST], [-14, 0, -16.6, 'z', TEAL, true], [-8.6, 0, -23, 'x', SAND], [-28, 0, -18.4, 'z', ORANGE], [-37.6, 0, -22.6, 'x', GREEN], [-41.8, 0, -17.6, 'z', RUST],
    [21, 0, -21.6, 'x', RED], [21, 2.6, -21.6, 'x', GREEN], [14, 0, -16.6, 'z', BLUE, true], [9.4, 0, -23, 'x', TEAL], [28, 0, -18.4, 'z', SAND], [37.6, 0, -22.6, 'x', ORANGE], [41.8, 0, -17.6, 'z', BLUE]]
  for (const [x, y, z, a, c, open] of yard) b.container(x, y, z, a, c, open)
  both(s => {
    b.crate(s * 17, 0, -20.9, 1.3); b.crate(s * 24.9, 0, -23.6, 1.2); b.crate(s * 33.6, 0, -16.6); b.barrel(s * 34.8, 0, -16.4, GREEN); b.barrel(s * 7.4, 0, -15, YELLOW); b.barrel(s * 6.6, 0, -15.6, RED)
    b.crate(s * 32.8, 0, -23.9, 1.3); b.pipes(s * 21.4, -16.4, 'x', 5.6, 0)
    b.crate(s * 12.5, 0, -21, 1.1, '#7d8f98')
  })

  // ---- between the ends and the drill floor
  both(s => {
    b.machine(s * 15, -9.8, s * 20.6, -7, 0, 2.3, s < 0 ? GREEN : '#a56a35')
    b.machine(s * 13, 6.6, s * 18.4, 9.2, 0, 2.3, s < 0 ? '#a56a35' : GREEN)
    b.crate(s * 21.8, 0, -5.4); b.crate(s * 21.7, 1.2, -5.4, .9); b.crate(s * 12.2, 0, -3.9); b.crate(s * 12, 0, 3.4, 1.1, '#7d8f98'); b.barrel(s * 22, 0, 7.6, BLUE); b.barrel(s * 22.7, 0, 8, BLUE); b.barrel(s * 22.1, 0, 8.4, RED)
    b.box(s * 21, 0, 2.3, s * 23.4, 1.1, 3.3, 'hazard'); b.box(s * 21, 0, -3.3, s * 23.4, 1.1, -2.3, 'hazard')
    b.box(s * 11.4, 0, -12.6, s * 13.8, 1.1, -11.8, 'hazard')
  })

  // ---- the south lane: tanks and pipes
  both(s => {
    b.tube(s * 12.5, 0, 22.6, s * 12.5, 5.6, 22.6, 2.2, 'paint', WHITE, { solid: true, sides: 20 })
    b.tube(s * 12.5, 5.6, 22.6, s * 12.5, 6.2, 22.6, 2.2, 'paint', WHITE, { sides: 20, r2: .4 })
    b.tube(s * 12.5, 4.3, 22.6, s * 12.5, 4.6, 22.6, 2.23, 'paint', s < 0 ? BLUE : RED, { sides: 20, cap: false })
    b.tube(s * 14.6, .5, 22.6, s * 22, .5, 22.6, .25, 'paint', TEAL, { sides: 8 })
    b.box(s * 14.6, 0, 22.3, s * 22, .75, 22.9)
    b.pipes(s * 18.5, 16.2, 'x', 6.4); b.pipes(s * 6.2, 24, 'x', 4.6, 0, '#7d868a')
    b.crate(s * 8.4, 0, 15.6); b.crate(s * 9.7, 0, 15.8, 1); b.crate(s * 23.2, 0, 24.7, 1.1); b.barrel(s * 21.8, 0, 17.8, YELLOW)
  })
  b.box(-1.2, 0, 14.4, 1.2, 1.1, 15.2, 'hazard'); b.machine(-3, 20.4, 3, 22, 0, 2.2, '#5f7f8c')

  b.signs.push(
    { x: -25.98, y: 3.05, z: 0, face: 'e', w: 5, h: .8, text: 'PUMP STATION', bg: '#1d3b52' }, { x: 25.98, y: 3.05, z: 0, face: 'w', w: 5, h: .8, text: 'LIVING QUARTERS', bg: '#5a2620' },
    { x: 0, y: 3.2, z: -8.03, face: 'n', w: 4.6, h: .7, text: 'DRILL FLOOR ↑', bg: '#4a3a12' }, { x: -8.03, y: 3.1, z: 0, face: 'w', w: 3.6, h: .7, text: 'MOON POOL', bg: '#4a3a12' }, { x: 8.03, y: 3.1, z: 0, face: 'e', w: 3.6, h: .7, text: 'MOON POOL', bg: '#4a3a12' },
    { x: -46.02, y: 3.05, z: 0, face: 'w', w: 3.4, h: .7, text: 'BLUE', bg: '#1f5c95' }, { x: 46.02, y: 3.05, z: 0, face: 'e', w: 3.4, h: .7, text: 'RED', bg: '#98352a' }
  )

  // ---- where people come in: x, y, z
  const ends = [[52, -4], [52, 3.6], [50, -12], [50, 12.4], [51.6, 9.4], [47.6, -11], [47.6, 11.4], [50, 0], [52.4, -20], [52.2, 20], [48, -20.4], [48.2, 20]]
  const wide = [[-50, 0, 0], [50, 0, 0], [-50, 0, -20], [50, 0, 20], [-32, 0, 9], [32, 0, 9.6], [-38, 0, -8.5], [38, 0, -8.5], [-24, 0, -18.4], [24, 0, -18.4], [0, 0, -13.5], [0, 0, 18], [-24, 0, 17.6], [24, 0, 17.6], [0, 4, 5], [-44.8, 4, -12], [44.8, 4, -12], [-30.6, 4, 22.6], [36, 4, 23.4], [-20, -4, 21], [20, -4, 21], [0, -4, 14], [-10.4, 0, -13], [10.4, 0, 12.4]]
  return {
    name: 'Oil rig', sea: -16, solids: b.solids, looks: b.looks, ladders: b.ladders, lamps: b.lamps, signs: b.signs, flare: [-71, 15.8, -44],
    // Who is under this height is in the water.
    drowned: -9,
    starts: [wide, ends.map(([x, z]) => [-x, 0, z]), ends.map(([x, z]) => [x, 0, z])],
    // Places worth a visit, for bots.
    spots: [[0, 4, -4.5], [0, 4, 3], [-17, 4, 0], [17, 4, 0], [0, 4, -14], [2.4, 7.6, -21.4], [-30, 4, 0], [30, 4, 0], [-38, 8, -4], [38, 8, -4], [-35, 4, 0], [35, 4, 0], [-34, 4, 22.4], [34, 4, 22.4], [0, -4, 21.2], [-19, -4, 21.2], [19, -4, 21.2], [0, 0, -5.5], [4, 0, 4.4], [-4, 0, 4.4], [-36, 0, 0], [36, 0, 0], [-28.4, 0, -11], [32, 0, -7.6], [-24, 0, -13], [24, 0, -13], [-14, .1, -16.6], [14, .1, -16.6], [0, 0, -14.6], [-22, 0, 13], [22, 0, 13], [-6, 0, 18.6], [6, 0, 18.6], [-49, 0, 0], [49, 0, 0], [-35, 0, -19], [35, 0, -19], [-18, 0, -12.6], [18, 0, -12.6]],
    // Good for a sniper rifle.
    nests: [[2.4, 7.6, -21.4], [-38, 8, -4], [38, 8, -4], [-29, 4, 12.4], [31.6, 4, 12.4], [-44, 4, -12.4], [44, 4, -12.4], [0, 4, 7], [-28, 4, 24], [28, 4, 24]]
  }
}
