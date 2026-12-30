// The oil rig. What stays: the deck on its legs, the rim, the lifeboats, the
// flare. What is new for each seed: all that stands on the deck, and the
// catwalks and rooms that hang under it.
import { Build, BLUE, RUST, SAND, TEAL, WHITE, DARK, YELLOW, GREEN, ORANGE, RED } from './build.js'
import { field } from './plan.js'
import { drill, hall, crane, pool } from './middles.js'

const LONG = 54, SIDE = 25.6

const THEME = {
  walls: [['#5d8f96', '#4d7780'], ['#c9c2ae', '#b3a98f'], ['#b8735a', '#c9b59c'], ['#7f9a86', '#a9b5a2'], ['#c7a24f', '#8d8a78'], ['#8fa3ad', '#b9c3c6']],
  wallM: 'panel', roofM: 'plate', roofC: '#96a19f', rail: YELLOW, post: '#c98f2e', stack: 'boxes',
  rooms: ['pumps', 'control', 'store', 'shop', 'power', 'mess'], homeRooms: ['lockers', 'bunks'],
  boxes: [BLUE, RUST, SAND, TEAL, GREEN, ORANGE, RED], tanks: [WHITE, SAND, '#b7c2c4'], bands: [BLUE, RED, TEAL, RUST],
  long: [['barrier', 3], ['pipes', 3], ['crates', 2], ['pump', 1], ['barrels', 2], ['pallets', 1]],
  mid: [['container', 2], ['machine', 3], ['crates', 3], ['pipes', 2], ['boiler', 2], ['reel', 1], ['barrier', 1], ['fork', 1]],
  close: [['container', 4], ['two', 2], ['tunnel', 3], ['crates', 3], ['machine', 2], ['skip', 1], ['tank', 1]],
  small: [['barrels', 3], ['crate', 3], ['crates', 2], ['barrier', 2], ['pallets', 2], ['reel', 1]],
  under: [['pump', 3], ['crates', 3], ['pipes', 2], ['barrels', 2], ['machine', 2], ['boiler', 1]],
  roof: [['machine', 4], ['boiler', 2], ['crates', 2], ['barrier', 2], ['pipes', 1], ['barrels', 1]],
  walk: [['crate', 2], ['barrier', 1]], below: [['crate', 3], ['barrels', 2], ['barrier', 2]]
}

export function rig(r, q) {
  const b = new Build(r, q), both = f => { f(-1); f(1) }, starts = [[], [], []]
  const f = field(b, {
    long: LONG, field: 38, side: SIDE, out: [6.5, 9], mid: [8.5, 11.5], seg: [6.6, 17.5], cut: [3.9, 5.2], home: [8.8, 10], sway: 5, keep: .5, keepSide: [9.5, 12], huts: .4,
    middles: [drill, drill, hall('Mud hall', 9.2, 8.2), hall('Mud hall', 9.2, 8.2), crane, pool, null], kinds: { high: [['house', 5], ['frame', 2], ['over', 2]], low: [['house', 3], ['stack', 3], ['pile', 1], ['frame', 1]] },
    low: { y: -4, style: 'catwalk', at: 22.6, wide: 1.6, rooms: .45 }, theme: THEME, starts
  })
  // ---- the deck, and what holds it
  const holes = [...f.low.holes(), ...f.middle?.hole ? [f.middle.hole] : []]
  b.slab(-LONG, -26, LONG, 26, 0, .5, 'deck', '#ffffff', holes)
  b.fence(-LONG, -26, LONG, 26, 0)
  for (const x of [-40, -14, 14, 40]) for (const z of [-16, 15.5]) { b.tube(x, -30, z, x, -.5, z, 2.1, 'paint', '#c98f2e', { solid: true, sides: 14, cap: false }); b.tube(x, -17, z, x, -13.5, z, 2.16, 'rust', '#8a5a44', { sides: 14, cap: false }) }
  for (const z of [-16, 15.5]) for (const [p, v] of [[-40, -14], [-14, 14], [14, 40]]) { b.tube(p, -13, z, v, -3, z, .55, 'paint', '#a87a2c', { sides: 8, cap: false }); b.tube(p, -3, z, v, -13, z, .55, 'paint', '#a87a2c', { sides: 8, cap: false }) }
  for (const x of [-40, -14, 14, 40]) b.tube(x, -12, -16, x, -6, 15.5, .5, 'paint', '#a87a2c', { sides: 8, cap: false })
  for (let x = -50; x <= 50; x += 10) for (const [z1, z2] of beams(x, holes)) b.look(x - .25, -1.2, z1, x + .25, -.5, z2, 'steel', DARK)
  for (const z of [-25.5, 25.5]) b.look(-LONG, -1.3, z - .25, LONG, -.5, z + .25, 'steel', YELLOW)
  for (const z of [-18.6, 18.6, 11, -11]) b.tube(-50, -1.6, z, 50, -1.6, z, .16, 'paint', z > 0 ? RED : TEAL, { sides: 7 })
  both(s => {
    for (const z of [-7, 7]) {
      b.tube(s * 56.4, .7, z - 2.4, s * 56.4, .7, z + 2.4, 1.1, 'paint', ORANGE, { sides: 12 }); b.look(s * 55.8, 1.6, z - 1, s * 57, 2.2, z + .6, 'paint', ORANGE)
      for (const v of [-2, 2]) { b.beam(s * 53.8, 0, z + v, s * 54.6, 3.4, z + v, .16, WHITE); b.beam(s * 54.6, 3.4, z + v, s * 56.6, 3.2, z + v, .16, WHITE); b.beam(s * 56.4, 3.2, z + v, s * 56.4, 1.6, z + v, .05, DARK) }
    }
    const h = f.home, z = f.keep ? 0 : (h.n.z1 + h.n.z2) / 2 * (s < 0 && f.turn ? -1 : 1)
    b.sign({ x: s * (h.x1 - .02), y: 3.05, z, face: s < 0 ? 'e' : 'w', w: 4.6, h: .75, text: s < 0 ? 'PUMP STATION' : 'LIVING QUARTERS', bg: s < 0 ? '#1d3b52' : '#5a2620' })
    b.sign({ x: s * (h.x2 + .02), y: 3.05, z, face: s < 0 ? 'w' : 'e', w: 3.2, h: .7, text: s < 0 ? 'BLUE' : 'RED', bg: s < 0 ? '#1f5c95' : '#98352a' })
  })
  for (const v of [-.5, .5]) { b.beam(-50, .4, -26, -70 + v, 13, -43 + v, .16, WHITE); b.beam(-50, 1.8, -26, -70, 14, -43, .16, WHITE) }
  for (let i = 0; i < 12; i++) { const t = i / 12, u = (i + 1) / 12, at = (v, h) => [-50 - 20 * v, (h ? 1.8 : .4) + (h ? 12.2 : 12.6) * v, -26 - 17 * v]; b.beam(...at(t, i % 2), ...at(u, 1 - i % 2), .09, WHITE) }
  b.tube(-70, 13, -43, -71, 15.6, -44, .3, 'rust', '#8a5a44', { sides: 8 })
  return { b, plan: f, sea: -16, drowned: -9, starts, flare: [-71, 15.8, -44], levels: [-4, 0, 4, 8], long: LONG, wide: 26, middle: f.middle ? { name: f.middle.name, x: f.middle.m - 1, z: Math.min(f.middle.w, 10) } : { name: 'Cut', x: 6, z: 9 } }
}
// Beams under the deck stop at the holes.
function beams(x, holes) {
  let l = [[-25.8, 25.8]]
  for (const [a, z1, e, z2] of holes) if (x > a - .3 && x < e + .3) l = l.flatMap(([p, q]) => z1 >= q || z2 <= p ? [[p, q]] : [[p, z1], [z2, q]].filter(([u, v]) => v - u > .1))
  return l
}
