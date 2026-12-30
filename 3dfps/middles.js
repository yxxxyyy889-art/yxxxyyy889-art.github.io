// What may stand in the middle of a field, for both teams to want. m and w: half
// of the ground it takes, edge: how much of that is a way around it. high: has a
// floor on the height of the roofs, with ways to them.
import { BLUE, RED, TEAL, WHITE, GRAY, DARK, YELLOW, ORANGE } from './build.js'
import { house } from './house.js'
import { furnish, pick } from './props.js'


export const drill = {
  name: 'Drill floor', m: 11.4, w: 11.6, edge: 3.6, high: true,
  build(b, { spans, wide, T }) {
    const both = f => { f(-1); f(1) }, N = spans.some(s => s.n), S = spans.some(s => !s.n)
    b.take(-8, -8, 8, 8, 0, 3.6, 'house'); b.take(-10.4, -10.3, 1.5, -8, 0, 6, 'way'); b.take(-1.5, 8, 10.4, 10.3, 0, 6, 'way')
    b.slab(-8, -8, 8, 8, 4, .4, 'plate', '#a9b0ae')
    b.fence(-8, -8, 8, 8, 4, [['n', -3.54, N ? wide : -1.5], ['s', S ? -wide : 1.5, 3.54]])
    b.fence(-2.6, -2.6, 2.6, 2.6, 0)
    for (const x of [-7.6, 7.6]) for (const z of [-7.6, 7.6]) b.box(x - .4, 0, z - .4, x + .4, 3.6, z + .4, 'steel', YELLOW)
    both(s => b.wall('z', s * 7.85, -7.2, 7.2, 0, 3.6, 'panel', '#8a9a93', [[-6, -3.6], [3.6, 6], [-1.6, 1.6, 1.1, 2.2]]))
    b.wall('x', -7.85, -7.2, 7.2, 0, 3.6, 'panel', '#8a9a93', b.r() < .5 ? [[-1.6, 1.6]] : [[-6, -3.6], [3.4, 6]])
    b.wall('x', 7.85, -7.2, 7.2, 0, 3.6, 'panel', '#8a9a93', b.r() < .5 ? [[-4.4, 4.4, 0, 2.8]] : [[-1.6, 1.6]])
    b.machine(-6.6, -2, -5, 2, 0, 1.5, TEAL); b.machine(5, -2, 6.6, 2, 0, 1.5, TEAL)
    b.barrel(4.2, 0, -6.6, RED); b.barrel(4.9, 0, -6.4, RED); b.crate(-4.6, 0, -6.5); b.barrel(-6.8, 0, 6.9, YELLOW)
    both(s => { b.lamp(s * 4.4, 3.6, -4.4); b.lamp(s * 4.4, 3.6, 4.4) })
    b.tube(0, -20, 0, 0, 3.6, 0, .5, 'rust', '#8f6a52', { solid: true, sides: 12 })
    // Its own stairs, on two sides.
    b.stairs(-9.3, -9.15, 'e', 0, 4, 2); b.slab(-3.54, -10.2, -1.5, -8, 4, .25, 'grate', '#c9ced0'); b.rail(-3.54, -10.2, -1.5, -10.2, 4); if (!N) b.rail(-1.5, -10.2, -1.5, -8, 4)
    b.stairs(9.3, 9.15, 'w', 0, 4, 2); b.slab(1.5, 8, 3.54, 10.2, 4, .25, 'grate', '#c9ced0'); b.rail(1.5, 10.2, 3.54, 10.2, 4); if (!S) b.rail(1.5, 8, 1.5, 10.2, 4)
    if (N) b.slab(-1.5, -10.2, -wide, -8, 4, .25, 'grate', '#c9ced0'); if (S) b.slab(wide, 8, 1.5, 10.2, 4, .25, 'grate', '#c9ced0')
    b.box(-1, 4, -1, 1, 4.35, 1, 'steel', RED)
    b.tube(0, 4.35, 0, 0, 15, 0, .16, 'steel', GRAY, { solid: true, sides: 8 })
    b.box(-.5, 12, -.5, .5, 14.4, .5, 'paint', YELLOW)
    b.tube(0, 14.4, 0, 0, 34, 0, .05, 'steel', DARK, { sides: 5 })
    derrick(b, 6.3, 4, 31)
    // The driller's cabin.
    const X = b.r() < .5 ? 1 : -1
    b.turned(1, X, () => {
      b.wall('z', -6.9, 2.6, 6.9, 4, 6.6, 'panel', WHITE, [[3.4, 6.1, 1.1, 2]], .16); b.wall('x', 6.9, -6.9, -3, 4, 6.6, 'panel', WHITE, [[-6.2, -3.8, 1.1, 2]], .16)
      b.wall('z', -3, 2.6, 6.9, 4, 6.6, 'panel', WHITE, [[3.2, 4.6, 0, 2.15], [5.2, 6.4, 1.1, 2]], .16); b.wall('x', 2.6, -6.9, -3, 4, 6.6, 'panel', WHITE, [[-6.2, -3.8, 1.1, 2]], .16)
      b.slab(-7.1, 2.4, -2.8, 7.1, 6.75, .15, 'panel', WHITE); b.lamp(-5, 6.6, 4.8, .6)
      b.machine(3.4, 3.6, 6.4, 6, 4, 1.9, '#b4562f'); b.tube(3.6, 6.3, 4.8, 6.2, 6.3, 4.8, .55, 'steel', GRAY, { sides: 12 })
      b.pipes(4.2, -5, 'x', 4.2, 4, '#7d868a'); b.crate(-4.6, 4, -5.4); b.crate(-5.9, 4, -5.2, 1); b.barrel(6.9, 4, 1.9, ORANGE)
    })
    b.spot(0, 4, 3); b.spot(0, 4, -4.5); b.spot(4, 0, 4.4); b.spot(-4, 0, -4.4); b.nest(-6.4, 4, 0); b.nest(6.4, 4, 0)
    b.sign({ x: 0, y: 3.2, z: -8.03, face: 'n', w: 4.6, h: .7, text: 'DRILL FLOOR ↑', bg: '#4a3a12' }); for (const s of [-1, 1]) b.sign({ x: s * 8.03, y: 3.1, z: 0, face: s < 0 ? 'w' : 'e', w: 3.6, h: .7, text: 'MOON POOL', bg: '#4a3a12' })
  },
  hole: [-2.6, -2.6, 2.6, 2.6]
}
function derrick(b, r0, y0, high) {
  const leg = (y, s) => { const t = (y - y0) / high, r = r0 * (1 - t * .73); return [s[0] * r, y, s[1] * r] }, feet = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
  for (const f of feet) { b.box(f[0] * r0 - .28, y0, f[1] * r0 - .28, f[0] * r0 + .28, y0 + 3, f[1] * r0 + .28); b.beam(...leg(y0, f), ...leg(y0 + high, f), .38, '#d8d3c8') }
  const at = v => y0 + high * (1 - (1 - v) * (1 - v * .25))
  for (let i = 0; i < 8; i++) {
    const y1 = at(i / 8), y2 = at((i + 1) / 8)
    feet.forEach((f, k) => { const g = feet[(k + 1) % 4]; if (i) { b.beam(...leg(y1, f), ...leg(y2, g), .14, '#c9c4b8'); b.beam(...leg(y1, g), ...leg(y2, f), .14, '#c9c4b8') } b.beam(...leg(y2, f), ...leg(y2, g), .2, i % 2 ? '#c4473a' : '#d8d3c8') })
  }
  const t = r0 * .35
  b.look(-t, y0 + high, -t, t, y0 + high + .4, t, 'steel', DARK); b.look(-1, y0 + high + .4, -1, 1, y0 + high + 2, 1, 'paint', YELLOW)
}

export const hall = (name, X, Z) => ({
  name, m: X + 1.2, w: Z + 2.8, edge: 2.8, high: true,
  build(b, { spans, wide, T }) {
    const c = T.walls[b.q() * T.walls.length | 0], gaps = spans.map(s => [s.n ? 'n' : 's', s.x - wide, s.x + wide])
    b.take(-X, -Z, X, Z, 0, 3.4, 'house')
    for (const s of spans) b.take(s.x - .8, Math.min(0, s.n ? -Z : 0), s.x + .8, Math.max(0, s.n ? 0 : Z), 4, 6.2, 'way')
    // One large room, or many.
    const one = b.r() < .55
    house(b, { x1: -X, z1: -Z, x2: X, z2: Z, open: one, inner: true, doors: Z > 6 ? { w: [-3.5, 3.5], e: [3.5, -3.5], n: [null], s: [null] } : { w: [null], e: [null], n: [null], s: [null] }, gaps, m: T.wallM, roofM: T.roofM, roofC: T.roofC, c: c[0], c2: c[1], kinds: one ? ['power'] : ['control', 'shop', 'pumps', 'store'], windows: .8, edge: 'wall' })
    if (one) { if (Z > 6) for (const x of [-4.6, 0, 4.6]) for (const z of [-3.2, 3.2]) if (b.free(x - .3, z - .3, x + .3, z + .3, 0, 3)) { b.box(x - .22, 0, z - .22, x + .22, 3.6, z + .22, 'steel', YELLOW); b.take(x - .25, z - .25, x + .25, z + .25, 0, 3) } furnish(b, -X + .3, -Z + .3, X - .3, Z - .3, 0, 'store') }
    for (const [x, z] of [[-X + 3.2, -Z + 3], [X - 3.2, Z - 3], ...Z > 6 ? [[-X + 3.2, Z - 2.8], [X - 3.2, -Z + 2.8]] : []]) if (b.free(x - 1.7, z - 1, x + 1.7, z + 1, 4.1, 6, .9)) { b.machine(x - 1.6, z - .9, x + 1.6, z + .9, 4, 1.5, TEAL); b.take(x - 1.6, z - .9, x + 1.6, z + .9, 4, 6) }
    b.nest(0, 4, Z - 1.5); b.nest(0, 4, -Z + 1.5); b.spot(0, 4, 0)
    if (b.open(-X + 1.6, -.6, -X + 2.8, .6, 4, 6)) { b.tube(-X + 2.2, 4, 0, -X + 2.2, 13, 0, .55, 'paint', '#c4473a', { solid: true, sides: 12 }); b.tube(-X + 2.2, 11, 0, -X + 2.2, 12, 0, .58, 'paint', WHITE, { sides: 12, cap: false }) }
  }
})

export const crane = {
  name: 'Crane', m: 7, w: 9.4, edge: 5.4, high: true,
  build(b, { spans, wide }) {
    const N = spans.some(s => s.n), S = spans.some(s => !s.n), x = 4.6
    b.take(-4, -4, 4, 4, 0, 3.6, 'house'); b.take(3.4, -5.4, 5.4, -.6, 0, 6, 'way')
    b.slab(-4, -4, 4, 4, 4, .25, 'grate', '#c9ced0', [[-1.35, -1.35, 1.35, 1.35]])
    b.fence(-4, -4, 4, 4, 4, [...N ? [['n', -wide, wide]] : [], ...S ? [['s', -wide, wide]] : [], ['e', 1.4, 2.6], ['w', -2.6, -1.4]])
    b.tube(0, 0, 0, 0, 10.6, 0, 1.5, 'paint', YELLOW, { solid: true, sides: 16 })
    for (const X of [-3.7, 3.7]) for (const z of [-3.7, 3.7]) b.box(X - .18, 0, z - .18, X + .18, 3.75, z + .18, 'steel', DARK)
    b.ladder(4.5, 2, 'w', 0, 4); b.ladder(-4.5, -2, 'e', 0, 4)
    // A smaller one above, for who likes to see far.
    b.slab(-3.2, -3.2, 3.2, 3.2, 7.6, .25, 'grate', '#c9ced0', [[-1.35, -1.35, 1.35, 1.35], [-3.2, 1.6, -1.7, 3.2]])
    b.fence(-3.2, -3.2, 3.2, 3.2, 7.6, [], (x1, z1, x2, z2, y) => { b.rail(x1, z1, x2, z2, y); if (z1 === z2) b.box(x1, y, z1 - .05, x2, y + .85, z1 + .05, 'panel', YELLOW) })
    b.rail(-1.7, 1.6, -1.7, 3.2, 7.6); b.ladder(-2.45, 2.1, 'n', 4, 7.6)
    b.look(-1.8, 10.6, -2.4, 1.8, 13, 1.8, 'panel', YELLOW); b.look(-1.4, 11.2, 1.8, 1.4, 12.6, 1.85, 'dark', '#1d2a33'); b.look(-1.5, 11, -5.5, 1.5, 12.6, -2.4, 'steel', DARK)
    for (const [px, y] of [[-.6, 11.2], [.6, 11.2], [0, 12.2]]) b.beam(px, y, 1.6, px * .4 - 24, y + 13, 20.5, .16, YELLOW)
    for (let i = 0; i < 16; i++) { const at = (q, o, h) => [o * (1 - q * .6) - 24 * q, h + 13 * q, 1.6 + 18.9 * q], t = i / 16, u = (i + .5) / 16, v = (i + 1) / 16; b.beam(...at(t, -.6, 11.2), ...at(u, 0, 12.2), .09, YELLOW); b.beam(...at(u, 0, 12.2), ...at(v, .6, 11.2), .09, YELLOW); b.beam(...at(t, .6, 11.2), ...at(v, -.6, 11.2), .08, YELLOW) }
    b.tube(-24, 24.6, 20.5, -24, 12, 20.5, .04, 'steel', DARK, { sides: 5 }); b.look(-24.3, 11.2, 20.2, -23.7, 12, 20.8, 'paint', RED)
    b.box(-2.6, 0, -2.2, -1.6, 1.1, 2.2, 'panel', '#5f7f8c'); b.box(1.6, 0, -2.2, 2.6, 1.1, 2.2, 'panel', '#5f7f8c')
    b.nest(2.4, 7.6, -2.2); b.nest(2.6, 4, 2.6); b.spot(0, 4, 2.8); b.spot(0, 4, -2.8); b.spot(-3, 0, 0)
  }
}

export const pool = {
  name: 'Moon pool', m: 9.2, w: 10, edge: 0,
  hole: [-3.4, -3.4, 3.4, 3.4],
  build(b) {
    b.take(-4.4, -4.4, 4.4, 4.4, 0, 3, 'way')
    b.fence(-3.4, -3.4, 3.4, 3.4, 0, [], (x1, z1, x2, z2, y) => { const X = z1 === z2, m = X ? (x1 + x2) / 2 : (z1 + z2) / 2, p = (a, e) => X ? b.rail(a, z1, e, z1, y) : b.rail(x1, a, x1, e, y); p(X ? x1 : z1, m - .8); p(m + .8, X ? x2 : z2) })
    for (const x of [-3.9, 3.9]) for (const z of [-3.9, 3.9]) { b.box(x - .3, 0, z - .3, x + .3, 9, z + .3, 'steel', YELLOW); b.beam(x, 9, z, 0, 13, 0, .3, YELLOW) }
    for (const [p, s] of [[[-3.9, -3.9], [3.9, -3.9]], [[3.9, -3.9], [3.9, 3.9]], [[3.9, 3.9], [-3.9, 3.9]], [[-3.9, 3.9], [-3.9, -3.9]]]) { b.beam(p[0], 8.8, p[1], s[0], 8.8, s[1], .3, YELLOW); b.beam(p[0], 5, p[1], s[0], 8.8, s[1], .12, YELLOW) }
    b.look(-.6, 12.4, -.6, .6, 13.6, .6, 'steel', DARK); b.tube(0, 12.4, 0, 0, 2, 0, .05, 'steel', DARK, { sides: 5 }); b.tube(0, 2, 0, 0, .4, 0, .5, 'paint', ORANGE, { sides: 12, r2: .3 })
    b.spot(0, 0, 5); b.spot(0, 0, -5); b.spot(5, 0, 0); b.spot(-5, 0, 0)
    b.turned(1, 1, () => { for (const s of [-1, 1]) { b.container(s * 5.2, 0, s * 7.6, 'x', s < 0 ? BLUE : RED); b.take(s * 5.2 - 3.1, s * 7.6 - 1.3, s * 5.2 + 3.1, s * 7.6 + 1.3, 0, 3); b.machine(s * 7.4 - 1, -s * 6 - 2, s * 7.4 + 1, -s * 6 + 2, 0, 2, TEAL); b.take(s * 7.4 - 1, -s * 6 - 2, s * 7.4 + 1, -s * 6 + 2, 0, 3) } })
  }
}


// An old bus that one can walk through, with junk all around.
export const bus = {
  name: 'The bus', m: 7.4, w: 5.6, edge: 0,
  build(b) {
    const c = pick(b.q, ['#c9a13a', '#5a7f8c', '#a4553a', '#b9b4a2']), x = 5.2, z = 1.35, turned = b.r() < .5 ? 1 : -1
    b.take(-x - 1.4, -z, x + 1.4, z, 0, 3, 'house')
    b.box(-x, 0, -z, x, .3, z, 'steel', DARK)
    b.turned(1, turned, () => {
      b.wall('x', -z + .06, -x, x, .3, 2.9, 'paint', c, [[-x + .5, -x + 1.8, 0, 2.15], [-2.9, -.4, 1, 1.9], [0, 2.5, 1, 1.9], [2.9, 4.8, 1, 1.9]], .12)
      b.wall('x', z - .06, -x, x, .3, 2.9, 'paint', c, [[x - 1.8, x - .5, 0, 2.15], [.4, 2.9, 1, 1.9], [-2.5, 0, 1, 1.9], [-4.8, -2.9, 1, 1.9]], .12)
      for (const s of [-1, 1]) b.wall('z', s * (x - .06), -z, z, .3, 2.9, 'paint', c, s < 0 ? [[-.6, .6, 0, 2.1]] : [[-1, 1, 1, 2]], .12)
      for (const u of [-1.2, .2, 1.6]) { b.box(u, .3, -z + .14, u + .5, .8, -z + .85, 'paint', '#7a3f35'); b.box(-u - .5, .3, z - .85, -u, .8, z - .14, 'paint', '#7a3f35') }
    })
    b.box(-x, 2.9, -z, x, 3.05, z, 'paint', c)
    for (const u of [-3.4, 3.4]) for (const v of [-z - .02, z + .02]) b.tube(u, .45, v - .1, u, .45, v + .1, .46, 'paint', '#1f2224', { sides: 14 })
    b.look(-x - .05, .5, -1.1, -x, .8, 1.1, 'steel', GRAY); b.look(x, .5, -1.1, x + .05, .8, 1.1, 'steel', GRAY)
    b.spot(0, .3, 0); b.spot(-6.4, 0, 0); b.spot(6.4, 0, 0)
  }
}
