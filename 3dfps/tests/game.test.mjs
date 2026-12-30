// node --test 3dfps/tests/*.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, ranking } from '../sim.js'
import { Nav } from '../nav.js'
import { Brain, botKit } from '../bot.js'
import { walk, tall } from '../physics.js'
import { WEAPONS, RACE } from '../weapons.js'
import { yawTo, STEP } from '../shared.js'

const first = new Game({ mode: 'tdm' }), nav = new Nav(first.world, first.map)
const match = (o, n) => {
  const g = new Game(o)
  for (let i = 0; i < n; i++) { const p = g.add({ name: 'Bot ' + i, bot: true, kit: botKit(g.dice) }); p.brain = new Brain(p, nav, o.level) }
  return g
}
const still = { x: 0, z: 0, yaw: 0, pitch: 0 }
const duel = (mode = 'ffa') => {
  const g = new Game({ mode }), a = g.add({ name: 'A', kit: ['mako', 'stub'] }), b = g.add({ name: 'B', kit: ['mako', 'stub'] })
  g.me = a
  b.link = {}
  g.step(still); a.back = b.back = 0; g.step(still)
  g.place(a, -24, 0, -9, 0); g.place(b, -24, 0, -13, 0)
  a.safe = b.safe = 0
  a.up = 0
  return { g, a, b }
}

test('one can stand where the map says, and get everywhere', () => {
  const { map, world } = first
  for (const l of [...map.starts, map.spots, map.nests]) for (const [x, y, z] of l) {
    assert.ok(world.free(x, y, z), `${x} ${y} ${z} is taken`)
    assert.ok(Math.abs(world.under(x, y, z) - y) < .01, `${x} ${y} ${z} has no floor`)
    assert.ok(nav.closest(x, y, z, 2, true) >= 0, `${x} ${y} ${z} cannot be reached`)
  }
  assert.equal(nav.lost, undefined)
})

test('a bot alone walks to every spot and nest, over stairs and ladders', () => {
  const g = match({ mode: 'ffa', level: 1 }, 1), p = g.soldiers[0]
  g.step()
  p.back = 0
  g.step()
  for (const [x, y, z] of [...g.map.nests, ...g.map.spots]) {
    let t = 0
    p.brain.reset()
    while (t < 60 && Math.hypot(p.x - x, p.y - y, p.z - z) > 1.5) {
      p.brain.spot = { x, y, z, old: 0, id: 0 }
      g.step()
      assert.ok(p.alive, `fell on the way to ${x} ${y} ${z}`)
      t += STEP
    }
    assert.ok(t < 60, `did not get to ${x} ${y} ${z}, is at ${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}`)
  }
})

test('every mode comes to an end with bots alone', () => {
  for (const [mode, level] of [['tdm', 1], ['ffa', 2], ['race', 3]]) {
    const g = match({ mode, level, limit: 900 }, 8)
    while (!g.over && g.time < 901) { g.step(); for (const e of g.events) for (const k in e) assert.ok(!Number.isNaN(e[k])); g.events.length = 0 }
    assert.ok(g.over, mode)
    if (mode === 'tdm') assert.equal(g.score[1] + g.score[2] > 20, true)
    if (mode === 'race') assert.equal(ranking(g)[0].rank, RACE.length)
  }
})

test('a jump gets onto a crate, walking does not', () => {
  for (const [jumps, high] of [[true, 1.2], [false, 0]]) {
    const p = { x: -24.9, y: 0, z: -21.4, vx: 0, vy: 0, vz: 0, yaw: 0, low: 0, ground: true }
    let top = 0
    for (let i = 0; i < 40; i++) { walk(first.world, p, { x: 0, z: 1, jump: jumps && i === 5 }, STEP); if (p.ground) top = Math.max(top, p.y) }
    assert.ok(Math.abs(top - high) < .01, `up to ${top}`)
  }
})

test('no one falls through or gets stuck, whatever they press', () => {
  const { world, map } = first
  let a = 7
  const rnd = () => (a = a * 16807 % 2147483647) / 2147483647
  for (let n = 0; n < 60; n++) {
    const s = map.starts[0][n % map.starts[0].length], p = { x: s[0], y: s[1], z: s[2], vx: 0, vy: 0, vz: 0, yaw: 0, low: 0, ground: true }
    let want = {}
    for (let i = 0; i < 1500 && p.y > map.drowned; i++) {
      if (i % 20 === 0) want = { x: rnd() * 2 - 1, z: rnd() * 2 - .6, jump: rnd() < .3, low: rnd() < .2, sprint: rnd() < .5 }, p.yaw += rnd() * 2 - 1
      walk(world, p, want, STEP)
      assert.ok(world.free(p.x, p.y + .002, p.z, tall(p) - .01, .33), `inside something at ${p.x} ${p.y} ${p.z}`)
    }
  }
})

test('bullets hurt more in the head, less far away, and not through walls', () => {
  const { g, a, b } = duel()
  const hp = (dx, y, dz, w = 'mako') => {
    b.hp = 100; b.alive = true
    g.place(a, -24, 0, -9, 0); a.safe = 0
    Object.assign(b, { x: a.x + dx, y: 0, z: a.z + dz, safe: 0 })
    const o = [a.x, 1.6, a.z], v = [b.x - o[0], y - o[1], b.z - o[2]], l = Math.hypot(...v)
    g.shoot(a, WEAPONS[w], o, [v.map(q => q / l)])
    return 100 - Math.max(0, b.hp)
  }
  assert.equal(hp(0, 1.1, -4), 26)
  assert.equal(hp(0, 1.62, -4), 52)
  assert.ok(hp(0, .3, -4) < 26)
  b.past.length = 0
  assert.equal(hp(-10, 1.1, 12), 0)
})

test('a shot from an older picture hits where the other one was', () => {
  const { g, a, b } = duel()
  for (let i = 0; i < 30; i++) { b.x = -24 + i * .1; g.step(still) }
  const at = g.time - 20 * STEP, x = -24 + 9 * .1, o = [a.x, 1.6, a.z], v = [x - o[0], -.5, b.z - o[2]], l = Math.hypot(...v)
  b.hp = 100
  g.shoot(a, WEAPONS.mako, o, [v.map(q => q / l)])
  assert.equal(b.hp, 100)
  g.shoot(a, WEAPONS.mako, o, [v.map(q => q / l)], at)
  assert.equal(b.hp, 74)
})

test('teams do not hurt their own, and kills count for the team', () => {
  const g = new Game({ mode: 'tdm', goal: 2 }), l = [1, 1, 2].map(team => g.add({ name: 'x', team, kit: ['mako', 'stub'] }))
  for (const p of l) { g.spawn(p); p.safe = 0 }
  assert.equal(g.foes(l[0], l[1]), false)
  g.hurt(l[2], 200, l[0], 'mako', true)
  assert.deepEqual(g.score, [0, 1, 0])
  assert.equal(l[0].heads, 1)
  g.spawn(l[2]); l[2].safe = 0
  g.hurt(l[2], 200, l[1], 'mako')
  assert.equal(g.over.team, 1)
})

test('a knife in the back is enough, in the front it is not', () => {
  const { g, a, b } = duel()
  for (const [yaw, dead] of [[Math.PI, false], [0, true]]) {
    b.hp = 100; b.alive = true; b.safe = 0; b.back = 9
    Object.assign(b, { x: -24, y: 0, z: -10.4, yaw })
    g.place(a, -24, 0, -9, 0)
    g.stab(a, WEAPONS.knife)
    assert.equal(!b.alive, dead)
  }
})

test('yaw and direction agree', () => assert.ok(Math.abs(yawTo(0, -1)) < 1e-9 && Math.abs(yawTo(-1, 0) - Math.PI / 2) < 1e-9))
