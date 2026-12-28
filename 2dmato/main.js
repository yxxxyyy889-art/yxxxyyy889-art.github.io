import { Game } from './sim.js'
import { WEAPONS, SLOTS, STARTERS } from './weapons.js'
import { View } from './view.js'
import { Input } from './input.js'
import { play, sound, unlock } from './sound.js'

const $ = id => document.getElementById(id)
const KEY = 'mato2d_v1'
// ink is color again, in the order that the ground keeps its pixels.
const LOOKS = [
  { color: '#63d68b', light: '#c2f5d3', ink: 0xff8bd663 },
  { color: '#5ea9ff', light: '#c7e1ff', ink: 0xffffa95e },
  { color: '#ff7f6b', light: '#ffd2c9', ink: 0xff6b7fff },
  { color: '#f0c44c', light: '#fff0bf', ink: 0xff4cc4f0 }
]
const NAMES = ['Kasti', 'Onki', 'Multa', 'Kiemura', 'Liero', 'Luikero', 'Mutka', 'Tahma']
const shuffle = a => a.map(v => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(v => v[1])

const settings = { bots: 2, level: 1, goal: 10, sound: true, taught: false, weapons: STARTERS.slice() }
try {
  const old = JSON.parse(localStorage.getItem(KEY)) ?? {}
  for (const [key, ok] of [['bots', [1, 2, 3]], ['level', [0, 1, 2]], ['goal', [5, 10, 20]], ['sound', [true, false]], ['taught', [true, false]]]) if (ok.includes(old[key])) settings[key] = old[key]
  const kept = Array.isArray(old.weapons) ? [...new Set(old.weapons)].filter(k => Object.hasOwn(WEAPONS, k)).slice(0, SLOTS) : []
  if (kept.length) settings.weapons = kept
} catch { }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(settings)) } catch { } }

const touch = yes => {
  if (document.body.classList.contains('touch') === yes && document.body.classList.contains('mouse') !== yes) return
  document.body.classList.toggle('touch', yes)
  document.body.classList.toggle('mouse', !yes)
  view?.resize()
}
let view = null
touch(matchMedia('(pointer: coarse)').matches)
view = new View($('screen'), $('map'))
const input = new Input($('hud'))
addEventListener('pointerdown', e => { unlock(); if (e.pointerType === 'touch') touch(true) }, true)
addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) touch(false) }, true)
addEventListener('resize', () => view.resize())
// iOS zooms on a pinch whatever the viewport says.
addEventListener('gesturestart', e => e.preventDefault())

// ---- rounds

let game, me = null, state = 'menu', newsAt = 0, ended = 0

function bot(name, look) {
  const weapons = shuffle(Object.keys(WEAPONS).filter(k => k !== 'dirtball')).slice(0, SLOTS)
  return { name, ...look, bot: true, level: settings.level, weapons }
}

function demo() {
  const names = shuffle(NAMES)
  game = new Game({ goal: 1e9, players: LOOKS.map((l, k) => bot(names[k], l)) })
  me = null
  view.load(game)
}

function start() {
  const names = shuffle(NAMES)
  game = new Game({
    goal: settings.goal,
    players: [{ name: 'You', ...LOOKS[0], weapons: settings.weapons }, ...LOOKS.slice(1, settings.bots + 1).map((l, k) => bot(names[k], l))]
  })
  me = game.worms[0]
  ended = 0
  input.release()
  input.aim = 0
  view.load(game)
  view.follow(me, 1)
  $('scores').replaceChildren(...game.worms.map(w => Object.assign(row(w), { className: w === me ? 'you' : '' })))
  $('slots').replaceChildren(...me.slots.map((s, k) => {
    const el = document.createElement('div')
    el.append(document.createElement('i'), Object.assign(document.createElement('span'), { textContent: `${k + 1} ${s.def.name}` }))
    return el
  }))
  show('play')
  if (settings.taught || !document.body.classList.contains('touch')) return news(`First to ${settings.goal} kills`)
  news('Tap the left stick to jump, the right one for the rope. Push the right one to its edge to fire.', 7000)
  settings.taught = true
  save()
}

function row(w) {
  const li = document.createElement('li')
  li.style.setProperty('--c', w.color)
  li.append(Object.assign(document.createElement('span'), { textContent: w.name }), document.createElement('b'))
  return li
}

function show(next) {
  state = next
  $('menu').hidden = next !== 'menu'
  $('paused').hidden = next !== 'pause' && next !== 'over'
  $('hud').hidden = next === 'menu'
  document.body.classList.toggle('playing', next === 'play')
  input.release()
  if (next === 'pause' || next === 'over') {
    $('pausedTitle').textContent = next === 'pause' ? 'Paused' : game.over === me ? 'You won' : `${game.over.name} won`
    $('resume').hidden = next === 'over'
    $('again').classList.toggle('main', next === 'over')
    $('table').replaceChildren(...[...game.worms].sort((a, b) => b.frags - a.frags || a.deaths - b.deaths).map(w => {
      const li = row(w)
      li.lastChild.textContent = w.frags
      li.lastChild.append(Object.assign(document.createElement('small'), { textContent: ` / ${w.deaths} ${w.deaths === 1 ? 'death' : 'deaths'}` }))
      return li
    }))
    $(next === 'over' ? 'again' : 'resume').focus({ preventScroll: true })
  }
}

const pause = () => { if (state === 'play') show('pause'); else if (state === 'pause') show('play') }
function news(text, time = 2200) {
  $('news').textContent = text
  $('news').classList.add('on')
  newsAt = performance.now() + time
}

Object.assign(input.on, {
  active: () => state === 'play',
  pause,
  jump() {
    if (state !== 'play' || me.dead) return
    // Held for a moment, for a tap just before landing.
    me.in.jump = 9
    const way = input.lean
    if (way && me.ground && !input.move.x) me.vx = way
  },
  rope() { if (state === 'play' && !me.dead) me.in.rope = 1 },
  next(step) { if (state === 'play') game.pick(me, step) },
  slot(k) { if (state === 'play' && me.slots[k]) game.pick(me, k - me.cur) }
})

// ---- what happened

function react() {
  // Without a player there is nobody to hear it.
  const list = game.events.splice(0)
  if (!me) return
  for (const e of list) {
    const far = Math.hypot(e.x - me.x, e.y - me.y), v = e.who === me ? 1 : Math.max(0, 1 - far / 300) * .7
    play(e.type === 'fire' ? e.sound : e.type, e.who === me || !['loaded', 'pick'].includes(e.type) ? v : 0)
    if (e.type === 'boom') view.shake = Math.max(view.shake, e.r * .45 * Math.max(0, 1 - far / 180))
    if (e.who !== me && e.by !== me) continue
    if (e.type === 'hurt' && e.who === me && e.amount > 8) { view.shake = Math.max(view.shake, 4); navigator.vibrate?.(25) }
    if (e.type === 'take') news(e.kind === 'health' ? 'Health' : 'All weapons loaded')
    if (e.type === 'die') {
      if (e.who === me) { news(e.by ? `${e.by.name} got you` : 'You blew yourself up'); navigator.vibrate?.(80) }
      else news(`You got ${e.who.name}`)
    }
  }
}

function hud() {
  const s = me.slots[me.cur], hp = Math.ceil(me.hp)
  const full = s => s.load ? 1 - s.load / s.def.load : s.ammo / s.def.clip
  $('health').firstChild.style.transform = `scaleX(${hp / 100})`
  $('health').lastChild.textContent = hp
  $('health').setAttribute('aria-valuenow', hp)
  $('health').classList.toggle('low', hp < 35)
  game.worms.forEach((w, k) => { $('scores').children[k].lastChild.textContent = w.frags })
  $('weapon').children[0].style.transform = `scaleX(${full(s)})`
  $('weapon').children[1].textContent = s.def.name
  $('weapon').classList.toggle('loading', !!s.load)
  $('aim').classList.toggle('roped', !!me.rope)
  me.slots.forEach((o, k) => {
    const el = $('slots').children[k]
    el.firstChild.style.transform = `scaleX(${full(o)})`
    el.className = (k === me.cur ? 'on ' : '') + (o.load ? 'loading' : '')
  })
  if (newsAt && performance.now() > newsAt) { $('news').classList.remove('on'); newsAt = 0 }
}

// ---- the loop

const STEP = 1000 / 60
let last = performance.now(), owed = 0
function frame(now) {
  requestAnimationFrame(frame)
  let passed = Math.min(100, now - last)
  last = now
  if (state !== 'pause') {
    // A 60 Hz screen is never quite on time. One step a frame looks calmer.
    if (Math.abs(passed - STEP) < 2) passed = STEP
    owed += passed
    while (owed >= STEP - .01) {
      owed -= STEP
      if (me) input.read(me.in, view.where(me.x, me.y))
      game.step()
      view.follow(me ?? game.worms[0], me ? .14 : .03)
      if (game.over && ++ended === 110) show('over')
    }
    react()
  }
  if (me) hud()
  view.draw(me)
}

// ---- menu

for (const set of document.querySelectorAll('fieldset[data-setting]')) {
  const key = set.dataset.setting
  for (const el of set.querySelectorAll('input')) {
    el.checked = +el.value === settings[key]
    el.addEventListener('change', () => { settings[key] = +el.value; save() })
  }
}
for (const [key, w] of Object.entries(WEAPONS)) {
  const b = document.createElement('button')
  b.dataset.weapon = key
  b.append(w.name, Object.assign(document.createElement('small'), { textContent: w.about }))
  b.addEventListener('click', () => {
    const list = settings.weapons, at = list.indexOf(key)
    if (at < 0) { list.push(key); if (list.length > SLOTS) list.shift() }
    else if (list.length > 1) list.splice(at, 1)
    save()
    arsenal()
  })
  $('arsenal').append(b)
}
function arsenal() {
  for (const b of $('arsenal').children) b.setAttribute('aria-pressed', settings.weapons.includes(b.dataset.weapon))
  $('count').textContent = `${settings.weapons.length} of ${SLOTS}`
}
function hear() {
  sound.on = settings.sound
  $('sound').textContent = settings.sound ? 'Sound on' : 'Sound off'
  $('sound').setAttribute('aria-pressed', settings.sound)
}
$('sound').addEventListener('click', () => { settings.sound = !settings.sound; save(); hear() })
$('full').hidden = !document.documentElement.requestFullscreen
$('full').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen()
  else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => { })
})
document.addEventListener('fullscreenchange', () => { $('full').textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen' })
$('start').addEventListener('click', start)
$('again').addEventListener('click', start)
$('resume').addEventListener('click', pause)
$('pause').addEventListener('click', pause)
$('quit').addEventListener('click', () => { demo(); show('menu') })
// On the way down already, a thumb has no time to spare.
$('weapon').addEventListener('pointerdown', e => { e.preventDefault(); input.on.next(1) })
$('weapon').addEventListener('click', e => { if (!e.detail) input.on.next(1) })
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') show('pause') })

arsenal()
hear()
demo()
requestAnimationFrame(frame)
