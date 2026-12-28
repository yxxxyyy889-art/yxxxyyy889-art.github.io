// The whole game without a screen: ground, worms, weapons. One step() is 1/60 s.
import { WEAPONS, PARTS, LOANS } from './weapons.js'
import { think } from './bot.js'
import { W, H, AIR, DIRT, ROCK, ZONE, turn, dice, seed } from './shared.js'

const GRAVITY = .048, WALK = 1, JUMP = 1.75
const ROPE_SPEED = 6, ROPE_REACH = 170
export const HALF_W = 2, HALF_H = 3

const rand = (a, b) => a + Math.random() * (b - a)
const clamp = (v, a, b) => v < a ? a : v > b ? b : v
const pack = (r, g, b) => (255 << 24 | clamp(b, 0, 255) << 16 | clamp(g, 0, 255) << 8 | clamp(r, 0, 255)) >>> 0
const shade = (c, k) => pack((c & 255) * k, (c >> 8 & 255) * k, (c >> 16 & 255) * k)

// Smooth noise from a grid of random numbers.
function noise(cell, roll) {
  const w = Math.ceil(W / cell) + 2, grid = Float32Array.from({ length: w * (Math.ceil(H / cell) + 2) }, roll)
  const ease = t => t * t * (3 - 2 * t)
  return (x, y) => {
    const gx = x / cell | 0, gy = y / cell | 0, u = ease(x / cell - gx), v = ease(y / cell - gy), i = gy * w + gx
    return (grid[i] * (1 - u) + grid[i + 1] * u) * (1 - v) + (grid[i + w] * (1 - u) + grid[i + w + 1] * u) * v
  }
}

// What the ground can look like: dirt, what is behind it, and rock.
export const THEMES = [
  { dirt: [136, 90, 48], back: [44, 32, 27], rock: [1, 1.02, 1.1] },
  { dirt: [160, 124, 70], back: [50, 39, 30], rock: [1.08, .94, .84] },
  { dirt: [84, 104, 58], back: [27, 34, 29], rock: [.98, 1.04, 1] },
  { dirt: [104, 120, 144], back: [27, 32, 45], rock: [.82, .9, 1.16] },
  { dirt: [120, 62, 58], back: [38, 23, 28], rock: [.92, .86, .98] }
]
// Above this the noise is air.
const HOLLOW = { caves: .53, open: .465, solid: .64 }
const CRATES = ['health', 'health', 'health', 'ammo', 'power', 'shield', 'gun', 'gun']
const ZONE_TIME = 1500

export class Game {
  // players: [{name, color, bot, level, weapons}]
  // mode: kills, lives, zone or forever. goal: kills, lives to begin with, or
  // seconds. Forever has none: its crates and its dirt come back instead.
  // level: what the editor makes, {cells, theme, starts, spots}. crates: 0 to 2.
  constructor({ players, mode = 'kills', goal = 10, ground = 'caves', crates = 1, level = null, seed: from = seed() }) {
    this.mode = mode
    this.goal = goal
    this.seed = from
    this.hollow = HOLLOW[ground] ?? HOLLOW.caves
    this.starts = level?.starts ?? []
    this.spots = level?.spots ?? []
    this.plenty = crates
    this.count = 0
    // What the others in a room have to hear about, if there are any.
    this.log = null
    this.tick = 0
    this.over = null
    this.shots = []
    this.bits = []
    this.crates = []
    this.beams = []
    this.booms = []
    this.events = []
    this.makeGround(level)
    // How the ground was, for what grows back.
    this.first = mode === 'forever' ? level?.first ?? this.cells.slice() : null
    this.worms = []
    for (const p of players) this.add(p)
    for (const w of this.worms) this.spawn(w)
    if (mode === 'zone' && players.length) this.moveZone()
    if (crates > 1 || crates && this.first) for (let k = 0; k < (this.first ? this.room() : 4); k++) this.drop()
  }

  // Dead until it gets a place.
  add(p) {
    const { goal } = this
    const w = {
      id: this.worms.length, ...p, level: p.level ?? 1, x: W / 2, y: H / 2, vx: 0, vy: 0, hp: 100, aim: 0, face: 1, step: 0,
      ground: 0, hop: 0, dig: 0, dead: 1, safe: 0, hurt: 0, frags: 0, deaths: 0, dealt: 0, lives: goal, out: false, gone: false, held: 0, power: 0, shield: 0, flash: 0, struck: 0, cur: 0, rope: null, ai: {},
      in: { x: 0, y: 0, hop: true, aim: null, fire: false, jump: 0, rope: 0, ropeAim: null },
      slots: this.arm(p.weapons)
    }
    this.worms.push(w)
    return w
  }

  arm(keys) { return keys.map(key => ({ key, def: WEAPONS[key], ammo: WEAPONS[key].clip, wait: 0, load: 0 })) }

  // A weapon from a crate, on top of one's own, until its clip is empty.
  lend(w, key) {
    this.unlend(w)
    w.prev = w.cur
    w.slots.push({ ...this.arm([key])[0], loan: true })
    w.cur = w.slots.length - 1
  }
  unlend(w) {
    if (!w.slots.at(-1).loan) return
    w.slots.pop()
    if (w.cur >= w.slots.length) w.cur = Math.min(w.prev, w.slots.length - 1)
  }

  // Someone left the room.
  leave(w) { Object.assign(w, { gone: true, out: true, dead: 1, rope: null }) }

  // ---- ground

  makeGround(level) {
    const roll = dice(this.seed), noises = [58, 24, 9, 44, 13, 30].map(c => noise(c, roll)), [big, mid, small, stone, stone2, tint] = noises
    const pickOne = roll() * THEMES.length | 0, { dirt, back, rock: tone } = THEMES[this.theme = level?.theme ?? pickOne]
    this.cells = level ? level.cells.slice() : new Uint8Array(W * H)
    this.px = new Uint32Array(W * H)
    this.back = new Uint32Array(W * H)
    this.dirtInk = new Uint32Array(W * H)
    this.rockInk = new Uint32Array(W * H)
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const s = small(x, y), s2 = stone2(x, y), t = tint(x, y), g = roll() * 14 - 7
      if (!level) this.cells[i] = stone(x, y) * .72 + s2 * .28 > .74 ? ROCK : big(x, y) * .55 + mid(x, y) * .32 + s * .13 > this.hollow ? AIR : DIRT
      if (Math.min(x, y, W - 1 - x, H - 1 - y) < 3) this.cells[i] = ROCK
      this.back[i] = pack(...back.map((c, k) => c + t * (14 - k * 4) + g * .5))
      const r = 88 + s2 * 62 + g, d = .82 + (s > .6 ? .16 : s < .34 ? -.13 : 0) + t * .28
      this.rockInk[i] = pack(...tone.map(c => c * r))
      this.dirtInk[i] = pack(...dirt.map(c => c * d + g))
    }
    this.tint(0, 0, W - 1, H - 1)
  }

  ink(i) { return this.cells[i] === ROCK ? this.rockInk[i] : this.dirtInk[i] }

  // Colors a part of the ground from scratch.
  tint(x0, y0, x1, y1) {
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W - 1, x1); y1 = Math.min(H - 1, y1)
    for (let y = y0; y <= y1; y++) for (let i = y * W + x0, n = y * W + x1; i <= n; i++) this.px[i] = this.cells[i] ? this.ink(i) : this.back[i]
    this.rim(x0, y0, x1, y1)
    this.soil(x0, y0, x1 + 1, y1 + 1)
  }

  at(x, y) {
    x = Math.floor(x); y = Math.floor(y)
    return x < 0 || y < 0 || x >= W || y >= H ? ROCK : this.cells[y * W + x]
  }

  soil(x0, y0, x1, y1) {
    const d = this.dirty
    this.dirty = d ? [Math.min(d[0], x0), Math.min(d[1], y0), Math.max(d[2], x1), Math.max(d[3], y1)] : [x0, y0, x1, y1]
  }

  // The outline of the ground: light from above, dark elsewhere.
  rim(x0, y0, x1, y1) {
    x0 = Math.max(1, x0); y0 = Math.max(1, y0); x1 = Math.min(W - 2, x1); y1 = Math.min(H - 2, y1)
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x, c = this.cells
      if (!c[i]) continue
      if (!c[i - W]) this.px[i] = shade(this.ink(i), 1.32)
      else if (!c[i + W] || !c[i - 1] || !c[i + 1]) this.px[i] = shade(this.ink(i), .68)
    }
  }

  carve(cx, cy, r, crumbs = 0) {
    cx = Math.round(cx * 8) / 8; cy = Math.round(cy * 8) / 8
    const { log } = this, all = crumbs
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(W - 1, Math.ceil(cx + r))
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(H - 1, Math.ceil(cy + r))
    let gone = 0
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x
      if (this.cells[i] !== DIRT || (x - cx) ** 2 + (y - cy) ** 2 > r * r) continue
      this.cells[i] = AIR
      this.px[i] = this.back[i]
      if (gone++ % 9 === 0 && crumbs > 0) { crumbs--; this.bit(x, y, rand(-.8, .8), rand(-1.3, .1), rand(25, 60), this.dirtInk[i]) }
    }
    if (gone) log?.push(['c', cx, cy, r, all])
    if (gone) { this.rim(x0 - 1, y0 - 1, x1 + 1, y1 + 1); this.soil(x0 - 1, y0 - 1, x1 + 2, y1 + 2) }
    return gone
  }

  // Nobody gets walled into the ground itself.
  fill(cx, cy, r, free = this.worms.filter(w => !w.dead && Math.hypot(w.x - cx, w.y - cy) < r + 9).map(w => [Math.round(w.x), Math.round(w.y)])) {
    cx = Math.round(cx * 8) / 8; cy = Math.round(cy * 8) / 8
    this.log?.push(['f', cx, cy, r, free])
    const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(W - 1, Math.ceil(cx + r))
    const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(H - 1, Math.ceil(cy + r))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * W + x
      if (this.cells[i] || (x - cx) ** 2 + (y - cy) ** 2 > r * r || free.some(([u, v]) => Math.abs(u - x) <= HALF_W + 2 && Math.abs(v - y) <= HALF_H + 2)) continue
      this.cells[i] = DIRT
      this.px[i] = this.dirtInk[i]
    }
    this.rim(x0 - 1, y0 - 1, x1 + 1, y1 + 1)
    this.soil(Math.max(0, x0 - 1), Math.max(0, y0 - 1), x1 + 2, y1 + 2)
  }

  // Dirt that was dug away comes back, but only next to some that is left.
  regrow(cx, cy, r) {
    const spots = []
    let near = false
    for (let y = Math.max(0, cy - r); y <= Math.min(H - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(W - 1, cx + r); x++) {
      const i = y * W + x
      if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) continue
      if (this.cells[i]) near = true
      else if (this.first[i] === DIRT) spots.push(i)
    }
    if (!near || !spots.length) return
    this.log?.push(['r', cx, cy, r])
    for (const i of spots) { this.cells[i] = DIRT; this.px[i] = this.dirtInk[i] }
    this.rim(cx - r - 1, cy - r - 1, cx + r + 1, cy + r + 1)
    this.soil(Math.max(0, cx - r - 1), Math.max(0, cy - r - 1), Math.min(W, cx + r + 2), Math.min(H, cy + r + 2))
  }

  grow() {
    if (!this.first || this.over || this.tick % 3) return
    const x = rand(8, W - 8) | 0, y = rand(8, H - 8) | 0, r = rand(4, 9) | 0
    // Not on top of anybody or anything.
    if (this.worms.some(w => !w.dead && Math.hypot(w.x - x, w.y - y) < 45) || [...this.crates, ...this.shots].some(o => Math.hypot(o.x - x, o.y - y) < r + 9)) return
    this.regrow(x, y, r)
  }

  stain(x, y) {
    x = Math.floor(x); y = Math.floor(y)
    if (x < 0 || y < 0 || x >= W || y >= H) return
    const i = y * W + x, c = this.px[i]
    this.px[i] = pack((c & 255) * .5 + 82, (c >> 8 & 255) * .35, (c >> 16 & 255) * .35)
    this.soil(x, y, x + 1, y + 1)
  }

  // How much ground lies between two points. Rock counts as endless.
  between(x0, y0, x1, y1) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) || 1
    let dirt = 0
    for (let k = 1; k < n; k++) {
      const c = this.at(x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n)
      if (c === ROCK) return Infinity
      if (c) dirt++
    }
    return dirt
  }

  // The first solid point in a direction, or null.
  cast(x, y, a, reach) {
    const dx = Math.cos(a), dy = Math.sin(a)
    for (let d = 1; d <= reach; d++) if (this.at(x + dx * d, y + dy * d)) return { x: x + dx * d, y: y + dy * d, d }
    return null
  }

  blocked(x, y) {
    x = Math.round(x); y = Math.round(y)
    for (let v = -HALF_H; v <= HALF_H; v++) for (let u = -HALF_W; u <= HALF_W; u++) if (this.at(x + u, y + v)) return true
    return false
  }

  // ---- worms

  spawn(w) {
    let best = null, far = -1
    for (let n = 0; n < 60; n++) {
      const x = rand(20, W - 20) | 0, y = rand(20, H - 20) | 0
      let rock = false
      for (let v = -8; v <= 8 && !rock; v += 2) for (let u = -8; u <= 8; u += 2) if (this.at(x + u, y + v) === ROCK) { rock = true; break }
      if (rock) continue
      const d = Math.min(400, ...this.worms.filter(o => o !== w && !o.dead).map(o => Math.hypot(o.x - x, o.y - y))) + (this.at(x, y) ? 0 : 60)
      if (d > far) { far = d; best = [x, y] }
    }
    if (this.starts.length) {
      const near = ([x, y]) => Math.min(400, ...this.worms.filter(o => o !== w && !o.dead).map(o => Math.hypot(o.x - x, o.y - y))) + rand(0, 30)
      best = this.starts.map(p => [near(p), p]).sort((a, b) => b[0] - a[0])[0][1]
    }
    const [x, y] = best ?? [W / 2, H / 2]
    this.carve(x, y, 9)
    Object.assign(w, { x, y, vx: 0, vy: 0, hp: 100, dead: 0, safe: 100, rope: null, hurt: 0, power: 0, shield: 0, hop: 0, ai: {} })
    // Other weapons picked meanwhile.
    w.slots = this.arm(w.next ?? w.slots.filter(s => !s.loan).map(s => s.key))
    w.cur = Math.min(w.cur, w.slots.length - 1)
    this.say('spawn', w)
  }

  pick(w, step) {
    w.cur = (w.cur + step + w.slots.length) % w.slots.length
    this.say('pick', w)
  }

  say(type, at, more) {
    this.events.push({ type, x: at.x, y: at.y, who: at, ...more })
    if (!this.log) return
    const { by, amount, r, kind, sound } = more ?? {}
    this.log.push(['e', type, Math.round(at.x), Math.round(at.y), this.worms.indexOf(at), by ? this.worms.indexOf(by) : -1, r ?? kind ?? sound ?? (amount && Math.ceil(amount)) ?? 0])
  }

  step() {
    this.tick++
    for (const b of this.beams) b.t++
    this.beams = this.beams.filter(b => b.t < b.life)
    for (const w of this.worms) {
      if (this.over) Object.assign(w.in, { x: 0, y: 0, fire: false })
      else if (w.bot && !w.dead) think(w, this)
      this.live(w)
    }
    for (const s of this.shots) this.fly(s)
    if (this.log) for (const s of this.shots) if (s.gone && s.def.big) this.log.push(['g', s.id])
    this.shots = this.shots.filter(s => !s.gone)
    this.drift()
    this.supply()
    this.grow()
    this.hold()
    this.judge()
    for (const b of this.booms) b.t++
    this.booms = this.booms.filter(b => b.t < 12)
  }

  live(w) {
    const i = w.in
    if (w.dead) {
      i.jump = i.rope = 0
      if (!this.over && !w.out && --w.dead === 0) this.spawn(w)
      return
    }
    if (w.safe) w.safe--
    if (w.hurt) w.hurt--
    if (w.hop) w.hop--
    if (w.power) w.power--
    if (w.shield) w.shield--
    if (w.flash) w.flash--
    if (w.struck) w.struck--
    this.steer(w)
    this.burrow(w)

    for (const s of w.slots) {
      if (s.wait) s.wait--
      if (s.load && --s.load === 0) { s.ammo = s.def.clip; if (s === w.slots[w.cur]) this.say('loaded', w) }
    }
    if (i.fire && !this.over) this.fire(w)
    for (const c of this.crates) if (Math.abs(c.x - w.x) < 7 && Math.abs(c.y - w.y) < 8) this.take(w, c)
  }

  // All that moves a worm. A guest in a room does this for itself as well.
  steer(w) {
    const i = w.in
    if (i.aim !== null) w.aim = i.aim
    w.face = Math.cos(w.aim) < 0 ? -1 : 1

    if (this.blocked(w.x, w.y + 1)) w.ground = 7
    else if (w.ground) w.ground--

    // Walking. In the air one only steers, and keeps the speed from a swing.
    const hold = w.ground === 7
    if (Math.abs(i.x) > .15) {
      const want = clamp(i.x * 1.15, -1, 1) * WALK
      if (hold || Math.abs(w.vx) < WALK || Math.sign(w.vx) !== Math.sign(want)) w.vx += clamp(want - w.vx, hold ? -.13 : -.055, hold ? .13 : .055)
      if (hold) w.step += Math.abs(w.vx)
    } else w.vx *= hold ? .8 : .995

    const hooked = w.rope?.on
    if (i.jump) {
      if (hooked) { this.unhook(w); w.vy -= .7; i.jump = 0 }
      else if (w.ground) this.jump(w)
      else i.jump--
    }
    if (i.hop && i.y < -.55 && !hooked && w.ground && !w.hop) this.jump(w)

    if (i.rope) {
      i.rope = 0
      if (w.rope) this.unhook(w)
      else {
        const a = i.ropeAim ?? w.aim
        w.rope = { x: w.x, y: w.y, vx: Math.cos(a) * ROPE_SPEED, vy: Math.sin(a) * ROPE_SPEED, on: false, len: 0, worm: null }
        this.say('rope', w)
      }
      i.ropeAim = null
    }
    if (w.rope) this.swing(w)

    w.vy += GRAVITY
    const speed = Math.hypot(w.vx, w.vy)
    if (speed > 5) { w.vx *= 5 / speed; w.vy *= 5 / speed }
    this.move(w)
  }

  jump(w) {
    w.vy = Math.min(w.vy, 0) - JUMP
    w.ground = w.in.jump = 0
    w.hop = 16
    this.say('jump', w)
  }

  unhook(w) { w.rope = null; this.say('unhook', w) }

  swing(w) {
    const r = w.rope
    if (!r.on) {
      for (let k = 0; k < ROPE_SPEED; k++) {
        r.x += r.vx / ROPE_SPEED; r.y += r.vy / ROPE_SPEED
        const d = Math.hypot(r.x - w.x, r.y - w.y)
        const hit = this.worms.find(o => o !== w && !o.dead && Math.abs(o.x - r.x) < 4 && Math.abs(o.y - r.y) < 5)
        if (hit || this.at(r.x, r.y)) {
          Object.assign(r, { on: true, worm: hit ?? null, len: Math.max(14, d * .62) })
          this.say('hook', w)
          break
        }
        if (d > ROPE_REACH) { w.rope = null; return }
      }
      if (!r.on) return
    }
    if (r.worm) {
      if (r.worm.dead) return this.unhook(w)
      r.x = r.worm.x; r.y = r.worm.y
    } else if (!this.at(r.x, r.y)) return this.unhook(w)
    if (Math.abs(w.in.y) > .35) r.len = clamp(r.len + w.in.y * 1.3, 8, ROPE_REACH)
    const dx = r.x - w.x, dy = r.y - w.y, d = Math.hypot(dx, dy) || 1
    if (d <= r.len) return
    const pull = Math.min(.17, (d - r.len) * .006 + .03)
    w.vx = (w.vx + dx / d * pull) * .992
    w.vy = (w.vy + dy / d * pull) * .992
    if (r.worm) { r.worm.vx -= dx / d * pull * .7; r.worm.vy -= dy / d * pull * .7 }
  }

  // Pixel by pixel, so that nobody gets through a thin wall.
  move(w) {
    const n = Math.ceil(Math.max(Math.abs(w.vx), Math.abs(w.vy))) || 1
    w.bumpX = w.bumpY = 0
    for (let k = 0; k < n; k++) {
      if (w.vx) {
        const x = w.x + w.vx / n
        if (!this.blocked(x, w.y)) w.x = x
        else {
          // Up a slope or a small step.
          let up = 1
          while (up <= 3 && this.blocked(x, w.y - up)) up++
          if (up <= 3 && !this.blocked(w.x, w.y - up)) { w.x = x; w.y -= up }
          else { w.bumpX = Math.sign(w.vx); w.vx *= -.12 }
        }
      }
      if (w.vy) {
        const y = w.y + w.vy / n
        if (!this.blocked(w.x, y)) w.y = y
        else { w.bumpY = Math.sign(w.vy); w.vy = w.vy > 1.2 ? w.vy * -.18 : 0 }
      }
    }
    // Buried, by the dirt gun for one.
    if (this.blocked(w.x, w.y)) this.carve(w.x, w.y, 5)
  }

  // Leaning on the ground digs into it.
  burrow(w) {
    const { x, y } = w.in, m = Math.hypot(x, y)
    if (w.dig) w.dig--
    if (m < .4 || w.dig) return
    const side = Math.abs(x) > .3 && this.blocked(w.x + Math.sign(x), w.y - 3), down = y > .5 && this.blocked(w.x, w.y + 1), up = y < -.5 && this.blocked(w.x, w.y - 1)
    if (!side && !down && !up) return
    // Level with the feet, so that walking leaves a tunnel one can walk in.
    const flat = Math.abs(y) < .45, a = flat ? 0 : y / m
    const cx = w.x + (flat ? Math.sign(x) : x / m) * 4, cy = w.y + a * 4 - (flat ? .5 : 0), r = w.rope
    // Never the spot that one hangs from.
    if (r?.on && !r.worm && Math.hypot(r.x - cx, r.y - cy) < 6.5) return
    const gone = this.carve(cx, cy, 4.6, 3)
    if (gone) { w.dig = 7; this.say('dig', w) }
  }

  take(w, c) {
    if (c.gone) return
    if (c.kind === 'health') { if (w.hp >= 100) return; w.hp = Math.min(100, w.hp + 45) }
    else if (c.kind === 'gun') { const free = LOANS.filter(k => !w.slots.some(s => s.key === k)); this.lend(w, free[Math.random() * free.length | 0]) }
    else if (c.kind === 'ammo') for (const s of w.slots) Object.assign(s, { ammo: s.def.clip, load: 0 })
    else w[c.kind] = 720
    c.gone = true
    // The next one goes somewhere else.
    this.last = c
    this.log?.push(['t', c.id])
    this.say('take', w, { kind: c.kind })
  }

  harm(w, amount, by, vx = 0, vy = 0, def = null) {
    if (w.dead || w.safe || this.over) return
    const self = !by || by === w
    if (!self && by.power) amount *= 2
    if (w.shield) amount *= .35
    w.vx += vx; w.vy += vy
    if (!self) { by.dealt += Math.min(amount, w.hp); by.struck = 8 }
    w.hp -= amount
    w.hurt = 8
    this.bleed(w, amount, vx, vy)
    this.say('hurt', w, { amount, by })
    if (w.hp > 0) return
    w.hp = 0
    w.dead = 130
    w.rope = null
    w.deaths++
    if (--w.lives <= 0 && this.mode === 'lives') w.out = true
    if (self) w.frags--
    else by.frags++
    this.gore(w, vx, vy)
    this.unlend(w)
    this.say('die', w, { by: self ? null : by, kind: def?.from ?? def?.key ?? '' })
  }

  // ---- who wins

  score(w) { return this.mode === 'lives' ? Math.max(0, w.lives) : this.mode === 'zone' ? w.held / 60 | 0 : w.frags }

  ranking() { return this.worms.filter(w => !w.gone).sort((a, b) => this.score(b) - this.score(a) || b.frags - a.frags || a.deaths - b.deaths) }

  judge() {
    if (this.over || this.first || !this.worms.length) return
    const people = this.worms.filter(w => !w.bot && !w.gone)
    // Nobody has to watch the bots finish it.
    const done = this.mode === 'lives' ? this.worms.length > 1 && this.worms.filter(w => !w.out).length < 2 || people.length && people.every(w => w.out) : this.score(this.ranking()[0]) >= this.goal
    if (done) this.finish()
  }

  finish() {
    this.over = this.ranking()[0]
    this.say('over', this.over)
  }

  hold() {
    const z = this.zone
    if (!z || this.over) return
    if (++z.t > ZONE_TIME) return this.moveZone()
    const inside = this.worms.filter(w => !w.dead && Math.hypot(w.x - z.x, w.y - z.y) < ZONE)
    z.owner = inside.length === 1 ? inside[0] : null
    z.busy = inside.length > 1
    if (z.owner && ++z.owner.held % 60 === 0) this.say('point', z.owner)
  }

  moveZone() {
    let best = null, far = -1
    for (let n = 0; n < 80; n++) {
      const x = rand(45, W - 45), y = rand(45, H - 45)
      let rock = 0
      for (let v = -ZONE; v <= ZONE; v += 4) for (let u = -ZONE; u <= ZONE; u += 4) if (this.at(x + u, y + v) === ROCK) rock++
      // As fair as it gets: far from where it was, and without much rock.
      const d = Math.min(220, this.zone ? Math.hypot(this.zone.x - x, this.zone.y - y) : 0) - rock * 9 + rand(0, 40) + (this.at(x, y + ZONE - 2) ? 50 : 0)
      if (!best || d > far) { far = d; best = { x, y, t: 0, owner: null, busy: false } }
    }
    this.zone = best
    this.log?.push(['z', best.x, best.y])
    this.carve(best.x, best.y, ZONE - 5)
    this.say('zone', best)
  }

  // ---- weapons

  fire(w) {
    const s = w.slots[w.cur], d = s.def
    if (s.wait || s.load) return
    s.wait = d.wait
    if (--s.ammo <= 0) { if (s.loan) this.unlend(w); else s.load = d.load }
    w.safe = 0
    w.flash = 3
    const x = w.x + Math.cos(w.aim) * 5, y = w.y - .5 + Math.sin(w.aim) * 5
    if (d.beam) this.beam(w, d)
    else for (let k = d.count ?? 1; k > 0; k--) {
      const a = w.aim + rand(-1, 1) * (d.spread ?? .02), v = d.speed * (d.count ? rand(.85, 1.1) : 1)
      // A muzzle inside a wall starts at the worm, so it can't shoot through.
      const free = !this.at(x, y)
      this.launch(d, w, free ? x : w.x, free ? y : w.y - .5, Math.cos(a) * v + w.vx * .25, Math.sin(a) * v + w.vy * .25)
    }
    if (d.kick) { w.vx -= Math.cos(w.aim) * d.kick; w.vy -= Math.sin(w.aim) * d.kick }
    this.say('fire', w, { sound: d.sound })
  }

  launch(def, owner, x, y, vx, vy) {
    if (this.shots.length > 499) return
    const id = ++this.count
    this.log?.push(['l', id, def.key, this.worms.indexOf(owner), ...[x, y, vx, vy].map(v => Math.round(v * 100) / 100)])
    this.shots.push({ id, def, owner, x, y, vx, vy, t: 0, hops: 0, still: false, gone: false })
  }

  beam(w, d) {
    const dx = Math.cos(w.aim), dy = Math.sin(w.aim)
    const struck = new Set()
    let x = w.x, y = w.y - .5, left = d.through ?? 0
    for (let k = 0; k < d.beam; k++) {
      x += dx; y += dy
      const hit = this.worms.find(o => o !== w && !o.dead && Math.abs(o.x - x) <= 3 && Math.abs(o.y - y) <= 4)
      if (hit && !struck.has(hit)) {
        struck.add(hit)
        this.harm(hit, d.hit, w, dx * d.hit * .03, dy * d.hit * .03, d)
        if (!d.through) break
      }
      const c = this.at(x, y)
      if (c === DIRT && left > 0) { left--; if (left % 3 === 0) this.carve(x, y, 1.6) }
      else if (c) { this.carve(x, y, 1.5); this.bit(x, y, rand(-.7, .7), rand(-1, .2), 14, 0xff8ff5ff); break }
    }
    this.log?.push(['b', ...[w.x + dx * 5, w.y - .5 + dy * 5, x, y].map(Math.round), +!!d.through])
    this.beams.push({ x0: w.x + dx * 5, y0: w.y - .5 + dy * 5, x1: x, y1: y, t: 0, life: d.through ? 16 : 1, rail: !!d.through })
  }

  fly(s) {
    const d = s.def
    s.t++
    if (d.fuse && s.t >= d.fuse) return this.burst(s)
    if (d.life && s.t >= d.life) return d.blast ? this.burst(s) : void (s.gone = true)
    if (d.saw) return this.cut(s)
    if (d.hole && (s.still || s.t > d.hole)) return this.suck(s)
    if (d.near && s.t > d.arm && this.worms.some(w => !w.dead && !w.safe && Math.hypot(w.x - s.x, w.y - s.y) < d.near)) return this.burst(s)
    if (d.turn) this.seek(s)
    if (d.push) {
      const v = Math.hypot(s.vx, s.vy) || 1, to = Math.min(d.top, v + d.push)
      s.vx *= to / v; s.vy *= to / v
    }
    if (s.on) {
      if (!s.on.dead) { s.x = s.on.x; s.y = s.on.y - 2; return }
      s.on = null
      s.still = false
    }
    if (s.still) { if (d.stick ? this.at(s.hx, s.hy) : this.at(s.x, s.y + 1.5)) return; s.still = false }
    s.vy += d.grav
    if (d.smoke && s.t % 2) this.bit(s.x, s.y, rand(-.1, .1), rand(-.1, .1), rand(14, 30), 0, 'smoke')
    if (d.drop && s.t % d.drop[1] === 0) this.launch(PARTS[d.drop[0]], s.owner, s.x, s.y, s.vx * .15 + rand(-.3, .3), rand(-.2, .3))

    const n = Math.ceil(Math.max(Math.abs(s.vx), Math.abs(s.vy))) || 1
    for (let k = 0; k < n; k++) {
      const x = s.x + s.vx / n, y = s.y + s.vy / n
      // Thrown things pass worms, and only what's shot hits its owner later on.
      if (d.bounce === undefined || d.touch) for (const w of this.worms) {
        if (w.dead || w === s.owner && (s.t < 25 || !d.blast && !d.self || d.stick) || Math.abs(w.x - x) > 3.5 || Math.abs(w.y - y) > 4.5) continue
        s.x = x; s.y = y
        if (d.stick) { s.on = w; s.still = true; this.say('bounce', s); return }
        if (d.hit) this.harm(w, d.hit, s.owner, s.vx * (d.shove ?? .09), s.vy * (d.shove ?? .09), d)
        if (d.blast) return this.burst(s)
        if (d.fill) this.fill(x, y, d.fill)
        s.gone = true
        return
      }
      if (d.drill && this.at(x, y) === DIRT) this.carve(x, y, d.drill, 2)
      if (this.at(x, y)) {
        if (d.hole) { s.still = true; s.t = Math.max(s.t, d.hole); return }
        if (d.hops && ++s.hops > d.hops) { this.carve(x, y, 2, 2); s.gone = true; return }
        if (d.bounce === undefined) return this.land(s, x, y)
        if (d.bounce === 0) { s.vx = s.vy = 0; s.still = true; s.hx = x; s.hy = y; return }
        const hitX = this.at(x, s.y), hitY = this.at(s.x, y)
        if (hitX || !hitY) s.vx *= -d.bounce; else s.vx *= d.hops ? 1 : .85
        if (hitY || !hitX) s.vy *= -d.bounce; else s.vy *= d.hops ? 1 : .85
        if (Math.hypot(s.vx, s.vy) > .6) this.say('bounce', s)
        return
      }
      s.x = x; s.y = y
    }
  }

  // Out through the dirt, back to whoever threw it.
  cut(s) {
    const d = s.def, o = s.owner
    if (s.t > d.saw || s.back) {
      s.back = true
      const a = Math.atan2(o.y - s.y, o.x - s.x)
      s.vx += (Math.cos(a) * d.speed - s.vx) * .12
      s.vy += (Math.sin(a) * d.speed - s.vy) * .12
      if (o.dead || Math.hypot(o.x - s.x, o.y - s.y) < 7) { s.gone = true; return }
    }
    const x = s.x + s.vx, y = s.y + s.vy, c = this.at(x, y)
    if (c === ROCK) {
      if (s.back) { s.gone = true; return }
      s.back = true
      s.vx *= -1; s.vy *= -1
      this.say('bounce', s)
      return
    }
    if (c && s.t % 2) this.carve(x, y, d.dig, 1)
    s.x = x; s.y = y
    if (s.t % 7 === 0) for (const w of this.worms) if (w !== o && !w.dead && Math.abs(w.x - x) < 7 && Math.abs(w.y - y) < 8) this.harm(w, d.hit, o, s.vx * .1, s.vy * .1, d)
  }

  suck(s) {
    const d = s.def
    s.still = true
    s.vx = s.vy = 0
    const pull = (o, k) => {
      const dx = s.x - o.x, dy = s.y - o.y, far = Math.hypot(dx, dy)
      if (far > d.pull || far < 2) return
      const f = k * (1.15 - far / d.pull)
      o.vx += dx / far * f; o.vy += dy / far * f
    }
    for (const w of this.worms) if (!w.dead && !w.safe) pull(w, w === s.owner ? .07 : .15)
    for (const b of this.bits) pull(b, .22)
    for (const o of this.shots) if (o !== s && !o.def.hole && !o.on) pull(o, .1)
    if (s.t % 3 === 0) { const a = rand(0, Math.PI * 2), r = rand(20, 45); this.bit(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, 0, 0, 22, 0xffe08aff, 'mote') }
  }

  land(s, x, y) {
    const d = s.def
    if (d.blast) return this.burst(s)
    // Flames stay where they are for the rest of their time.
    if (d.look === 'flame') { s.vx = s.vy = 0; s.still = true; s.x -= Math.sign(x - s.x) * .5; return }
    if (d.fill) this.fill(s.x, s.y, d.fill)
    if (d.dig) this.carve(x, y, d.dig, 1)
    s.gone = true
  }

  seek(s) {
    let best = null, near = 200
    for (const w of this.worms) {
      const far = Math.hypot(w.x - s.x, w.y - s.y)
      if (w !== s.owner && !w.dead && far < near) { near = far; best = w }
    }
    if (!best) return
    const v = Math.hypot(s.vx, s.vy), a = Math.atan2(s.vy, s.vx), to = Math.atan2(best.y - s.y, best.x - s.x)
    const b = a + clamp(turn(a, to), -s.def.turn, s.def.turn)
    s.vx = Math.cos(b) * v; s.vy = Math.sin(b) * v
  }

  burst(s) {
    const d = s.def, r = d.blast
    s.gone = true
    this.carve(s.x, s.y, r, 16)
    this.blaze(s.x, s.y, r)
    const reach = r * 1.7
    for (const w of this.worms) {
      const dx = w.x - s.x, dy = w.y - s.y, far = Math.hypot(dx, dy)
      if (w.dead || far > reach) continue
      const k = Math.min(1, 1.25 * (1 - far / reach))
      this.harm(w, d.dmg * k, s.owner, dx / (far || 1) * k * 1.9, dy / (far || 1) * k * 1.9 - k * .5, d)
    }
    this.say('boom', s, { r })
    if (d.split) for (let k = 0; k < d.split[1]; k++) {
      const part = PARTS[d.split[0]], a = part.all ? (k + Math.random() * .6) / d.split[1] * Math.PI * 2 : rand(Math.PI, Math.PI * 2), v = part.speed * rand(.5, 1.3)
      this.launch(part, s.owner, s.x, s.y, Math.cos(a) * v, Math.sin(a) * v)
    }
  }

  // ---- everything else that moves

  bit(x, y, vx, vy, life, ink, kind = 'dirt') {
    if (this.bits.length > 700) this.bits.splice(0, 40)
    this.bits.push({ x, y, vx, vy, life, full: life, ink, kind })
  }

  bleed(w, amount, vx = 0, vy = 0) { for (let k = Math.min(10, 1 + amount / 4); k > 0; k--) this.blood(w.x, w.y, vx * .8, vy * .8, .9) }

  gore(w, vx = 0, vy = 0) {
    for (let k = 0; k < 60; k++) this.blood(w.x, w.y, vx, vy, 2.1)
    for (let k = 0; k < 9; k++) this.bit(w.x, w.y, rand(-1.8, 1.8), rand(-2.6, .4), rand(120, 220), w.ink, 'gib')
  }

  blaze(x, y, r) {
    this.booms.push({ x, y, r, t: 0 })
    for (let k = r; k > 0; k--) this.bit(x, y, rand(-1.6, 1.6), rand(-1.9, 1.1), rand(10, 26), 0, 'fire')
  }

  blood(x, y, vx, vy, v) { this.bit(x, y, vx + rand(-v, v) * .7, vy + rand(-v, v * .5), rand(40, 110), 0xff2020b8, 'blood') }

  drift() {
    for (const b of this.bits) {
      b.life--
      if (b.kind === 'smoke' || b.kind === 'fire' || b.kind === 'mote') { b.x += b.vx; b.y += b.vy; b.vx *= .93; b.vy *= .93; continue }
      b.vy += GRAVITY * .8
      const x = b.x + b.vx, y = b.y + b.vy
      if (this.at(x, y)) {
        if (b.kind === 'gib') { b.vx *= .5; b.vy *= -.4; if (Math.abs(b.vy) < .1) b.vy = 0; if (Math.random() < .3) this.stain(x, y); continue }
        if (b.kind === 'blood') this.stain(x, y)
        b.life = 0
        continue
      }
      b.x = x; b.y = y
    }
    this.bits = this.bits.filter(b => b.life > 0)
  }

  supply() {
    if (this.plenty && this.tick % (this.first ? 30 : this.plenty > 1 ? 200 : 480) === 0) this.drop()
    this.settle()
  }

  room() { return this.plenty > 1 ? 8 : 4 }

  // Levels can say where crates turn up.
  drop() {
    if (this.crates.length >= this.room()) return
    const { last } = this, free = this.spots.filter(([x, y]) => !(this.spots.length > 1 && last && Math.abs(last.x - x) < 9 && Math.abs(last.y - y) < 40) && !this.crates.some(c => Math.abs(c.x - x) < 14 && Math.abs(c.y - y) < 40))
    if (this.spots.length && !free.length) return
    for (let n = 0; n < 40; n++) {
      const [x, y] = free.length ? free[Math.random() * free.length | 0] : [Math.round(rand(20, W - 20)), Math.round(rand(20, H - 20))]
      if (free.length) this.carve(x, y, 6)
      else if (this.blocked(x, y) || n < 25 && this.worms.some(w => !w.dead && Math.hypot(w.x - x, w.y - y) < 70)) continue
      const c = { id: ++this.count, x, y, vy: 0, kind: CRATES[Math.random() * CRATES.length | 0], gone: false }
      this.crates.push(c)
      this.log?.push(['k', c.id, x, y, c.kind])
      return
    }
  }

  settle() {
    for (const c of this.crates) {
      if (this.at(c.x - 2, c.y + 4) || this.at(c.x + 2, c.y + 4)) { c.vy = 0; continue }
      c.vy = Math.min(.95, c.vy + GRAVITY)
      c.y += c.vy
    }
    this.crates = this.crates.filter(c => !c.gone)
  }
}
