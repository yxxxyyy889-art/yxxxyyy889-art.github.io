// The scrapyard: small and close. What stays: the ground, the wall around it,
// the houses of the neighbours. All the rest, and the drains below, is new.
import { Build, BLUE, RUST, SAND, TEAL, GRAY, DARK, YELLOW, GREEN, ORANGE, RED } from './build.js'
import { field } from './plan.js'
import { hall, crane, bus } from './middles.js'

const LONG = 35, SIDE = 18.6

const THEME = {
  walls: [['#c08a72', '#c9beae'], ['#cba688', '#bdb3a2'], ['#b08474', '#c2bcae'], ['#bcb0a4', '#b8ac9c']],
  wallM: 'brick', roofM: 'planks', roofC: '#a08a6c', rail: '#8f8a80', post: '#8d7a6c', stack: 'boxes',
  rooms: ['store', 'shop', 'office', 'power'], homeRooms: ['lockers', 'shop'],
  boxes: [RUST, BLUE, TEAL, GREEN, ORANGE, '#7f6a58', RED], tanks: ['#a8886a', SAND, '#8d9a98'], bands: [RUST, YELLOW, RED],
  long: [['tyres', 3], ['block', 3], ['pallets', 2], ['barrels', 2], ['bags', 2]],
  mid: [['car', 4], ['cubes', 3], ['tyres', 2], ['heap', 2], ['skip', 2], ['reel', 1], ['cars', 1]],
  close: [['container', 2], ['tunnel', 2], ['cars', 3], ['heap', 3], ['cubes', 3], ['culvert', 2], ['skip', 1]],
  small: [['tyres', 3], ['barrels', 3], ['crate', 2], ['block', 2], ['pallets', 2]],
  under: [['car', 3], ['bench', 1], ['barrels', 2], ['tyres', 2], ['crates', 2], ['fork', 1]],
  roof: [['crates', 3], ['pallets', 2], ['bags', 3], ['reel', 1], ['tyres', 1]],
  walk: [['bags', 2], ['crate', 1]], below: [['crate', 3], ['barrels', 2]]
}

export function yard(r, q) {
  const b = new Build(r, q), starts = [[], [], []]
  const f = field(b, {
    long: LONG, field: 21, side: SIDE, out: [5, 6.4], mid: [6, 8], seg: [6, 13.5], cut: [3.4, 4.4], home: [8.6, 9.4], sway: 3.4, keep: .5, keepSide: [7.5, 9.5], huts: .25,
    middles: [bus, bus, hall('The press', 5.6, 4.7), crane, null, null], kinds: { high: [['house', 4], ['frame', 3], ['over', 3]], low: [['house', 2], ['pile', 4], ['stack', 2], ['frame', 2]] },
    low: { y: -3.5, style: 'tunnel', at: SIDE - 2, wide: 1.4, rooms: .4, m: 'concrete', c: '#a9a79c', wall: 'brick' }, theme: THEME, starts
  })
  const holes = f.low.holes()
  b.slab(-LONG, -SIDE - .4, LONG, SIDE + .4, 0, .5, 'dirt', '#ffffff', holes)
  for (const s of [-1, 1]) { b.look(s * (LONG + .8), -.6, -520, s * 520, -.02, 520, 'dirt', '#d8d4cc', { far: true }); b.look(-LONG - .8, -.6, s * (SIDE + .8), LONG + .8, -.02, s * 520, 'dirt', '#d8d4cc', { far: true }) }
  // The wall around it. Nobody gets over.
  const E = LONG + .4, S = SIDE + .4, h = 4.6
  for (const [x1, z1, x2, z2] of [[-E, -S - .4, E, -S], [-E, S, E, S + .4], [-E, -S, -LONG, S], [LONG, -S, E, S]]) {
    b.box(x1, -.5, z1, x2, h, z2, 'brick', '#b59482'); b.look(x1 - .08, h, z1 - .08, x2 + .08, h + .18, z2 + .08, 'concrete', '#b7b3a6'); b.box(x1, h, z1, x2, 40, z2, null, '', { thin: true, air: true })
  }
  for (let x = -E; x <= E; x += E / 5) for (const s of [-1, 1]) b.look(x - .3, 0, s * (S - .08) - .12, x + .3, h + .3, s * (S - .08) + .12, 'brick', '#a08070')
  // The neighbours.
  const n = b.q
  for (const s of [-1, 1]) for (let x = -52; x < 50; x += 11 + n() * 8) { const w = 9 + n() * 8, t = 7 + n() * 13, z = s * (S + 9 + n() * 12); block(b, x, z, w, t, 9 + n() * 5, n) }
  for (const s of [-1, 1]) for (let z = -20; z < 22; z += 13 + n() * 6) block(b, s * (E + 12 + n() * 9) - 6, z, 11 + n() * 5, 7 + n() * 10, 10 + n() * 4, n)
  b.tube(E + 16, 0, -30, E + 16, 34, -30, 1.7, 'brick', '#9a5b48', { sides: 16, r2: 1.15 }); b.tube(-E - 22, 0, 26, -E - 22, 26, 26, 1.4, 'brick', '#8d5746', { sides: 16, r2: 1 })
  for (const s of [-1, 1]) {
    const m = f.home, z = f.keep ? 0 : (m.n.z1 + m.n.z2) / 2 * (s < 0 && f.turn ? -1 : 1)
    b.sign({ x: s * (m.x1 - .02), y: 3.05, z, face: s < 0 ? 'e' : 'w', w: 3.8, h: .7, text: s < 0 ? 'SMELTER' : 'WORKSHOP', bg: s < 0 ? '#1d3b52' : '#5a2620' }); b.sign({ x: s * (m.x2 + .02), y: 3.05, z, face: s < 0 ? 'w' : 'e', w: 2.8, h: .65, text: s < 0 ? 'BLUE' : 'RED', bg: s < 0 ? '#1f5c95' : '#98352a' })
  }
  return { b, plan: f, sea: -30, land: { y: -.06, m: 'dirt' }, drowned: -20, starts, levels: [-3.5, 0, 4, 7.4], long: LONG, wide: SIDE + .5, middle: { name: f.middle?.name ?? 'Cut', x: f.middle ? Math.min(f.middle.m, 7) : 5.5, z: f.middle ? Math.min(f.middle.w + 1, 7.5) : 7 } }
}
function block(b, x, z, w, t, d, n) {
  const c = ['#8d8478', '#9a7a66', '#7d8286', '#a39684'][n() * 4 | 0]
  b.look(x, 0, z - d / 2, x + w, t, z + d / 2, n() < .5 ? 'brick' : 'panel', c); b.look(x - .2, t, z - d / 2 - .2, x + w + .2, t + .5, z + d / 2 + .2, 'concrete', '#a9a59a')
  for (let y = 6; y < t - 1.6; y += 3) for (let u = 1; u < w - 1.4; u += 2.4) for (const s of [-1, 1]) if (Math.abs(z + s * d / 2) < Math.abs(z)) b.look(x + u, y, z + s * (d / 2 + .02) - .03, x + u + 1.2, y + 1.5, z + s * (d / 2 + .02) + .03, n() < .2 ? 'glow' : 'dark', '#2a343b')
  if (n() < .5) b.look(x + 2, t, z - 1.5, x + 4.5, t + 2, z + 1, 'panel', GRAY)
}
