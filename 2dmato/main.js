import { Game } from './sim.js'
import { WEAPONS, SLOTS, STARTERS } from './weapons.js'
import { View } from './view.js'
import { Input } from './input.js'
import { play, sound, unlock } from './sound.js'
import { icon } from './icons.js'

const $ = id => document.getElementById(id)
const make = (tag, more = {}, ...inside) => { const el = Object.assign(document.createElement(tag), more); el.append(...inside); return el }
const shuffle = a => a.map(v => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(v => v[1])
const KEY = 'mato2d_v2'
// ink is color again, in the order that the ground keeps its pixels.
const LOOKS = [['#63d68b', '#c2f5d3'], ['#5ea9ff', '#c7e1ff'], ['#ff7f6b', '#ffd2c9'], ['#f0c44c', '#fff0bf'], ['#c58bff', '#ecd9ff'], ['#ff9fcf', '#ffe1f0']].map(([color, light]) => {
  const n = parseInt(color.slice(1), 16)
  return { color, light, ink: (0xff000000 | (n & 255) << 16 | n & 0xff00 | n >> 16) >>> 0 }
})
const NAMES = ['Kasti', 'Onki', 'Multa', 'Kiemura', 'Liero', 'Luikero', 'Mutka', 'Tahma']

// Every setting with what it can be. goal is one of three, by mode.
const GOALS = { kills: [5, 10, 20], lives: [3, 5, 10], zone: [20, 40, 60] }
const CHOICES = {
  mode: ['Mode', [['kills', 'Kills'], ['lives', 'Lives'], ['zone', 'Zone']]],
  goal: ['Goal', [[0, ''], [1, ''], [2, '']]],
  bots: ['Bots', [1, 2, 3, 4, 5].map(n => [n, String(n)])],
  level: ['Skill', [[0, 'Easy'], [1, 'Normal'], [2, 'Hard']]],
  ground: ['Ground', [['caves', 'Caves'], ['open', 'Open'], ['solid', 'Solid']]],
  look: ['Worm', LOOKS.map((l, k) => [k, l])]
}
const settings = { mode: 'kills', goal: 1, bots: 2, level: 1, ground: 'caves', look: 0, sound: true, map: true, weapons: STARTERS.slice() }
try {
  const old = JSON.parse(localStorage.getItem(KEY)) ?? {}
  for (const [key, [, list]] of Object.entries(CHOICES)) if (list.some(([v]) => v === old[key])) settings[key] = old[key]
  for (const key of ['sound', 'map']) if (typeof old[key] === 'boolean') settings[key] = old[key]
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

let game, me = null, killer = null, state = 'menu', newsAt = 0, ended = 0

function bot(name, look) {
  // What only moves dirt or worms is no use to a bot.
  const weapons = shuffle(Object.keys(WEAPONS).filter(k => WEAPONS[k].reach !== 0)).slice(0, SLOTS)
  return { name, ...look, bot: true, level: settings.level, weapons }
}

function demo() {
  const names = shuffle(NAMES)
  game = new Game({ goal: 1e9, players: LOOKS.slice(0, 4).map((l, k) => bot(names[k], l)) })
  me = null
  view.load(game)
}

function start() {
  const names = shuffle(NAMES), { mode } = settings, goal = GOALS[mode][settings.goal], mine = LOOKS[settings.look]
  game = new Game({
    mode, goal, ground: settings.ground,
    players: [{ name: 'You', ...mine, weapons: settings.weapons }, ...LOOKS.filter(l => l !== mine).slice(0, settings.bots).map((l, k) => bot(names[k], l))]
  })
  me = game.worms[0]
  killer = null
  ended = 0
  input.release()
  input.both()
  input.aim = 0
  view.label = null
  view.load(game)
  view.follow(me, 1)
  $('scores').replaceChildren(...game.worms.map(w => row(w, make('b'))))
  $('slots').replaceChildren(...me.slots.map(s => make('div', { title: s.def.name }, make('i'), make('img', { src: icon(s.key), alt: s.def.name }))))
  show('play')
  news(mode === 'kills' ? `First to ${goal} kills` : mode === 'lives' ? `${goal} lives each` : `Hold the zone for ${goal} seconds`)
}

function row(w, ...cells) {
  const li = make('li', { className: w === me ? 'you' : '' }, make('span', { textContent: w.name }), ...cells)
  li.style.setProperty('--c', w.color)
  return li
}

function show(next) {
  state = next
  $('menu').hidden = next !== 'menu'
  $('paused').hidden = next !== 'pause' && next !== 'over'
  $('hud').hidden = next === 'menu'
  document.body.classList.toggle('playing', next === 'play')
  $('vignette').style.opacity = 0
  input.release()
  if (next !== 'pause' && next !== 'over') return
  const over = next === 'over'
  $('pausedTitle').textContent = !over ? 'Paused' : game.over === me ? 'You won' : me.out ? 'You are out' : `${game.over.name} won`
  $('resume').hidden = over
  $('again').classList.toggle('main', over)
  const cell = (tag, text) => make(tag, { textContent: text })
  $('table').replaceChildren(
    make('li', { className: 'head' }, cell('span', ''), cell('b', { kills: 'Kills', lives: 'Lives', zone: 'Zone' }[game.mode]), cell('small', 'Damage'), cell('small', 'Deaths')),
    ...game.ranking().map(w => row(w, cell('b', game.score(w)), cell('small', Math.round(w.dealt)), cell('small', w.deaths))))
  $(over ? 'again' : 'resume').focus({ preventScroll: true })
}

const pause = () => { if (state === 'play') show('pause'); else if (state === 'pause') show('play') }
function news(text) {
  $('news').textContent = text
  $('news').classList.add('on')
  newsAt = performance.now() + 2000
}

Object.assign(input.on, {
  active: () => state === 'play',
  pause,
  // Held for a moment, for a tap just before landing.
  jump() { if (state === 'play' && !me.dead) me.in.jump = 9 },
  rope() { if (state === 'play' && !me.dead) me.in.rope = 1 },
  next(step) { if (state === 'play') game.pick(me, step) },
  slot(k) { if (state === 'play' && me.slots[k]) game.pick(me, k - me.cur) }
})

// ---- what happened

const TOOK = { health: 'Health', ammo: 'All loaded', power: 'Double damage', shield: 'Shield' }
function react() {
  // Without a player there is nobody to hear it.
  const list = game.events.splice(0)
  if (!me) return
  for (const e of list) {
    const far = Math.hypot(e.x - me.x, e.y - me.y), mine = e.who === me, v = mine || e.type === 'zone' || e.type === 'over' ? 1 : Math.max(0, 1 - far / 300) * .7
    if (mine || !['loaded', 'pick', 'point'].includes(e.type)) play(e.type === 'fire' ? e.sound : e.type, e.type === 'boom' ? v * Math.min(1.6, .5 + e.r / 28) : v)
    if (e.type === 'boom') view.shake = Math.max(view.shake, e.r * .45 * Math.max(0, 1 - far / 180))
    if (e.type === 'zone' && game.tick > 5) news('The zone moved')
    if (e.type === 'pick' && mine) view.label = { text: me.slots[me.cur].def.name, until: game.tick + 55 }
    if (e.type === 'hurt' && e.by === me && !mine) play('hit')
    if (e.type === 'hurt' && mine && e.amount > 8) {
      view.shake = Math.max(view.shake, 4)
      navigator.vibrate?.(25)
      $('vignette').animate?.([{ opacity: Math.min(.8, e.amount / 45) }, { opacity: 0 }], 420)
    }
    if (e.type === 'take' && mine) view.label = { text: TOOK[e.kind], until: game.tick + 70 }
    if (e.type === 'die') {
      if (mine) { killer = e.by; news(e.by ? `${e.by.name} got you` : 'You blew yourself up'); navigator.vibrate?.(80) }
      else if (e.by === me) news(`You got ${e.who.name}`)
    }
  }
}

let shown = null
function hud() {
  const s = me.slots[me.cur], hp = Math.ceil(me.hp), low = hp < 35 && !me.dead
  const full = s => s.load ? 1 - s.load / s.def.load : s.ammo / s.def.clip
  $('health').firstChild.style.transform = `scaleX(${hp / 100})`
  $('health').setAttribute('aria-valuenow', hp)
  $('health').classList.toggle('low', low)
  if (state === 'play') $('vignette').style.opacity = low ? .28 : 0
  game.worms.forEach((w, k) => {
    const li = $('scores').children[k]
    li.lastChild.textContent = game.score(w)
    li.classList.toggle('out', w.out)
  })
  $('shoot').firstChild.style.transform = `scaleY(${full(s)})`
  $('shoot').classList.toggle('loading', !!s.load)
  if (shown !== s) { shown = s; $('weapon').firstChild.src = icon(s.key); $('weapon').setAttribute('aria-label', `${s.def.name}. Next weapon`) }
  $('rope').classList.toggle('roped', !!me.rope)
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
      if (state === 'pause') break
      game.step()
      // While dead, one watches whoever did it.
      const dead = me?.dead && me.dead < 95 && killer && !killer.dead
      view.follow(!me ? game.worms[0] : dead ? killer : me, !me ? .03 : dead ? .06 : .14)
      if (game.over && ++ended === 100) show('over')
    }
    react()
  } else input.gamepad()
  if (me) hud()
  view.draw(me)
}

// ---- menu

const fields = {}
for (const [key, [title, list]] of Object.entries(CHOICES)) {
  const box = make('div', { className: 'choice' })
  for (const [value, text] of list) {
    const el = make('input', { type: 'radio', name: key, checked: settings[key] === value }), sign = make('span', { textContent: text.color ? '' : text })
    if (text.color) { const dot = make('i'); dot.style.setProperty('--c', text.color); sign.append(dot); el.setAttribute('aria-label', `Color ${value + 1}`) }
    el.addEventListener('change', () => { settings[key] = value; save(); goals() })
    box.append(make('label', {}, el, sign))
  }
  fields[key] = make('fieldset', {}, make('legend', { textContent: title }), box)
  fields[key].dataset.setting = key
  $('settings').append(fields[key])
}
function goals() {
  fields.goal.querySelectorAll('span').forEach((el, k) => { el.textContent = GOALS[settings.mode][k] + (settings.mode === 'zone' ? ' s' : '') })
}

for (const [key, w] of Object.entries(WEAPONS)) {
  const b = make('button', { title: w.name }, make('img', { src: icon(key), alt: '' }))
  b.dataset.weapon = key
  b.setAttribute('aria-label', w.name)
  b.addEventListener('click', () => {
    const list = settings.weapons, at = list.indexOf(key)
    if (at < 0) { list.push(key); if (list.length > SLOTS) list.shift() }
    else if (list.length > 1) list.splice(at, 1)
    save()
    arsenal(key)
  })
  $('arsenal').append(b)
}
function arsenal(key) {
  for (const b of $('arsenal').children) b.setAttribute('aria-pressed', settings.weapons.includes(b.dataset.weapon))
  const n = settings.weapons.length
  $('about').replaceChildren(...key ? [make('b', { textContent: WEAPONS[key].name }), ` ${WEAPONS[key].about}`] : [n < SLOTS ? `Pick ${SLOTS - n} more` : 'Tap to swap weapons'])
}
$('random').addEventListener('click', () => { settings.weapons = shuffle(Object.keys(WEAPONS)).slice(0, SLOTS); save(); arsenal() })

const tools = {
  help: b => { $('help').hidden = !$('help').hidden; b.setAttribute('aria-expanded', !$('help').hidden) },
  sound: () => { settings.sound = !settings.sound },
  map: () => { settings.map = !settings.map },
  full: () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => { }) }
}
function apply() {
  sound.on = settings.sound
  $('map').classList.toggle('off', !settings.map)
  for (const b of document.querySelectorAll('[data-tool=sound],[data-tool=map]')) b.setAttribute('aria-pressed', settings[b.dataset.tool])
}
for (const b of document.querySelectorAll('[data-tool]')) {
  if (b.dataset.tool === 'full') b.hidden = !document.documentElement.requestFullscreen
  b.addEventListener('click', () => { tools[b.dataset.tool](b); save(); apply() })
}
$('start').addEventListener('click', start)
$('again').addEventListener('click', start)
$('resume').addEventListener('click', pause)
$('pause').addEventListener('click', pause)
$('quit').addEventListener('click', () => { demo(); show('menu') })
document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play') show('pause') })

goals()
arsenal()
apply()
demo()
requestAnimationFrame(frame)
