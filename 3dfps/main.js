import { Game, MOST, ranking } from './sim.js'
import { SITES, prepare, settle, seeds, codeOf, mapOf } from './maps.js'
import { Brain, NAMES, botKit } from './bot.js'
import { View } from './view.js'
import { Input, LAYOUT, unit } from './input.js'
import { Hud, table } from './hud.js'
import { Room, tidy, valid } from './net.js'
import { Mirror, welcome, state, told, heard, carry, infoOf, kitOf, EVERY } from './sync.js'
import { WEAPONS, PRIMARY, SIDE, RACE } from './weapons.js'
import { MODES, TEAMS, LEVELS, STEP, clamp, ahead } from './shared.js'
import { eye } from './physics.js'
import { sound, unlock, play, listen, mix } from './sound.js'
import { qr, qrPath } from './qr.js'

const $ = id => document.getElementById(id)
const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v); e.append(...kids); return e }

// ---- settings

const FIRST = {
  mode: 'tdm', site: 'any', goal: { tdm: 40, ffa: 20, hold: 100 }, count: 10, level: 1, team: 0, kit: ['mako', 'stub'], name: '', look: Math.random() * 8 | 0,
  sens: 1, adsSens: 1, mouse: 1, curve: true, assist: 2, shooting: 'button', aim: 'tap', sights: false, release: true, sprint: true, stick: 'floating', reach: 1, hand: 'right', fire2: true, opacity: .7, layout: {},
  gyro: 'off', gyroSens: 1, tiltInvert: false, invert: false, buzz: true, sound: true, loud: .8, fov: 80, sharp: 'auto', told: 0
}
let set = { ...FIRST }
try { const s = JSON.parse(localStorage.rigops); for (const k in FIRST) if (typeof s[k] === typeof FIRST[k]) set[k] = s[k] } catch { }
set.kit = kitOf(set.kit)
if (!MODES[set.mode]) set.mode = 'tdm'
if (!SITES[set.site]) set.site = 'any'
set.goal = { ...FIRST.goal, ...set.goal }
const save = () => { try { localStorage.rigops = JSON.stringify(set) } catch { } }

// ---- the parts

const view = new View($('screen')), hud = new Hud(), input = new Input($('touch'), $('screen'), set)
let game = null, next = null, busy = false, room = null, ready = false, paused = false, away = false, ended = 0, page = 'match', lobbyText = ''
const guest = () => !!room && !room.host
const others = () => room?.host ? [...room.links].filter(l => l.info) : []
const alone = () => !room || room.host && !others().length

document.body.classList.toggle('touch', input.touch)
input.on.touch = () => document.body.classList.toggle('touch', input.touch)
input.on.pause = () => { if (game) pause(!paused) }
// The setting is kept, but not the leave to feel how the phone is turned.
addEventListener('click', () => { input.tilt() })
input.on.deaf = () => { if (set.gyro === 'off') return; const t = 'This phone does not tell how it is turned.'; if (game && !paused) hud.news(t); else note(t) }
input.on.table = on => { if (!game || paused) return; $('table').hidden = !on; if (on) $('table').replaceChildren(...table(game)) }

// ---- a match

function begin(g) {
  game = g
  ended = 0; paused = false
  document.body.classList.remove('menu', 'over')
  view.clear()
  hud.start(g)
  input.rest()
  input.active = true
  input.yaw = g.me.yaw; input.pitch = 0
  $('menu').hidden = $('together').hidden = $('table').hidden = true
  $('hud').hidden = $('touch').hidden = false
  input.place()
  lag = 0
  lastLife = 0
  if (!input.touch) { input.capture(); setTimeout(() => { if (game === g && !paused && !g.over && !document.pointerLockElement) hud.news('Click to look around with the mouse', 3000) }, 1200) }
  view.fov = set.fov
  play('go')
  const rules = g.rules
  hud.call(rules.name, g.mode === 'hold' ? `You are ${TEAMS[g.me.team].name}. Hold the ${g.map.middle.name.toLowerCase()}` : rules.teams ? `You are ${TEAMS[g.me.team].name}. First team to ${g.goal}` : g.mode === 'race' ? 'A kill gives the next gun' : `First to ${g.goal}`)
  if (input.touch && set.told < 2) { set.told++; save(); setTimeout(() => hud.news(set.hand === 'left' ? 'Right thumb walks, left thumb looks around. Push far ahead to run.' : 'Left thumb walks, right thumb looks around. Push far ahead to run.', 5200), 2200); setTimeout(() => hud.news('Hold the red button to shoot, and move the same thumb to aim.', 5200), 7800) }
}

function bot(g, team) {
  const used = new Set(g.soldiers.map(p => p.name)), names = NAMES.filter(n => !used.has(n)), p = g.add({ name: names[g.dice() * names.length | 0] || 'Bot', bot: true, team, kit: botKit(g.dice), look: g.dice() * 8 | 0 })
  p.brain = new Brain(p, settle(g.map), g.level)
  return p
}
// Bots fill up what people leave free, and make teams even.
function fill(g) {
  const people = g.soldiers.filter(p => !p.bot).length, want = Math.max(set.count, people)
  const bots = () => g.soldiers.filter(p => p.bot), of = t => g.soldiers.filter(p => p.team === t).length
  if (!g.rules.teams) {
    while (g.soldiers.length > want && bots().length) g.remove(bots()[0])
    while (g.soldiers.length < want) bot(g)
    return
  }
  const half = Math.ceil(want / 2)
  for (const t of [1, 2]) {
    while (of(t) > half && bots().some(p => p.team === t)) g.remove(bots().find(p => p.team === t))
    while (of(t) < half) bot(g, t)
  }
}

// The place and layout of the coming match. A new one each time.
let lastSite = ''
function choose(site = set.site) {
  const all = Object.keys(SITES), free = all.filter(k => k !== lastSite)
  if (site === 'any') site = free[Math.random() * free.length | 0]
  lastSite = site
  const l = seeds(site)
  next = { site, seed: l[Math.random() * l.length | 0] }
}
// Builds it, for the match or to be seen behind the menu.
const soon = () => new Promise(r => setTimeout(r, 30))
async function build(o) {
  // A slow phone does not wait for all of the light, it comes in on the way.
  const lit = () => Promise.race([view.loading, new Promise(r => setTimeout(r, 6000))])
  if (view.map?.site === o.site && view.map.seed === o.seed) { await lit(); return view.map }
  await soon()
  const map = prepare(o.site, o.seed)
  view.load(map)
  await lit()
  return map
}
async function show() {
  if (game && !ended) return
  if (!next) choose()
  lobby()
  if (!game) { const n = next; busy = true; buttons(); try { await build(n) } finally { if (next === n || game) busy = false; buttons() } }
}

async function start() {
  unlock()
  if (!ready || busy) return
  if (guest()) return
  if (input.touch && !document.fullscreenElement) wide(true)
  if (!input.touch) input.capture()
  if (!next) choose()
  busy = true
  buttons()
  let map
  try { map = await build(next); settle(map) } finally { busy = false; buttons() }
  next = null
  const g = new Game({ map, mode: set.mode, goal: set.goal[set.mode], level: set.level, limit: 600 })
  g.me = g.add({ ...mine(), team: set.team })
  if (room) for (const l of others()) admit(g, l)
  fill(g)
  g.step({ x: 0, z: 0, yaw: 0, pitch: 0 })
  for (const p of g.soldiers) { p.back = 0 }
  g.step({ x: 0, z: 0, yaw: 0, pitch: 0 })
  g.events.length = 0
  begin(g)
  if (room) for (const l of others()) l.send(welcome(g, l.soldier.id))
  lobby()
}
const mine = () => ({ name: set.name || 'You', kit: set.kit, look: set.look })
function admit(g, l) {
  const p = l.soldier = g.add({ ...l.info, bot: false })
  p.link = l
  // Comes in when their phone has built the map.
  p.away = true
  p.carry = carry
  return p
}

function quit() {
  game = null
  ended = 0
  input.active = false
  paused = false
  if (document.pointerLockElement) document.exitPointerLock()
  view.clear()
  document.body.classList.add('menu')
  document.body.classList.remove('over', 'down')
  $('hud').hidden = $('touch').hidden = $('scope').hidden = $('table').hidden = true
  $('blood').style.opacity = 0
  $('menu').hidden = false
  if (room?.host) { for (const l of others()) l.soldier = null; room.tell({ t: 'menu' }) }
  open(page === 'score' ? 'match' : page)
  if (guest()) lobby(); else { next = null; show() }
}

function pause(yes) {
  if (!game || yes === paused || ended && !yes) return
  paused = yes
  input.active = !yes
  input.rest()
  $('menu').hidden = !yes
  $('touch').hidden = yes
  $('hud').hidden = yes
  $('table').hidden = true
  if (yes) { if (document.pointerLockElement) document.exitPointerLock(); open('score') }
  else { unlock(); if (!input.touch) input.capture() }
}

function finish() {
  ended = performance.now()
  document.body.classList.add('over')
  input.active = false
  input.rest()
  const o = game.over, me = game.me, won = game.rules.teams ? o.team === me.team : o.p === me.id, none = game.rules.teams ? !o.team : !o.p
  play('over')
  if (!guest()) choose()
  hud.call(none ? 'Draw' : won ? 'Victory' : game.rules.teams ? 'Defeat' : `${game.find(o.p)?.name || 'Someone'} wins`)
  const g = game
  setTimeout(() => {
    if (game !== g) return
    paused = true
    if (document.pointerLockElement) document.exitPointerLock()
    $('menu').hidden = false; $('hud').hidden = $('touch').hidden = $('scope').hidden = true
    open('score')
  }, 2600)
}

// What the ear and the eye get to know.
let lastLife = 0
const CALLS = { 2: 'Double kill', 3: 'Triple kill', 4: 'Four in a row' }, ROWS = { 5: 'On fire', 8: 'Unstoppable', 12: 'Rig boss' }
function happen(e) {
  const g = game, me = g.me, p = g.find(e.p), mineIs = p === me
  view.event(g, e)
  if (e.e === 'shot') {
    play(e.w, mineIs ? .75 : 1, mineIs ? null : { x: e.o[0], y: e.o[1], z: e.o[2] })
    if (!mineIs && me.alive) {
      const [x, y, z, kind] = e.h[0], a = [me.x - e.o[0], me.y + 1.5 - e.o[1], me.z - e.o[2]], d = [x - e.o[0], y - e.o[1], z - e.o[2]], l = Math.hypot(...d) || 1, t = clamp((a[0] * d[0] + a[1] * d[1] + a[2] * d[2]) / l, 0, l)
      if (g.foes(me, p || me) && t > 3 && Math.hypot(e.o[0] + d[0] / l * t - me.x, e.o[1] + d[1] / l * t - me.y - 1.5, e.o[2] + d[2] / l * t - me.z) < 1.6) play('near', 1)
      if (kind === 1) play('metal', .8, { x, y, z })
    }
  } else if (e.e === 'stab') play('stab', 1, mineIs ? null : p)
  else if (e.e === 'boom') play('boom', 1.4, e)
  else if (e.e === 'tink') play('tink', 1, e)
  else if (e.e === 'splash') play('splash', 1, { x: e.x, y: -10, z: e.z })
  else if (e.e === 'hurt') {
    if (mineIs) { play('hurt'); if (set.buzz && input.touch) navigator.vibrate?.(e.d > 40 ? 60 : 25); const by = g.find(e.by); if (by && by !== me) hud.harm(by) }
    else if (e.by === me.id) { hud.hit(e.head, e.hp <= 0); play(e.head ? 'headhit' : 'hit') }
  } else if (e.e === 'kill') {
    hud.fell(g, e)
    if (mineIs) { me.killer = e.by; me.drowned = e.w === 'sea'; play('die'); fallen(e) }
    else if (e.by === me.id) {
      play(e.multi > 1 || ROWS[e.row] ? 'multi' : 'kill')
      if (set.buzz && input.touch) navigator.vibrate?.([20, 40, 30])
      hud.call(ROWS[e.row] || CALLS[Math.min(4, e.multi)] || (e.head ? 'Headshot' : `${p?.name} down`), e.up ? `Next: ${WEAPONS[RACE[e.up]].name}` : e.multi > 1 || ROWS[e.row] ? `${p?.name}${e.head ? ', in the head' : ''}` : e.w === 'knife' ? 'Knife' : e.w === 'nade' ? 'Grenade' : '')
    } else play('die', .5, p)
  } else if (e.e === 'spawn') {
    if (mineIs) { input.yaw = e.yaw; input.pitch = 0; me.pitch = 0; input.aims = input.lows = false; input.show(); $('dead').hidden = true; play('swap') }
  } else if (e.e === 'took') { if (mineIs) { play('take'); hud.news(e.big ? 'Supply crate: 150 health, all bullets' : 'Bullets, a grenade and health', 1200) } }
  else if (['load', 'loaded', 'dry', 'swap'].includes(e.e)) play(e.e, mineIs ? 1 : .7, mineIs ? null : p)
  else if (e.e === 'join') { if (e.info && !e.info.bot && !mineIs) hud.news(`${p?.name} joined`) }
  else if (e.e === 'hold') { if (e.t === 1 || e.t === 2) { hud.news(e.t === me.team ? 'Your team holds the middle' : `${TEAMS[e.t].name} holds the middle`, 1400); play('tap') } }
  else if (e.e === 'over') finish()
}

function fallen(e) {
  const by = game.find(e.by), p = $('dead').querySelector('p')
  p.textContent = e.w === 'sea' ? 'Overboard' : e.w === 'fall' ? 'A long way down' : by === game.me ? 'Your own grenade' : `${by?.name || 'Someone'} · ${e.w === 'nade' ? 'Grenade' : WEAPONS[e.w].name}${e.head ? ', headshot' : ''}${by?.alive ? ` · ${Math.ceil(by.hp)} health left` : ''}`
  $('again').replaceChildren(...game.mode === 'race' ? [] : PRIMARY.map(k => { const b = el('button', { textContent: WEAPONS[k].name, className: k === set.kit[0] ? 'on' : '' }); b.addEventListener('pointerdown', ev => { ev.preventDefault(); equip(0, k); for (const o of $('again').children) o.classList.toggle('on', o === b) }); return b }))
  $('dead').hidden = false
}
// Counts from the next time that one comes in.
function equip(slot, key) {
  set.kit = slot ? [set.kit[0], key] : [key, set.kit[1]]
  save()
  play('tap')
  if (game?.me) { if (guest()) room.tell({ t: 'kit', kit: set.kit }); else game.me.kit = set.kit }
  else if (guest()) introduce()
}

// ---- time

let then = 0, lag = 0, sent = 0, steps = 0, feet = 0
function frame(now) {
  requestAnimationFrame(frame)
  if (!ready) return
  const ms = now - then, dt = clamp(ms / 1000, 0, .1)
  // Behind the menu every second picture is enough.
  if (!game && ms < 30) return
  then = now
  const g = game, runs = g && !(paused && alone()) && !(guest() && away)
  if (runs) {
    input.gamepad(dt)
    const me = g.me
    input.zoom = me.alive ? 1 + (g.gun(me).zoom - 1) * me.aim : 1
    if (input.active) input.assist(g, me, dt)
    const o = [me.x, me.y + eye(me), me.z], d = ahead(input.yaw + me.kx, input.pitch + me.ky), w = g.gun(me)
    input.onTarget = null
    if (me.alive) { const far = g.world.ray(...o, ...d, w.pellets > 1 ? 22 : 110), hit = g.meets(me, o, d, far); if (hit) input.onTarget = hit.p }
    if (guest()) g.look()
    lag = Math.min(lag + dt, .12)
    while (lag >= STEP) {
      lag -= STEP
      steps++
      for (const p of g.soldiers) if (!guest() || p === me) { p.ox = p.x; p.oy = p.y; p.oz = p.z }
      const want = input.active ? input.want(g, me) : { x: 0, z: 0, yaw: input.yaw, pitch: input.pitch }
      const inAir = !me.ground
      g.step(want)
      if (inAir && me.ground && me.fell > 4) { play('land', clamp(me.fell / 12, .2, 1)); me.lift = (me.lift || 0) - me.fell * .012 }
      if (room?.host && steps % EVERY === 0) broadcast(g)
      if (game !== g) return
    }
    if (g.events.length) { const l = g.events; g.events = []; if (room?.host) queue.push(...l); for (const e of l) { happen(e); if (game !== g) return } }
    sounds(g, dt)
    if (!me.alive && !g.over) $('dead').querySelector('b').textContent = me.back > .1 ? `Back in ${Math.ceil(me.back)}` : 'Coming in…'
    if (guest() && now - heardAt > 3500 && !away) hud.news('Waiting for the host…', 800)
  }
  view.frame(g, input, g && !guest() || runs ? lag / STEP : 1, dt)
  hud.fov = view.camera.fov * Math.PI / 180
  if (g) { listen(view.camera.position.x, view.camera.position.y, view.camera.position.z, input.yaw); if (!paused) hud.frame(g, input, dt) }
  if (set.sharp === 'auto') view.keepUp(ms)
}
// Steps of everyone, by how far they went.
function sounds(g) {
  for (const p of g.soldiers) {
    if (!p.alive || !p.ground) { p.walked = 0; continue }
    const v = Math.hypot(p.vx, p.vz)
    p.walked = (p.walked || 0) + v * .0167
    if (p.walked > 2.1) { p.walked = 0; if (v > 2.8 && !(p.low > .5)) play('step', p === g.me ? .22 : g.foes(g.me, p) ? 1 : .5, p === g.me ? null : p) }
  }
}

// ---- friends

const queue = []
let heardAt = 0
function broadcast(g) {
  const s = state(g), ev = queue.splice(0)
  for (const l of others()) {
    if (!l.soldier) continue
    const e = ev.length && told(ev, l.soldier.id)
    if (e) l.send(e)
    l.quick(s)
  }
}
function note(text) { $('note').textContent = text; $('note').hidden = !text }
function introduce() { room.tell({ t: 'hi', name: set.name || 'Guest', kit: set.kit, team: set.team, look: set.look }) }

function host() {
  if (room) return
  room = new Room(null, {
    ready: () => invite(), state: t => invite(t), ended: t => { room = null; note(t); lobby(); invite() }, join() { },
    leave(l) {
      if (l.soldier && game) { const n = l.soldier.name; game.remove(l.soldier); fill(game); hud.news(`${n} left`) }
      lobby()
    },
    message(l, m) {
      if (m.t === 'hi') {
        l.info = infoOf(m)
        const names = [set.name || 'Host', ...others().filter(o => o !== l).map(o => o.info.name)]
        for (let i = 2, n = l.info.name; names.includes(l.info.name); i++) l.info.name = `${n.slice(0, 10)} ${i}`
        if (game && !l.soldier) {
          if (game.over) { l.send('{"t":"wait"}') } else {
            // In place of a bot.
            const bots = game.soldiers.filter(p => p.bot && (!game.rules.teams || !l.info.team || p.team === l.info.team))
            if (bots.length && game.soldiers.length >= set.count) { const b = bots[bots.length - 1]; if (game.rules.teams) l.info.team = b.team; game.remove(b) }
            const p = admit(game, l)
            p.back = 0
            fill(game)
            l.send(welcome(game, p.id))
          }
        }
        lobby()
      } else if (m.t === 'built') { if (l.soldier?.away && game && m.key === codeOf(game.map)) { l.soldier.away = false; l.soldier.back = 0 } }
      else if (l.soldier && game) heard(game, l.soldier, m)
    }
  })
  lobby()
}

function join(code) {
  pending = null
  if (room) room.close()
  if (game) quit()
  note('')
  room = new Room(code, {
    state: t => { lobbyText = t; party([], t) }, join() { heardAt = performance.now(); introduce() }, leave() { if (game) hud.news('Connecting again…', 4000) },
    ended(t) { room = null; if (game) quit(); note(t); lobby() },
    message(l, m) {
      heardAt = performance.now()
      if (m.t === 'start') {
        pending = [m]
        if (ready) enter()
      } else if (m.t === 'lobby') { party(m.list.map(n => String(n).slice(0, 14)), String(m.text).slice(0, 200)); const o = mapOf(m.map); if (o && ready && !game && !pending) build(o).catch(() => { }) }
      else if (m.t === 'menu') { pending = null; if (game) quit(); party([], 'The host is choosing the next match') }
      else if (m.t === 'wait') party([], 'This match just ended, the next one is yours too')
      else if (m.t === 'away') { away = !!m.yes; if (game && away) hud.news('The host is away for a moment', 60000); else if (game) hud.news('The host is back', 1200) }
      else if (pending) { if (m.t === 'e') pending.push(m) }
      else if (game instanceof Mirror) game.hear(m)
    }
  })
  history.replaceState(null, '', location.pathname)
  party([], 'Connecting…')
}
let pending = null
async function enter() {
  const mine = pending, m = mine[0]
  away = false
  if (!SITES[m.site] || !Number.isInteger(m.seed)) { pending = null; return }
  if (game) quit()
  note('')
  party([], `Building the ${SITES[m.site].name.toLowerCase()}…`)
  try {
    const map = await build({ site: m.site, seed: m.seed })
    if (pending !== mine || !room) return
    pending = null
    come(m, map)
    for (const e of mine.slice(1)) game?.hear(e)
    room.tell({ t: 'built', key: codeOf(map) })
  } catch (e) { console.error(e); pending = null; room?.close(); room = null; note('That did not work. Reload the page on both phones.'); lobby() }
}
function come(m, map) {
  const g = new Mirror(m, t => { for (const l of room?.links || []) l.send(t) }, t => { for (const l of room?.links || []) l.quick(t) }, map)
  if (!g.me) throw Error('no soldier')
  const was = game
  begin(g)
  if (was) paused = false
}

function lobby() {
  if (!room) { party(null); buttons(); return }
  if (room.host) {
    const list = [set.name || 'Host', ...others().map(l => l.info.name)], text = game ? 'In a match' : `The host starts the match: ${MODES[set.mode].name}${next ? ` on the ${SITES[next.site].name.toLowerCase()}` : ''}, bots ${LEVELS[set.level].toLowerCase()}`
    for (const l of others()) l.send(JSON.stringify({ t: 'lobby', list, text, map: next && codeOf(next) }))
    party(list, others().length ? 'You start the match' : 'Room open, no one here yet')
  }
  buttons()
}
function party(list, text) {
  $('party').hidden = !list
  if (list) { $('party').querySelector('ul').replaceChildren(...list.map(n => el('li', { textContent: n }))); $('party').querySelector('p').textContent = text || '' }
  $('closeRoom').textContent = room?.host ? 'Close room' : 'Leave'
  buttons()
}
function closeRoom() { const r = room; room = null; r?.close(); if (game && r && !r.host) quit(); lobby(); invite() }

const link = () => room?.host && room.up ? `${location.origin}${location.pathname}#${room.code}` : ''
function invite(text) {
  const l = link(), rows = l && qr(l)
  $('code').textContent = l ? room.code : '·····'
  $('copy').disabled = !l; $('share').disabled = !l || !navigator.share
  $('roomState').textContent = text || (l ? 'Scan it, open the link or type the code. Friends can come in at any time, up to eight people.' : 'Opening a room…')
  $('qr').replaceChildren()
  if (!rows) return
  const { size, d } = qrPath(rows), path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  $('qr').setAttribute('viewBox', `0 0 ${size} ${size}`); path.setAttribute('d', d); $('qr').append(path)
}

// ---- menus

function buttons() {
  const b = $('play')
  b.disabled = !ready || busy || guest() && !game || guest() && !!ended
  b.textContent = !ready ? 'Loading' : busy ? 'Building' : game && !ended ? 'Continue' : guest() ? 'Host starts' : ended ? 'Next match' : 'Play'
  $('leave').hidden = !game || guest()
  $('friends').hidden = guest()
}

const PAGES = [['match', 'Match'], ['score', 'Score'], ['guns', 'Loadout'], ['controls', 'Controls'], ['more', 'Settings']]
function open(name) {
  if (name === 'match' && game && !ended) name = 'score'
  if (name === 'score' && !game) name = 'match'
  page = name
  $('tabs').replaceChildren(...PAGES.filter(([k]) => k === 'score' ? game : k === 'match' ? !game || ended && !guest() : true).map(([k, t]) => { const b = el('button', { textContent: t, role: 'tab' }); b.setAttribute('aria-selected', k === page); b.addEventListener('click', () => { play('tap'); open(k) }); return b }))
  $('tabs').setAttribute('role', 'tablist')
  $('pages').replaceChildren(MAKE[name]())
  buttons()
}
const changed = () => { save(); if (room?.host && !game) lobby() }

function choice(label, key, options, { note: text, wide: w, then: f, get = () => set[key], put = v => { set[key] = v } } = {}) {
  const box = el('div', { className: 'pick', role: 'group', 'aria-label': label }), draw = () => box.replaceChildren(...options.map(([v, t]) => { const b = el('button', { textContent: t }); b.setAttribute('aria-pressed', get() === v); b.addEventListener('click', () => { put(v); play('tap'); changed(); draw(); f?.(v) }); return b }))
  draw()
  return el('div', { className: `field${w ? ' wide' : ''}` }, el('span', { textContent: label }), box, ...text ? [el('small', { textContent: text })] : [])
}
const yes = (label, key, more) => choice(label, key, [[true, 'On'], [false, 'Off']], more)
function range(label, key, min, max, step, show = v => v.toFixed(2).replace(/0$/, ''), f) {
  const i = el('input', { type: 'range', min, max, step, id: 'r-' + key }), o = el('output', { textContent: show(set[key]) })
  i.value = set[key]
  i.addEventListener('input', () => { set[key] = +i.value; o.textContent = show(set[key]); save(); f?.() })
  return el('div', { className: 'field' }, el('label', { textContent: label, htmlFor: 'r-' + key }), el('div', { className: 'slide' }, i, o))
}
const pageOf = (two, ...kids) => el('div', { className: `page${two ? ' two' : ''}` }, ...kids)

// A picture of a gun, from its own model.
const pictures = {}
function picture(key) {
  if (!pictures[key]) pictures[key] = view.portrait(key)
  const c = el('canvas', { width: pictures[key].width, height: pictures[key].height })
  c.getContext('2d').drawImage(pictures[key], 0, 0)
  c.setAttribute('aria-hidden', 'true')
  return c
}
function arms(slot, keys) {
  const box = el('div', { className: 'guns' }), draw = () => box.replaceChildren(...keys.map(k => {
    const w = WEAPONS[k], bar = v => el('dd', {}, el('i', { style: `width:${clamp(v, 5, 100)}%` }))
    const b = el('button', {}, ...ready ? [picture(k)] : [], el('span', { textContent: w.name }), el('small', { textContent: `${w.kind}. ${w.about}` }),
      el('dl', {}, el('dt', { textContent: 'Damage' }), bar(w.dmg * w.pellets ** .7 * .95), el('dt', { textContent: 'Rate' }), bar(w.rpm / 9), el('dt', { textContent: 'Reach' }), bar(w.far[0] * 1.05 + 14)))
    b.setAttribute('aria-pressed', set.kit[slot] === k)
    b.addEventListener('click', () => { equip(slot, k); draw() })
    return b
  }))
  draw()
  return box
}

// The coming layout: its code, another one, or one that a friend told.
function layout(draw) {
  if (!next) choose()
  const s = SITES[next.site], i = el('input', { id: 'layout', value: codeOf(next), maxLength: 6, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, enterKeyHint: 'done' }), b = el('button', { textContent: 'New layout' })
  const go = () => { play('tap'); show().then(draw); draw() }
  b.addEventListener('click', () => { choose(); go() })
  i.addEventListener('change', () => { const o = mapOf(i.value); if (o) { next = o; lastSite = o.site; go() } else i.value = codeOf(next) })
  return el('div', { className: 'field wide' }, el('label', { textContent: 'Layout', htmlFor: 'layout' }), el('div', { className: 'code' }, i, b), el('small', { textContent: `${s.name}, ${s.size.toLowerCase()}. ${s.about}. Every match has its own layout, the code brings one back.` }))
}

const MAKE = {
  match() {
    const modes = el('div', { className: 'modes', role: 'group', 'aria-label': 'Mode' }), rest = el('div', { className: 'page two', style: 'grid-column:1/-1' })
    const draw = () => {
      modes.replaceChildren(...Object.entries(MODES).map(([k, m]) => { const b = el('button', {}, el('span', { textContent: m.name }), el('small', { textContent: m.about })); b.setAttribute('aria-pressed', set.mode === k); b.addEventListener('click', () => { set.mode = k; play('tap'); changed(); draw() }); return b }))
      const m = MODES[set.mode]
      rest.replaceChildren(
        choice('Map', 'site', [['any', 'Any'], ...Object.entries(SITES).map(([k, s]) => [k, s.name])], { wide: true, then: () => { choose(); show().then(draw) } }), layout(draw),
        ...m.goals.length ? [choice('Kills to win', 'goal', m.goals.map(v => [v, v]), { get: () => set.goal[set.mode], put: v => { set.goal[set.mode] = v } })] : [],
        choice('Players', 'count', [2, 4, 6, 8, 10, 12].map(v => [v, v]), {}),
        choice('Bots', 'level', LEVELS.map((t, i) => [i, t])),
        ...m.teams ? [choice('Your team', 'team', [[0, 'Any'], [1, 'Blue'], [2, 'Red']])] : [])
    }
    draw()
    return guest() ? pageOf(false, el('p', { textContent: 'The host chooses the match. Pick your guns under Loadout meanwhile.' })) : pageOf(true, modes, rest)
  },
  score() {
    const kids = []
    if (ended) { const o = game.over, t = game.rules.teams; kids.push(el('p', { className: 'result', textContent: t ? o.team ? `${TEAMS[o.team].name} wins, ${game.score[o.team]} to ${game.score[3 - o.team]}` : 'Draw' : o.p ? `${game.find(o.p)?.name || 'Someone'} wins` : 'Draw' })) }
    return pageOf(false, ...kids, el('ol', { className: 'table' }, ...table(game)))
  },
  guns: () => pageOf(false, arms(0, PRIMARY), el('span', { textContent: 'Second gun', style: 'color:var(--dim)' }), arms(1, SIDE), ...game ? [el('small', { textContent: 'A new choice counts from the next time you come in.', style: 'color:var(--dim)' })] : []),
  controls() {
    if (!input.touch) return pageOf(true,
      range('Mouse speed', 'mouse', .2, 3, .05), range('In the sights', 'adsSens', .3, 2, .05), yes('Invert up and down', 'invert'),
      help([['W A S D', 'Walk. Shift runs, Space jumps, C crouches, or slides while running'], ['Mouse', 'Left shoots, right looks through the sights'], ['1 2 3, Q, wheel', 'Guns'], ['R, G, V', 'Reload, grenade, knife'], ['Tab, Esc', 'Score, pause'], ['Gamepad', 'Sticks walk and look, triggers aim and shoot, A jumps, B crouches, X reloads, Y changes the gun, LB grenade, RB knife']]))
    return pageOf(true,
      choice('Shooting', 'shooting', [['button', 'By button'], ['auto', 'By itself']], { note: 'By itself: shoots when someone is in the cross. The button works too.' }),
      choice('Aim help', 'assist', [[0, 'Off'], [1, 'Low'], [2, 'Mid'], [3, 'High']], { note: 'The view slows down on others and follows them a little.' }),
      range('Turning speed', 'sens', .3, 2.5, .05), range('In the sights', 'adsSens', .3, 2, .05),
      yes('Quick swipes', 'curve', { note: 'Quick swipes turn farther, slow ones are finer.' }),
      choice('Sights button', 'aim', [['tap', 'Tap'], ['hold', 'Hold']]),
      yes('Sights on shooting', 'sights'), yes('Sniper on release', 'release', { note: 'Hold the red button to look through the scope, let go to shoot.' }),
      choice('Stick', 'stick', [['floating', 'Under thumb'], ['fixed', 'Fixed']]), range('Stick distance', 'reach', .5, 2, .05, v => Math.round(v * 100) + '%', () => input.place()), yes('Run when pushed up', 'sprint', { note: 'Off: runs only when pushed far beyond the ring.' }),
      yes('Left red button', 'fire2', { then: () => input.place() }), choice('Walk with', 'hand', [['right', 'Left hand'], ['left', 'Right hand']], { then: () => input.place() }),
      choice('Turn the phone', 'gyro', [['off', 'Off'], ['aim', 'In sights'], ['always', 'Always']], { note: 'Aims by turning the phone itself, on top of the thumb.', then: async v => { if (v !== 'off' && !await input.tilt()) { set.gyro = 'off'; save(); open('controls'); note('This phone does not let the page feel how it is turned.') } } }),
      range('Phone speed', 'gyroSens', .2, 4, .1), yes('Phone up and down reversed', 'tiltInvert'), range('How visible', 'opacity', .2, 1, .05, v => Math.round(v * 100) + '%', () => input.place()), yes('Vibrate', 'buzz'),
      el('div', { className: 'field wide' }, (() => { const b = el('button', { textContent: 'Move and resize the buttons' }); b.addEventListener('click', edit); return b })()))
  },
  more: () => pageOf(true,
    (() => { const i = el('input', { id: 'name', maxLength: 12, value: set.name, placeholder: 'You', autocomplete: 'nickname', enterKeyHint: 'done' }); i.addEventListener('change', () => { set.name = i.value.trim(); save(); if (guest()) introduce(); else lobby() }); return el('div', { className: 'field' }, el('label', { textContent: 'Your name', htmlFor: 'name' }), i) })(),
    yes('Sound', 'sound', { then: tune }), range('Loudness', 'loud', 0, 1, .05, v => Math.round(v * 100) + '%', tune), range('Field of view', 'fov', 60, 110, 1, v => v + '°', () => { view.fov = set.fov }),
    choice('Picture', 'sharp', [['auto', 'Auto'], ['low', 'Fast'], ['high', 'Sharp']], { then: tune, note: 'Auto uses fewer pixels when the phone cannot keep up.' }),
    help([['Sliding', 'Crouch while running'], ['Ledges', 'Jump towards one to climb it, up to about your own height'], ['Yellow crates', 'In the middle of the map: more health than usual and all bullets. A new one comes after half a minute'], ['Packs', 'Whoever falls leaves one: bullets, a grenade and some health'], ['Health', 'Comes back by itself after five seconds without a hit'], ['Knife', 'One stab in the back is enough'], ['Ladders', 'Walk against one to go up, away from it to go down'], ['Falls', 'More than one storey hurts'], ['Friends', 'The one who opens the room has to stay. Bots make room for people.']]))
}
const help = l => el('dl', { className: 'help' }, ...l.map(([a, b]) => el('div', {}, el('dt', { textContent: a }), el('dd', { textContent: b }))))

function tune() {
  sound.on = set.sound; sound.level = set.loud * .9
  mix(!!game)
  view.best = set.sharp === 'low' ? .6 : 1
  view.scale = set.sharp === 'low' ? .6 : set.sharp === 'high' ? 1 : Math.min(view.scale, 1)
  view.resize()
}

// ---- own places for the buttons

function edit() {
  let pick = null
  const layer = $('touch'), all = [...layer.querySelectorAll('[data-b]'), $('stick')], key = e => e.dataset.b || 'stick'
  const choose = e => { pick = e; for (const o of all) o.classList.toggle('picked', o === e) }
  const saveIt = (k, o) => { set.layout = { ...set.layout, [k]: { ...set.layout[k], ...o } }; save(); input.place() }
  const down = ev => {
    const e = ev.target.closest('[data-b],#stick')
    if (!e) return
    ev.preventDefault()
    choose(e)
    const box = e.getBoundingClientRect(), ox = ev.clientX - box.left - box.width / 2, oy = ev.clientY - box.top - box.height / 2, css = getComputedStyle(document.documentElement), inset = n => parseFloat(css.getPropertyValue(n)) || 0
    const move = m => {
      const left = !!LAYOUT[key(e)].left !== (set.hand === 'left'), u = unit(), x = m.clientX - ox, y = m.clientY - oy
      saveIt(key(e), { x: clamp(((left ? x : innerWidth - x) - inset(left ? '--l' : '--r')) / u, 20, innerWidth / u - 20), y: clamp((innerHeight - y - inset('--b')) / u, 20, innerHeight / u - 20) })
    }
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up) }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  const act = ev => {
    const what = ev.target.dataset.do
    if (!what) return
    if (what === 'reset') { set.layout = {}; save(); input.place() }
    else if (what === 'done') {
      layer.removeEventListener('pointerdown', down); $('edit').removeEventListener('click', act)
      choose(null)
      $('edit').hidden = true; layer.hidden = true; $('menu').hidden = false
      document.body.classList.remove('edits')
    } else if (pick) { const k = key(pick), s = set.layout[k]?.s ?? LAYOUT[k].s; saveIt(k, { s: clamp(s + (what === 'more' ? 6 : -6), 34, 190) }) }
  }
  input.active = false
  $('menu').hidden = true; layer.hidden = false; $('edit').hidden = false
  document.body.classList.add('edits')
  input.place()
  choose(layer.querySelector('[data-b=fire]'))
  layer.addEventListener('pointerdown', down); $('edit').addEventListener('click', act)
}

async function wide(on) {
  try {
    if (on ?? !document.fullscreenElement) { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape') } else await document.exitFullscreen()
  } catch { }
}

// ---- buttons

$('play').addEventListener('click', () => { unlock(); if (game && !ended) pause(false); else start() })
$('pause').addEventListener('click', () => pause(true))
$('leave').addEventListener('click', () => { if (guest()) closeRoom(); else quit() })
$('friends').addEventListener('click', () => { note(''); unlock(); host(); invite(); $('together').hidden = false })
$('closeTogether').addEventListener('click', () => { $('together').hidden = true })
$('closeRoom').addEventListener('click', closeRoom)
$('copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(link()); $('copy').textContent = 'Copied'; setTimeout(() => { $('copy').textContent = 'Copy link' }, 1500) } catch { $('roomState').textContent = link() } })
$('share').addEventListener('click', () => navigator.share({ title: 'Rig Ops', url: link() }).catch(() => { }))
$('joinForm').addEventListener('submit', e => { e.preventDefault(); const c = tidy($('joinCode').value); if (!valid(c)) { $('roomState').textContent = 'A code has five letters.'; return } $('together').hidden = true; if (room?.host) closeRoom(); join(c) })
$('full').addEventListener('click', () => wide())
$('full').hidden = !document.documentElement.requestFullscreen
addEventListener('resize', () => { document.documentElement.style.setProperty('--u', unit()); view.resize(); input.place() })
document.addEventListener('visibilitychange', () => {
  if (room?.host) room.tell({ t: 'away', yes: document.hidden })
  if (document.hidden && game && !ended && alone()) pause(true)
  then = performance.now()
})
addEventListener('pagehide', () => room?.close())
document.addEventListener('pointerdown', unlock, { capture: true })
addEventListener('gamepadconnected', () => { if (game) hud.news('Gamepad connected') })

// ---- here it begins

open('match')
document.documentElement.style.setProperty('--u', unit())
const code = tidy(location.hash.slice(1))
if (valid(code)) join(code)
choose()
view.load(prepare(next.site, next.seed)).then(() => {
  ready = true
  tune()
  buttons()
  open(page)
  if (pending && room) enter()
  requestAnimationFrame(t => { then = t; frame(t) })
}).catch(e => { console.error(e); note('This browser cannot show 3D pictures. Another one may.'); $('play').textContent = 'Not possible' })
// For looking at things from the console, and for the tests in a browser.
window.rig = { view, input, get game() { return game }, get room() { return room } }
