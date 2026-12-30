// Works out how much sky and how much lamp light every corner of the map gets,
// so that phones do not have to. Run it after changing a map:
//   node 3dfps/tools/bake.mjs
import { writeFileSync } from 'node:fs'
import { World } from '../physics.js'
import { MAPS } from '../sim.js'
import { shapes, print } from '../mesh.js'
import { dice } from '../shared.js'

const RAYS = 48, NEAR = 5
for (const [name, make] of Object.entries(MAPS)) {
  const map = make(), world = new World(map), all = shapes(map, world), rnd = dice(5)
  // An even spread over the half sphere, more of it straight up.
  const rays = Array.from({ length: RAYS }, (_, i) => { const r = Math.sqrt((i + .5) / RAYS), a = i * 2.39996; return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)] })
  const keys = Object.keys(all).sort(), n = keys.reduce((s, k) => s + all[k].n, 0), out = new Uint8Array(4 + n * 2)
  new DataView(out.buffer).setInt32(0, print(all))
  let at = 4
  for (const k of keys) {
    const { pos, nor, mid, n: count } = all[k]
    for (let i = 0; i < count; i++) {
      const N = nor.slice(i * 3, i * 3 + 3), P = pos.slice(i * 3, i * 3 + 3), M = mid.slice(i * 3, i * 3 + 3)
      const d = M.map((v, j) => v - P[j]), l = Math.hypot(...d), in_ = Math.min(.16, l * .4) / (l || 1)
      const o = P.map((v, j) => v + d[j] * in_ + N[j] * .05)
      const s = Math.abs(N[1]) > .9 ? [1, 0, 0] : [0, 1, 0]
      let t = [s[1] * N[2] - s[2] * N[1], s[2] * N[0] - s[0] * N[2], s[0] * N[1] - s[1] * N[0]]
      const tl = Math.hypot(...t); t = t.map(v => v / tl)
      const b = [N[1] * t[2] - N[2] * t[1], N[2] * t[0] - N[0] * t[2], N[0] * t[1] - N[1] * t[0]], turn = rnd() * 6.28, c = Math.cos(turn), q = Math.sin(turn)
      let open = 0, near = 0
      for (const [x, y, z] of rays) {
        const u = x * c - y * q, v = x * q + y * c, D = [0, 1, 2].map(j => t[j] * u + b[j] * v + N[j] * z), f = world.ray(...o, ...D, 60)
        near += Math.min(1, f / NEAR)
        // The sea is darker than the sky.
        if (f >= 60) open += D[1] > 0 ? 1 : .55
      }
      let lamp = 0
      for (const m of map.lamps) {
        const D = [m.x - o[0], m.y - o[1], m.z - o[2]], f = Math.hypot(...D)
        if (f > 13) continue
        const e = D.map(v => v / f), w = Math.max(0, N[0] * e[0] + N[1] * e[1] + N[2] * e[2]) * .85 + .15
        if (world.ray(...o, ...e, f) >= f - .05) lamp += m.bright * w * (1 - (f / 13) ** 2) / (1 + f * f * .13)
      }
      out[at++] = Math.round(255 * Math.min(1, near / RAYS * .32 + open / RAYS * .68))
      out[at++] = Math.round(255 * Math.min(1, lamp / 1.6))
    }
  }
  writeFileSync(new URL(`../${name}.light`, import.meta.url), out)
  console.log(name, n, 'corners', keys.map(k => `${k} ${all[k].n}`).join(', '))
}
