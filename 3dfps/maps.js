// The places to fight at. A map is its place and a seed, and nothing else: with
// the same two every phone builds the same one.
import { dice } from './shared.js'
import { World } from './physics.js'
import { Nav } from './nav.js'
import { GOOD } from './good.js'
import { rig } from './rig.js'
import { yard } from './yard.js'
import { bridge } from './bridge.js'

export const SITES = {
  rig: { name: 'Oil rig', size: 'Medium', make: rig, about: 'Roofs above, catwalks below, the sea around' },
  bridge: { name: 'Train bridge', size: 'Large', make: bridge, about: 'Along the train, under the deck, or far down by the river' },
  yard: { name: 'Scrapyard', size: 'Small', make: yard, about: 'Junk, sheds and drains, never far from anyone' }
}
// Layouts that were tried and found good, see tools/seeds.mjs.
export const seeds = site => GOOD[site]
// A short name for a layout: the first letter of the place and its number.
export const codeOf = o => o.site[0].toUpperCase() + o.seed.toString(36).toUpperCase()
export function mapOf(code) {
  const c = String(code || '').trim().toUpperCase(), site = Object.keys(SITES).find(k => k[0].toUpperCase() === c[0]), seed = /^[0-9A-Z]{1,4}$/.test(c.slice(1)) ? parseInt(c.slice(1), 36) : -1
  return site && GOOD[site].includes(seed) ? { site, seed } : null
}

export function build(site, seed) {
  const m = SITES[site].make(dice(seed * 2654435761 >>> 0), dice(seed ^ 0x5bd1e995)), { b, ...more } = m
  return { site, seed, name: SITES[site].name, solids: b.solids, looks: b.looks, ladders: b.ladders, lamps: b.lamps, signs: b.signs, spots: b.spots, nests: b.nests, taken: b.taken, ...more }
}

export function prepare(site, seed) {
  const map = build(site, seed)
  map.world = new World(map)
  return map
}
// What only the one needs who runs the match: ways for bots, and places on them.
export function settle(map) {
  if (map.nav) return map.nav
  const world = map.world ??= new World(map), nav = map.nav = new Nav(world, map), node = ([x, y, z]) => nav.closest(x, y, z, 1.6, true)
  // Starts have to be in the open and joined to everything.
  for (const i of [1, 2]) map.starts[i] = map.starts[i].filter(s => world.free(s[0], s[1] + .02, s[2]) && node(s) >= 0)
  // Nobody gets shot at home from the other home. A start that can be seen from
  // there goes, as long as there are enough others.
  for (;;) {
    let worst = 0, side = 0, at = 0
    for (const i of [1, 2]) map.starts[i].forEach((s, k) => { let n = 0; for (const t of map.starts[3 - i]) if (world.sees(s[0], s[1] + 1.6, s[2], t[0], t[1] + 1.5, t[2])) n++; if (n > worst || n && n === worst && map.starts[i].length > map.starts[side].length) { worst = n; side = i; at = k } })
    if (!worst || map.starts[side].length <= 7) { map.seen = worst; break }
    map.starts[side].splice(at, 1)
  }
  const good = l => l.map(p => nav.closest(...p, 1.8, true)).filter(v => v >= 0).map(v => [nav.x[v], nav.y[v], nav.z[v]])
  map.spots = good(map.spots); map.nests = good(map.nests)
  if (!map.nests.length) map.nests = map.spots.slice(0, 4)
  map.starts[0] = apart(nav, map, world)
  // A crate in the middle, and one more on another way across.
  const all = [...Array(nav.n).keys()].filter(v => nav.main[v] && Math.abs(nav.x[v]) < 9), at = v => [nav.x[v], nav.y[v], nav.z[v]], best = (l, f) => l.reduce((p, v) => p === undefined || f(v) < f(p) ? v : p, undefined)
  const m = best(all, v => Math.abs(nav.x[v]) + Math.abs(nav.z[v]) + Math.abs(nav.y[v]) * 3), low = best(all.filter(v => nav.y[v] < -2.5), v => Math.abs(nav.x[v]) * 2 + Math.abs(nav.z[v]) * .1), high = best(all.filter(v => nav.y[v] > 3 && nav.y[v] < 6), v => Math.abs(nav.x[v]) * 2 + Math.abs(nav.z[v]) * .1)
  map.supplies = [m, map.seed % 2 && low !== undefined || high === undefined ? low : high].filter(v => v !== undefined).map(at)
  return nav
}

// Whether a layout is good to play. Walks over it like a bot would. Only the
// host does this: guests get a seed that was found to be good.
export function judge(map) {
  const nav = settle(map), { world } = map, bad = [], node = ([x, y, z]) => nav.closest(x, y, z, 1.6, true)
  if (map.ladders.some(l => !fits(world, l))) bad.push('a ladder is blocked')
  if (nav.lost?.length) bad.push(`${nav.lost.length} ladders lead nowhere`)
  if (map.starts[1].length < 7 || map.starts[2].length < 7) bad.push('too few starts')
  if (bad.length) return { bad, world, nav }
  const mid = l => l.toSorted((a, b) => Math.abs(a[2]) - Math.abs(b[2]))[0], a = node(mid(map.starts[1])), b = node(mid(map.starts[2]))
  // From one end to the other, again and again, each time around the ways that
  // were taken before. What counts as another way: most of it is new.
  const used = new Float32Array(nav.n), len = p => p.reduce((s, q, i) => s + (i ? Math.hypot(q.x - p[i - 1].x, q.y - p[i - 1].y, q.z - p[i - 1].z) : 0), 0)
  let ways = 0, first = 0, levels = new Set()
  for (let i = 0; i < 9; i++) {
    const p = nav.path(a, b, v => used[v])
    if (!p) { bad.push('no way across'); break }
    const l = len(p), fresh = p.filter(q => Math.abs(q.x) < map.long * .6 && used[nav.closest(q.x, q.y, q.z, 1)] === 0).length / Math.max(1, p.filter(q => Math.abs(q.x) < map.long * .6).length)
    if (!i) first = l
    if (l > first * 1.9) break
    if (fresh > .55) { ways++; const inner = p.filter(q => Math.abs(q.x) < map.long * .5), m = inner.map(q => q.y).sort((x, y) => x - y)[inner.length >> 1]; levels.add(Math.round(m / 2.5)) }
    for (const q of p) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) { const v = nav.closest(q.x + dx, q.y, q.z + dz, .9); if (v >= 0) used[v] = Math.min(6, used[v] + 1.2) }
  }
  if (ways < 3) bad.push('fewer than three ways')
  // Both teams the same way to the middle.
  const c = nav.closest(0, 0, 0, 14, true), pa = c < 0 ? null : nav.path(a, c), c2 = c < 0 ? c : nav.closest(-nav.x[c], nav.y[c], map.plan.turn ? -nav.z[c] : nav.z[c], 3, true), pb = c2 < 0 ? null : nav.path(b, c2), da = pa ? len(pa) : 0, db = pb ? len(pb) : 0, diff = Math.abs(da - db) / Math.max(1, Math.min(da, db))
  if (!pa || !pb) bad.push('no way to the middle'); else if (diff > .16) bad.push('not fair')
  if (map.seen) bad.push('homes see each other')
  if (map.spots.length < 12) bad.push('too little to visit')
  return { bad, world, nav, ways, way: first, levels: levels.size, diff, nodes: nav.n }
}
// Room on a ladder, and to step off at its top.
function fits(world, l) {
  for (let y = l.y1 + .05; y < l.y2; y += .3) if (!world.free(l.x + l.dx * .03, y, l.z + l.dz * .03)) return false
  for (let d = 0; d <= 1; d += .2) if (!world.free(l.x + l.dx * d, l.y2 + .02, l.z + l.dz * d)) return false
  return true
}
// Points far from each other all over the map, with some room around.
function apart(nav, map, world) {
  const l = [], roomy = v => { let n = 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if (nav.closest(nav.x[v] + dx, nav.y[v], nav.z[v] + dz, .8) >= 0) n++; return n }
  const far = new Float32Array(nav.n).fill(1e9), pool = []
  for (let v = 0; v < nav.n; v += 3) if (nav.main[v] && nav.y[v] < 5 && roomy(v) >= 7) pool.push(v)
  let v = pool[0]
  while (v !== undefined && l.length < 26) {
    l.push([nav.x[v], nav.y[v], nav.z[v]])
    let best = 0, next
    for (const u of pool) { const d = Math.hypot(nav.x[u] - nav.x[v], (nav.y[u] - nav.y[v]) * 2, nav.z[u] - nav.z[v]); if (d < far[u]) far[u] = d; if (far[u] > best) { best = far[u]; next = u } }
    if (best < 5) break
    v = next
  }
  return l
}
