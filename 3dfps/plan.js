// How a battlefield is laid out. The ground stays, what stands on it is new for
// every seed, but always by the same idea, the one of the old arena shooters:
//
//   two ends, and from one to the other
//   three lanes on the ground, each with its own feeling: long, middling, close,
//   one or two high ways over the roofs, one or two low ways underneath,
//   cuts across all of it, where one lane sees into the next,
//   and mostly, but not always, something in the middle worth holding.
//
// Only one half gets planned. The other is the same turned by half a turn, or
// mirrored, so that both teams have it equally far to everywhere. What stands
// around for cover, and how it looks, is different on each side.
import { YELLOW, DARK } from './build.js'
import { dice } from './shared.js'
import { house } from './house.js'
import { cover, pick, between, weigh } from './props.js'

const SIDES = ['n', 's']
const step = v => Math.round(v * 4) / 4

// o: long (half of it, with the ends), field (half, without them), side (half),
// out and mid: how wide the lanes are, seg and cut: how long the pieces and the
// gaps between them are, top: height of the roofs, middles, kinds, low, theme.
export function field(b, o) {
  const { r } = b, turn = r() < .5, R = (l) => step(between(r, l[0], l[1])), top = o.top ?? 4
  const flip = f => { const seed = r() * 1e9 | 0; b.r = dice(seed); f(1); b.r = dice(seed); b.turned(-1, turn ? -1 : 1, () => f(-1)); b.r = r }
  const middle = pick(r, o.middles), T = o.theme

  // ---- along x: pieces with cuts between them
  const segs = []
  let x0 = middle ? middle.m : R(o.cut) / 2, first = x0, x = x0
  {
    let rest = o.field - x0
    const cuts = [], count = [1, 2, 3, 4].filter(n => { const l = (rest - (middle ? n + 1 : n) * (o.cut[0] + o.cut[1]) / 2) / n; return l >= o.seg[0] && l <= o.seg[1] }), n = count.length ? pick(r, count) : 1
    for (let i = 0; i < (middle ? n + 1 : n); i++) cuts.push(R(o.cut))
    rest -= cuts.reduce((p, c) => p + c, 0)
    const parts = Array.from({ length: n }, () => between(r, .85, 1.15)), sum = parts.reduce((p, c) => p + c, 0)
    if (middle) { x += cuts.shift() }
    for (let i = 0; i < n; i++) { const l = step(rest * parts[i] / sum); segs.push({ x1: x, x2: i === n - 1 ? o.field - cuts[i] : x + l }); x = segs[i].x2 + cuts[i] }
  }
  const home = { x1: o.field, x2: o.field + R(o.home), home: true }
  const all = [...segs, home], lanes = r() < .5 ? ['long', 'mid', 'close'] : r() < .5 ? ['close', 'long', 'mid'] : ['mid', 'long', 'close']

  // ---- across: where the lanes are in each piece, and between them the rows
  let c = 0
  const highs = turn && !middle?.high || r() < .62 ? ['n', 's'] : [pick(r, SIDES)]
  // Turned by half, both sides of the middle belong to somebody's high way.
  const top2 = turn ? SIDES : highs
  const lay = (s, c, w, n, sOut) => { s.c = c; s.n = { z1: -o.side + n, z2: c - w }; s.s = { z1: c + w, z2: o.side - sOut } }
  for (const s of segs) {
    const w = R(o.mid) / 2
    c = Math.max(-o.sway, Math.min(o.sway, c + pick(r, [-1, 0, 1]) * step(between(r, o.sway * .4, o.sway * .8))))
    lay(s, c, w, R(o.out), R(o.out))
  }
  lay(home, step(c / 2), R(o.mid) / 2, R(o.out), R(o.out))
  const core = middle && { x1: -middle.m, x2: middle.m, mid: true }
  if (core) { const w = R(o.out); lay(core, 0, middle.w, Math.min(w, o.side - middle.w - 5.5), Math.min(w, o.side - middle.w - 5.5)) }

  // ---- what stands in each place
  const blocks = [], add = (s, row, kind, more) => { const p = { x1: s.x1, x2: s.x2, ...s[row], row, kind, high: (s.mid ? top2 : highs).includes(row), gaps: [], busy: { n: [], s: [], w: [], e: [] }, ways: { w: [], e: [], n: [], s: [] }, seg: s, ...more }; p.h1 = p.z1; p.h2 = p.z2; p.edge = weigh(r, [['wall', 3], ['rail', 2], ['low', 1]]); s[row].block = p; blocks.push(p); return p }
  for (const row of SIDES) {
    let last = ''
    for (const s of [...segs, ...core ? [core] : []]) {
      if (s[row].z2 - s[row].z1 < 4.6) continue
      let kind = weigh(r, (s.mid ? top2 : highs).includes(row) ? o.kinds.high : o.kinds.low)
      if (kind === last) kind = weigh(r, (s.mid ? top2 : highs).includes(row) ? o.kinds.high : o.kinds.low)
      if (kind === 'house' && (s.x2 - s.x1 < 5.5 || s[row].z2 - s[row].z1 < 5.5)) kind = 'frame'
      if (last !== 'house' && s === segs[segs.length - 1] && !segs.some(q => q[row].block?.kind === 'house') && s[row].z2 - s[row].z1 >= 5.5) kind = 'house'
      last = kind
      add(s, row, kind)
    }
  }
  // The ends: one large house, or one on each side of the middle lane.
  const keep = r() < o.keep
  if (keep) {
    const k = Math.max(...highs.map(h => { const l = segs[segs.length - 1][h]; return Math.min(o.side - o.out[0], (h === 'n' ? -l.z2 : l.z1) + 4.2) }), R(o.keepSide)), p = { z1: -k, z2: k }
    home.n = home.s = p
    add(home, 'n', 'house', { high: true, home: true })
  } else for (const row of SIDES) { if (home[row].z2 - home[row].z1 < 8.8) { if (row === 'n') home.n.z2 = home.n.z1 + 8.8; else home.s.z1 = home.s.z2 - 8.8 } add(home, row, 'house', { high: true, home: true }) }

  // ---- high up: from roof to roof, over the cuts
  const wide = 1.2, bridges = [], link = (p, s, x1, x2, both) => {
    const lo = Math.max(p.h1, s.h1) + 1.6, hi = Math.min(p.h2, s.h2) - 1.6
    if (hi < lo) return false
    const z = step(between(r, lo, hi))
    bridges.push({ x1, x2, z1: z - wide, z2: z + wide })
    p.gaps.push(['e', z - wide, z + wide]); p.ways.e.push(z)
    if (!both) { s.gaps.push(['w', z - wide, z + wide]); s.ways.w.push(z) }
    return z
  }
  const narrow = p => { if (p.kind !== 'over') return; const h = p.seg === segs[segs.length - 1] ? home[p.row].block : p, z = step(between(r, Math.max(p.z1, h.z1 + .8) + 1.4, Math.min(p.z2, h.z2 - .8) - 1.4)); p.h1 = Math.max(p.z1, z - 2.4); p.h2 = Math.min(p.z2, z + 2.4) }
  for (const p of blocks) narrow(p)
  const crossing = []
  for (const row of highs) {
    for (let i = 0; i < all.length - 1; i++) { const p = all[i][row].block, s = all[i + 1][row].block; if (p && s) link(p, s, all[i].x2, all[i + 1].x1) }
    const near = segs[0][row].block, far = segs[0][turn ? (row === 'n' ? 's' : 'n') : row].block
    if (core && core[row].block && near && (!turn || core[row === 'n' ? 's' : 'n'].block)) {
      // The one in the middle gets a way from both sides. Seen from the other
      // half it may be the other row.
      const p = core[row].block, lo = Math.max(p.h1, near.h1) + 1.6, hi = Math.min(p.h2, near.h2) - 1.6
      if (hi >= lo) {
        const z = step(between(r, lo, hi)), q = turn ? core[row === 'n' ? 's' : 'n'].block : p, v = turn ? -z : z
        bridges.push({ x1: core.x2, x2: segs[0].x1, z1: z - wide, z2: z + wide })
        near.gaps.push(['w', z - wide, z + wide]); near.ways.w.push(z)
        p.gaps.push(['e', z - wide, z + wide]); p.ways.e.push(z); q.gaps.push(['w', v - wide, v + wide]); q.ways.w.push(v)
      }
    } else if (!core && near && far) {
      const a = turn ? -far.h2 : far.h1, e = turn ? -far.h1 : far.h2, lo = Math.max(near.h1, a) + 1.6, hi = Math.min(near.h2, e) - 1.6
      if (hi >= lo && !(turn && row === 's')) {
        const z = step(between(r, lo, hi))
        crossing.push({ x1: -first, x2: first, z1: z - wide, z2: z + wide })
        near.gaps.push(['w', z - wide, z + wide]); near.ways.w.push(z)
        if (turn) { far.gaps.push(['w', -z - wide, -z + wide]); far.ways.w.push(-z) }
        if (turn) crossing.push({ x1: -first, x2: first, z1: -z - wide, z2: -z + wide })
      }
    }
  }
  // What is in the middle may have high ways to the roofs beside it.
  const spans = []
  if (core && middle.high) for (const row of top2) {
    const p = core[row].block
    if (!p) continue
    const x = middle.hx ?? 0, n = row === 'n' 
    { const at = x, s = p; spans.push({ x: at, z1: n ? s.h2 : middle.w - middle.edge, z2: n ? -(middle.w - middle.edge) : s.h1, n }); s.gaps.push([n ? 's' : 'n', at - wide, at + wide]); s.ways[n ? 's' : 'n'].push(at) }
  }

  // ---- ways up: at the ends, and one near the middle for each high way
  const up = (p, sides) => {
    for (const side of sides) {
      const X = side === 'n' || side === 's', a = X ? p.x1 : p.z1, e = X ? p.x2 : p.z2, len = Math.round(top / .25) * .36, all = len + 1.5
      if (p.kind === 'over' && !X) continue
      const at = side === 'n' ? p.h1 : side === 's' ? p.h2 : side === 'w' ? p.x1 : p.x2
      if (p.kind === 'over' && (side === 'n' ? p.h1 - p.z1 < 2.3 && p.h1 > p.z1 : p.z2 - p.h2 < 2.3 && p.h2 < p.z2)) continue
      const near = p.gaps.filter(g => g[0] === side)
      if (e - a >= all + .3 && r() < .72) {
        const fwd = r() < .5, lo = step(between(r, a, e - all)), s = fwd ? lo : lo + all, t = fwd ? lo + len : lo + 1.5
        const land = [fwd ? lo + len : lo, fwd ? lo + all : lo + 1.5]
        if (near.some(g => g[1] < land[1] + .1 && g[2] > land[0] - .1) || near.length) continue
        p.busy[side].push([lo - .6, lo + all]); p.gaps.push([side, ...land]); p.ways[side].push((land[0] + land[1]) / 2)
        p.stairs = { side, at, s, fwd, land, lo, hi: lo + all }
        return true
      }
      if (near.length) continue
      const l = step(between(r, a + 1.4, e - 1.4))
      p.busy[side].push([l - .9, l + .9]); p.gaps.push([side, l - .6, l + .6]); p.ways[side].push(l)
      p.ladder = { side, at, l }
      return true
    }
    return false
  }
  for (const p of blocks) if (p.home) { if (r() < .4 && Math.max(p.x2 - p.x1, p.z2 - p.z1) > 9) p.inner = true; if (!p.inner || r() < .5) up(p, ['e']) }
  for (const row of highs) {
    const s = segs[r() < .7 ? 0 : segs.length - 1], p = s[row].block, q = core?.[row].block
    if (p) { if (p.kind === 'house' && r() < .35 && Math.max(p.x2 - p.x1, p.z2 - p.z1) > 8.6) p.inner = true; else up(p, r() < .6 ? [row === 'n' ? 's' : 'n', row] : [row, row === 'n' ? 's' : 'n']) }
    if (q && r() < .5) up(q, [row, row === 'n' ? 's' : 'n'])
  }
  for (const p of blocks) if (!p.high && p.kind === 'house' && r() < .45) { p.lone = true; up(p, r() < .5 ? ['n', 's'] : ['s', 'n']) }

  // ---- below
  const low = o.low && lowPlan(r, o, { turn, segs, first, home, core, middle })

  // ================ from here on it gets built

  const ground = (p, y = 0) => b.take(p.x1, p.z1, p.x2, p.z2, y - .4, y + 3.4, 'house')
  const put = p => {
    const w = T.walls[b.q() * T.walls.length | 0], y = top
    // The way over the roof stays free.
    if (p.high || p.lone) {
      const m = (p.x1 + p.x2) / 2, h = .8, west = p.ways.w[0], east = p.ways.e[0], zs = [...p.ways.w, ...p.ways.e], mid = zs[0] ?? (p.h1 + p.h2) / 2
      if (west !== undefined) b.take(p.x1, west - h, m + h, west + h, y, y + 2.2, 'way')
      if (east !== undefined) b.take(m - h, east - h, p.x2, east + h, y, y + 2.2, 'way')
      if (west !== undefined && east !== undefined) b.take(m - h, Math.min(west, east) - h, m + h, Math.max(west, east) + h, y, y + 2.2, 'way')
      for (const v of p.ways.n) b.take(v - h, p.h1, v + h, mid + h, y, y + 2.2, 'way')
      for (const v of p.ways.s) b.take(v - h, mid - h, v + h, p.h2, y, y + 2.2, 'way')
      if (p.home && !zs.length) b.take(p.x1 + 1, mid - h, p.x2, mid + h, y, y + 2.2, 'way')
    }
    if (p.stairs) stair(p, y)
    if (p.ladder) { const { side, at, l } = p.ladder, k = side === 'n' || side === 'w' ? -.5 : .5, dir = { n: 's', s: 'n', w: 'e', e: 'w' }[side]; side === 'n' || side === 's' ? b.ladder(l, at + k, dir, 0, y) : b.ladder(at + k, l, dir, 0, y) }
    if (p.kind === 'house') {
      const c = p.seg.c, lane = p.row === 'n' ? 's' : 'n', any = null, out = p.row === 'n' ? 'n' : 's'
      const doors = p.home ? { w: [any, any], e: [any, ...p.z2 - p.z1 > 12 ? [any] : []], n: [any], s: [any] } : { w: [any], e: [any], [lane]: [any, ...p.x2 - p.x1 > 11 ? [any] : []], [out]: b.r() < .8 ? [any] : [] }
      ground(p)
      const h = house(b, { x1: p.x1, z1: p.z1, x2: p.x2, z2: p.z2, h: top - .4, m: T.wallM, c: w[0], c2: w[1], roofM: T.roofM, roofC: T.roofC, doors, busy: p.busy, gaps: p.gaps, inner: p.inner, kinds: rooms(b, p.home), edge: p.edge, windows: p.home ? .5 : .68 })
      if (p.high || p.lone) roof(p, y)
      b.nest(...near(p, y))
      return h
    }
    if (p.kind === 'frame' || p.kind === 'over') {
      const whole = p.kind === 'frame', z1 = p.h1, z2 = p.h2
      b.slab(p.x1, z1, p.x2, z2, y, .3, whole ? T.roofM : 'grate', whole ? T.roofC : '#c9ced0')
      const n = Math.max(1, Math.round((p.x2 - p.x1) / 6))
      for (let i = 0; i <= n; i++) for (const z of [z1 + .25, z2 - .25]) { const x = p.x1 + .25 + (p.x2 - p.x1 - .5) * i / n; b.box(x - .17, 0, z - .17, x + .17, y - .3, z + .17, 'steel', T.post); b.take(x - .25, z - .25, x + .25, z + .25, 0, y, 'post') }
      for (const z of [z1 + .25, z2 - .25]) b.look(p.x1, y - .6, z - .1, p.x2, y - .3, z + .1, 'steel', T.post)
      b.fence(p.x1 + .06, z1 + .06, p.x2 - .06, z2 - .06, y, p.gaps, (...a) => b.rail(...a, T.rail))
      if (whole) { b.lamp((p.x1 + p.x2) / 2, y - .3, (z1 + z2) / 2, .8); cover(b, p.x1 + .3, p.z1 + .3, p.x2 - .3, p.z2 - .3, { l: T.under, per: 17, gap: 1.4 }); roof(p, y) }
      else { stack(p, 1); if (b.r() < .6) cover(b, p.x1 + .2, z1 + .15, p.x2 - .2, z2 - .15, { y, l: T.walk, per: 20, gap: 1.3, most: 2 }) }
      b.nest((p.x1 + p.x2) / 2, y, (z1 + z2) / 2); b.spot((p.x1 + p.x2) / 2, y, (z1 + z2) / 2)
      return
    }
    stack(p, p.kind === 'pile' ? 2 : 3)
  }
  const rooms = (b, home) => { const l = T.rooms.slice(), n = []; while (n.length < 3) n.push(l.splice(b.q() * l.length | 0, 1)[0]); return home ? [...T.homeRooms, ...n] : n }
  const near = (p, y) => { const n = p.ways.n[0] ?? p.ways.s[0] ?? (p.x1 + p.x2) / 2; return [Math.max(p.x1 + 1, Math.min(p.x2 - 1, n)), y, (p.h1 + p.h2) / 2] }

  function stair(p, y) {
    const { side, at, fwd, s, land, lo, hi } = p.stairs, X = side === 'n' || side === 's', k = side === 'n' || side === 'w' ? -1 : 1, off = at + k * 1.2, e = at + k * 2.25
    if (X) { b.stairs(s, off, fwd ? 'e' : 'w', 0, y, 2); b.take(lo - 1, Math.min(at, e), hi + (fwd ? 0 : 1), Math.max(at, e), 0, y + 2, 'way'); b.slab(land[0], Math.min(at, e), land[1], Math.max(at, e), y, .25, 'grate', '#c9ced0'); b.rail(land[0], e, land[1], e, y, T.rail); const v = fwd ? land[1] : land[0]; b.rail(v, at, v, e, y, T.rail); b.box((land[0] + land[1]) / 2 - .1, 0, e - k * .2 - .1, (land[0] + land[1]) / 2 + .1, y - .25, e - k * .2 + .1, 'steel', T.post) }
    else { b.stairs(off, s, fwd ? 's' : 'n', 0, y, 2); b.take(Math.min(at, e), lo - 1, Math.max(at, e), hi + (fwd ? 0 : 1), 0, y + 2, 'way'); b.slab(Math.min(at, e), land[0], Math.max(at, e), land[1], y, .25, 'grate', '#c9ced0'); b.rail(e, land[0], e, land[1], y, T.rail); const v = fwd ? land[1] : land[0]; b.rail(at, v, e, v, y, T.rail); b.box(e - k * .2 - .1, 0, (land[0] + land[1]) / 2 - .1, e - k * .2 + .1, y - .25, (land[0] + land[1]) / 2 + .1, 'steel', T.post) }
  }

  // On a roof: a hut now and then, and things to hide behind.
  function roof(p, y) {
    const x1 = p.x1 + .35, x2 = p.x2 - .35, z1 = p.h1 + .35, z2 = p.h2 - .35
    if (o.huts && p.kind === 'house' && b.r() < o.huts) for (let i = 0; i < 30; i++) {
      const w = step(between(b.r, 4.2, 6)), d = step(between(b.r, 3.6, 5)), x = step(between(b.r, x1 + .9, x2 - w - .9)), z = step(between(b.r, z1 + .9, z2 - d - .9))
      if (x < x1 + .8 || z < z1 + .8 || !b.free(x - .1, z - .1, x + w + .1, z + d + .1, y + .1, y + 3)) continue
      const c = T.walls[b.q() * T.walls.length | 0], side = pick(b.r, ['n', 's']), v = side === 'n' ? z : z + d, l = x + w / 2, reach = b.r() < .6 && (side === 'n' ? v - 1.5 > z1 : v + 1.5 < z2) && b.free(l - 1, side === 'n' ? v - 1.4 : v, l + 1, side === 'n' ? v : v + 1.4, y + .1, y + 3)
      b.take(x, z, x + w, z + d, y, y + 4, 'house')
      house(b, { x1: x, z1: z, x2: x + w, z2: z + d, y, h: 2.9, open: true, m: T.wallM, c: c[1], c2: c[0], roofM: T.roofM, roofC: T.roofC, doors: { w: [null], e: [null], [side === 'n' ? 's' : 'n']: b.r() < .5 ? [null] : [] }, gaps: reach ? [[side, l - .6, l + .6]] : [], busy: { [side]: [[l - 1, l + 1]] }, edge: 'low', kinds: ['control', 'store', 'office'], windows: .9 })
      if (reach) { b.ladder(l, v + (side === 'n' ? -.5 : .5), side === 'n' ? 's' : 'n', y, y + 3.3); b.nest(l, y + 3.3, z + d / 2) }
      break
    }
    cover(b, x1, z1, x2, z2, { y, l: T.roof, per: 26, gap: 1.35, most: 6 })
    b.spot(...near(p, y))
  }

  // Containers and tanks, close together: no way through, but around.
  function stack(p, most) {
    const x1 = p.x1, x2 = p.x2, w = x2 - x1, d = p.z2 - p.z1
    if (T.stack === 'tanks' ? b.r() < .8 : b.r() < .35 && most > 1 && Math.min(w, d) > 4.6) {
      const n = Math.max(1, Math.floor(w / 4.9)), R = Math.min(2.3, w / n / 2 - .2, d / 2 - .3), c = pick(b.q, T.tanks), h = most > 1 ? 5.4 : 2.6
      for (let i = 0; i < n; i++) { const x = x1 + w * (i + .5) / n, z = (p.z1 + p.z2) / 2; if (!b.open(x - R, z - R, x + R, z + R, .1, 2.6)) continue; b.tube(x, 0, z, x, h, z, R, 'paint', c, { solid: true, sides: 20 }); b.tube(x, h, z, x, h + .5, z, R, 'paint', c, { sides: 20, r2: .4 }); b.tube(x, h * .74, z, x, h * .74 + .25, z, R + .03, 'paint', pick(b.q, T.bands), { sides: 20, cap: false }); b.take(x - R, z - R, x + R, z + R, 0, h, 'house') }
      if (n > 1) b.tube(x1 + w * .5 / n, .5, p.z1 + d / 2, x2 - w * .5 / n, .5, p.z1 + d / 2, .28, 'paint', pick(b.q, T.bands), { sides: 8 }), b.box(x1 + w * .5 / n, 0, p.z1 + d / 2 - .4, x2 - w * .5 / n, .85, p.z1 + d / 2 + .4)
      cover(b, x1, p.z1, x2, p.z2, { l: T.small, per: 26, gap: 1.4, most: 2 })
      return
    }
    const X = w >= 6.2, L = 6.15, W = 2.5, nx = Math.max(1, Math.floor(w / (X ? L : W))), nz = Math.max(1, Math.floor(d / (X ? W : L))), px = w / nx, pz = d / nz
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const edge = j === 0 || j === nz - 1, tall = most > 1 && b.r() < .5 ? 2 : 1
      if (!edge && b.r() < .12 || nz * nx > 2 && b.r() < .1) continue
      const x = x1 + px * (i + .5), z = p.z1 + pz * (j + .5), a = X ? 3.05 : 1.22, c = X ? 1.22 : 3.05
      if (!b.open(x - a, z - c, x + a, z + c, .1, 2.6)) continue
      for (let k = 0; k < tall; k++) b.container(x, k * 2.6, z, X ? 'x' : 'z', pick(b.q, T.boxes), tall === 1 && most > 1 && b.r() < .3)
      b.take(x - a, z - c, x + a, z + c, 0, tall * 2.6, 'house')
    }
  }

  const bridge = p => {
    b.slab(p.x1, p.z1, p.x2, p.z2, top, .25, 'grate', '#c9ced0')
    b.rail(p.x1, p.z1 + .05, p.x2, p.z1 + .05, top, T.rail); b.rail(p.x1, p.z2 - .05, p.x2, p.z2 - .05, top, T.rail)
    for (const z of [p.z1 + .1, p.z2 - .1]) b.look(p.x1, top - .5, z - .07, p.x2, top - .25, z + .07, 'steel', T.post)
    b.spot((p.x1 + p.x2) / 2, top, (p.z1 + p.z2) / 2)
  }

  // Everything that takes ground first, so that cover knows where not to be.
  if (low) low.dig(b, flip)
  if (core) {
    middle.build(b, { turn, T, spans, wide })
    for (const s of spans) {
      const go = () => { b.slab(s.x - wide, s.z1, s.x + wide, s.z2, top, .25, 'grate', '#c9ced0'); b.rail(s.x - wide + .05, s.z1, s.x - wide + .05, s.z2, top, T.rail); b.rail(s.x + wide - .05, s.z1, s.x + wide - .05, s.z2, top, T.rail); b.spot(s.x, top, (s.z1 + s.z2) / 2) }
      go()
    }
    for (const row of SIDES) if (core[row].block) put(core[row].block)
  }
  for (const p of crossing) bridge(p)
  flip(() => {
    for (const p of blocks) if (!p.seg.mid) put(p)
    for (const p of bridges) bridge(p)
  })
  if (low) low.build(b, flip, T)

  // ---- the lanes: one line through each stays open, the rest gets cover
  const LANES = [['n', s => [-o.side, s.n.z1]], ['mid', s => [s.n.z2, s.s.z1]], ['s', s => [s.s.z2, o.side]]]
  const strips = segs.map(() => LANES.map((_, i) => r()))
  const homes = r()
  flip(side => {
    const cuts = []
    let last = first
    for (const s of all) { cuts.push([last, s.x1]); last = s.x2 }
    if (!middle) cuts[0] = [0, segs[0].x1]
    for (const [p, q] of cuts) { const x = Math.max(p + .9, (p + q) / 2); if (q - p > 1.7) b.take(p ? x - .85 : 0, -o.side + .4, p ? x + .85 : .9, o.side - .4, 0, 2, 'way'); b.spot(p ? x : 0, 0, -o.side + 3); b.spot(p ? x : 0, 0, o.side - 3) }
    segs.forEach((s, i) => LANES.forEach(([, at], k) => {
      const [z1, z2] = at(s), kind = lanes[k], t = kind === 'long' ? .5 + (k - 1) * -.25 : kind === 'mid' ? .25 + strips[i][k] * .5 : i % 2 ? .2 : .8, z = z1 + .9 + (z2 - z1 - 1.8) * t
      b.take(s.x1 - 1, z - .85, s.x2 + 1, z + .85, 0, 2, 'way')
      cover(b, s.x1 - .6, z1 + .1, s.x2 + .6, z2 - .1, { l: T[kind], per: kind === 'long' ? 34 : kind === 'mid' ? 25 : 18, gap: 1.45 })
      b.spot((s.x1 + s.x2) / 2, 0, z)
    }))
    cuts.forEach(([p, q], i) => { if (q - p > 4 && (p || middle)) cover(b, p + .1, -o.side + .1, q - .1, o.side - .1, { l: T.small, per: 40, gap: 1.4 }) })
    // Behind the houses at the ends is where people come in.
    const X = home.x2, E = o.long - .4, starts = []
    for (let z = -o.side + 2; z <= o.side - 2; z += 2.6) for (const x of E - X > 6 ? [E - 1.4, X + 2.8] : [E - 1.4]) if (b.free(x - .8, z - .8, x + .8, z + .8, 0, 2)) { starts.push([x, z]); b.take(x - .9, z - .9, x + .9, z + .9, 0, 2, 'way') }
    // Not to be seen from far along the outer lanes.
    const shield = (x, z, along) => {
      const [w, d] = along === 'x' ? [3.1, 1.25] : [1.25, 3.1]
      if (!b.free(x - w, z - d, x + w, z + d, 0, 3)) return
      b.container(x, 0, z, along, pick(b.q, T.boxes)); b.take(x - w, z - d, x + w, z + d, 0, 3)
    }
    // Two in a row, one at each side of the lane, so that one has to go around.
    for (const [z1, z2, s] of [[-o.side, home.n.z1, -1], [home.s.z2, o.side, 1]]) {
      const inner = s < 0 ? z2 - 1.35 : z1 + 1.35, outer = s < 0 ? z1 + 1.35 : z2 - 1.35
      if (z2 - z1 > 3.9) { shield(home.x1 + 1.4, inner, 'x'); shield(home.x2 + 1, outer, 'x') }
      if (z2 - z1 > 7) { shield(home.x1 + 1.4, inner + s * 2.5, 'x'); shield(home.x2 + 1, outer - s * 2.5, 'x') }
    }
    if (!keep) { const z = (home.n.z2 + home.s.z1) / 2, g = home.s.z1 - home.n.z2, m = (home.x1 + home.x2) / 2; if (g > 7.6) shield(m, z, 'z'); else { shield(m - 2.6, home.n.z2 + 1.35, 'x'); shield(m + 2.6, home.s.z1 - 1.35, 'x') } }
    if (!keep) cover(b, home.x1 + .4, home.n.z2 + .1, home.x2 - .4, home.s.z1 - .1, { l: T.close, per: 30, gap: 1.6 })
    cover(b, home.x1 - .4, -o.side + .1, E, home.n.z1 - .1, { l: T.mid, per: 34, gap: 1.5 }); cover(b, home.x1 - .4, home.s.z2 + .1, E, o.side - .1, { l: T.mid, per: 34, gap: 1.5 })
    cover(b, X + .3, -o.side + .1, E, o.side - .1, { l: T.small, per: 34, gap: 1.5 });
    (side > 0 ? (o.starts[2]) : o.starts[1]).push(...starts.map(([x, z]) => [x * b.fx, 0, z * b.fz]))
  })
  if (core && middle.around) for (const v of [-1, 1]) middle.around(b, v, T)
  if (core) for (const [z1, z2] of [[-o.side, core.n.z1], [core.s.z2, o.side]]) cover(b, core.x1 + .2, z1 + .1, core.x2 - .2, z2 - .1, { l: T.mid, per: 24, gap: 1.5 })
  return { turn, middle, segs, core, home, first, highs, keep, lanes, low }
}

// ---- the ways below: along the lanes, or one that changes sides in the middle
export function lowPlan(r, o, { turn, segs, home, core, middle, first }) {
  const { y, style } = o.low, H = -y, len = Math.round(H / .25) * .36, zs = o.low.at, w = o.low.wide ?? 1.6
  const how = turn ? r() < .5 ? 'both' : 'cross' : r() < .6 ? 'both' : 'one'
  const lines = how === 'both' ? [-zs, zs] : [pick(r, [-zs, zs])]
  const link = how === 'cross' || how === 'both' && r() < .65, end = step(o.field - between(r, .5, 3) - (home.x1 - segs[segs.length - 1].x2) * .3)
  const rooms = segs.map(s => r() < o.low.rooms ? { x1: Math.max(s.x1, 3), x2: Math.min(s.x2, Math.max(s.x1, 3) + 9.5, end - 1.5) } : null).filter(s => s && s.x2 - s.x1 > 5.5)
  // Up in between, by a ladder through a hole.
  const cuts = [...core ? [(core.x2 + segs[0].x1) / 2] : [], ...segs.slice(1).map((s, i) => (segs[i].x2 + s.x1) / 2)].filter(x => (x < end - 2.4 || x > end + len + 2.4) && !rooms.some(a => x > a.x1 - 1 && x < a.x2 + 1)), hatch = cuts.length && r() < .8 ? step(pick(r, cuts)) : null
  const inwards = z => z < 0 ? 's' : 'n', hx = hatch, holes = []
  const each = f => lines.forEach(z => f(z))
  return {
    lines, link, end, len, hatch, how,
    // Tells where the ground has holes, and keeps them free.
    holes() {
      const l = []
      const add = (x1, z1, x2, z2) => { l.push([Math.min(x1, x2), Math.min(z1, z2), Math.max(x1, x2), Math.max(z1, z2)]) }
      for (const [fx, fz] of [[1, 1], [-1, turn ? -1 : 1]]) each(z => {
        add(end * fx, (z - 1.15) * fz, (end + len) * fx, (z + 1.15) * fz)
        if (hx !== null) { const d = z < 0 ? 1 : -1; add((hx - .75) * fx, (z - d * .8) * fz, (hx + .75) * fx, (z + d * .5) * fz) }
      })
      return l
    },
    dig(b, flip) {
      flip(() => each(z => {
        b.take(end - .3, z - 1.3, end + len + 1.6, z + 1.3, 0, 2.6, 'way')
        if (hx !== null) b.take(hx - 1, z - 1.6, hx + 1, z + 1.8, 0, 2.6, 'way')
      }))
    },
    build(b, flip, T) {
      const tunnel = style === 'tunnel', c = o.low.c || '#c9ced0', m = o.low.m || 'grate', ceil = y + H - .5
      const side = (x1, x2, z, open = []) => {
        const l = open.filter(([a, e]) => a < x2 && e > x1).sort((p, q) => p[0] - q[0])
        let a = x1
        const seg = (p, q) => { if (q - p > .05) tunnel ? b.box(p, y, z - .15, q, ceil, z + .15, o.low.wall, T.walls[0][1]) : b.rail(p, z, q, z, y, T.rail) }
        for (const [p, q] of l) { seg(a, p); a = q }
        seg(a, x2)
      }
      flip(s => {
        each(z => {
          const zin = z < 0 ? z + w : z - w, zout = z < 0 ? z - w : z + w
          b.slab(0, z - w, end + .1, z + w, y, .25, m, c)
          const cross = link ? [[-1, 1.3]] : [], rm = rooms.map(a => [a.x1, a.x2])
          side(0, end, zin, [...cross, ...rm]); side(0, end, zout, this.pier ? [...rm, [this.pier - .75, this.pier + .75]] : rm)
          if (tunnel) for (const v of [z - 1.15, z + 1.15]) b.box(end, y, v - .15, end + len, ceil, v + .15, o.low.wall, T.walls[0][1])
          if (tunnel) b.box(end + len, y, z - 1.3, end + len + .3, ceil, z + 1.3, o.low.wall, T.walls[0][1])
          if (tunnel || w > 1.2) for (const v of [-1, 1]) if (w - 1.1 > .05) side2(b, tunnel, end, z + v * (w + 1.1) / 2, w - 1.1, y, ceil, o, T)
          b.stairs(end, z, 'e', y, 0, 2.1)
          b.rail(end, z - 1.15, end + len, z - 1.15, 0, T.rail); b.rail(end, z + 1.15, end + len, z + 1.15, 0, T.rail); b.rail(end, z - 1.15, end, z + 1.15, 0, T.rail)
          if (hx !== null) { const d = z < 0 ? 1 : -1; b.ladder(hx, z, d > 0 ? 's' : 'n', y, 0); b.rail(hx - .75, z - d * .8, hx + .75, z - d * .8, 0, T.rail); b.rail(hx - .75, z - d * .8, hx - .75, z + d * .45, 0, T.rail); b.rail(hx + .75, z - d * .8, hx + .75, z + d * .45, 0, T.rail) }
          for (const a of rooms) {
            const z1 = Math.max(-o.side - 1, z - 3.6), z2 = Math.min(o.side + 1, z + 3.6)
            house(b, { x1: a.x1, z1, x2: a.x2, z2, y, h: H - .5, roof: false, floor: tunnel ? 'concrete' : 'plate', m: T.wallM, c: pick(b.q, T.walls)[1], doors: { w: [z], e: [z] }, kinds: ['pumps', 'power', 'store'], windows: tunnel ? 0 : .7, open: true })
          }
          b.take(0, z - .6, end + len, z + .6, y, y + 2.4, 'way')
          for (let x = 2; x < end; x += tunnel ? 6 : 9) if (!rooms.some(a => x > a.x1 - .5 && x < a.x2 + .5)) b.lamp(x, ceil, z + (tunnel ? 0 : .9), tunnel ? 1 : .8)
          if (w > 1.5) cover(b, 1.5, z - w + .1, end - 1, z + w - .1, { y, l: T.below, per: 26, gap: 1.05, most: 5 })
          if (!tunnel) for (let x = 5; x < end; x += 8) for (const v of [z - w, z + w]) b.beam(x, y, v, x, -.5, v, .12, DARK)
          b.spot(end * .3, y, z); b.spot(end * .75, y, z)
        })
      })
      if (link) {
        const a = -zs + w, e = zs - w
        b.slab(-1.3, a, 1.3, e, y, .25, m, c)
        for (const x of [-1.3, 1.3]) tunnel ? b.box(x - .15, y, a, x + .15, ceil, e, o.low.wall, T.walls[0][1]) : b.rail(x, a, x, e, y, T.rail)
        b.lamp(0, ceil, 0, 1); b.lamp(0, ceil, (a + e) / 2 + 8, .8); b.lamp(0, ceil, (a + e) / 2 - 8, .8); b.spot(0, y, 0)
        b.box(-1.15, y, -5.6, -.15, y + 1.1, -4.6, 'crate', '#7d8f98'); b.box(.15, y, 4.6, 1.15, y + 1.1, 5.6, 'crate', '#7d8f98')
      }
      // Lines that end in the middle, because they change sides there.
      if (how === 'cross') for (const [f, z] of [[1, lines[0]], [-1, -lines[0]]]) { const zin = z < 0 ? z - w : z - w; tunnel ? b.box(Math.min(0, -f * 1.3) - .15, y, z - w, Math.max(0, -f * 1.3) + .15, ceil, z + w, null) : 0; b.slab(Math.min(0, -f * 1.3), z - w, Math.max(0, -f * 1.3), z + w, y, .25, m, c); tunnel ? b.box(-f * 1.3 - .15, y, z - w, -f * 1.3 + .15, ceil, z + w, o.low.wall, T.walls[0][1]) : b.rail(-f * 1.3, z - w, -f * 1.3, z + w, y, T.rail); const out = z < 0 ? z - w : z + w; tunnel ? b.box(Math.min(0, -f * 1.3), y, out - .15, Math.max(0, -f * 1.3), ceil, out + .15, o.low.wall, T.walls[0][1]) : b.rail(Math.min(0, -f * 1.3), out, Math.max(0, -f * 1.3), out, y, T.rail) }
    }
  }
}
// Where the stairs are narrower than the way: something to stop people.
function side2(b, tunnel, x, z, d, y, ceil, o, T) { tunnel ? b.box(x - .1, y, z - d / 2, x + .15, ceil, z + d / 2, o.low.wall, T.walls[0][1]) : b.rail(x, z - d / 2, x, z + d / 2, y, T.rail) }
