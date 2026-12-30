// How people move, look and shoot. For phones: a stick that comes to the left
// thumb, the whole right side to look around, and buttons that also turn the
// view when the thumb moves on them, so that one can shoot and aim with the same
// thumb. Then keys and mouse, a gamepad, and turning the phone itself.
import { clamp, turn, yawTo } from './shared.js'
import { eye, tall } from './physics.js'
import { Tilt } from './tilt.js'

// Where the buttons are at first: from the right (or left) edge and from the
// bottom to the middle, and how wide. In units of a phone that is 390 high.
export const LAYOUT = {
  fire: { x: 100, y: 122, s: 88 }, aim: { x: 44, y: 200, s: 62 }, jump: { x: 42, y: 64, s: 60 }, low: { x: 112, y: 42, s: 54 }, load: { x: 180, y: 50, s: 50 },
  swap: { x: 184, y: 116, s: 50 }, nade: { x: 170, y: 184, s: 50 }, stab: { x: 110, y: 216, s: 50 }, fire2: { x: 58, y: 236, s: 62, left: true }, stick: { x: 118, y: 112, s: 100, left: true }
}
// How far the thumb goes on the stick, in parts of its ring: where it begins to
// count, where one walks as fast as one can, runs, and where the run stays on.
export const STICK = { dead: .08, full: .6, run: .76, keep: .66, far: 1.3, lock: 1.75, drag: 1.05 }
export const unit = () => clamp(Math.min(innerWidth, innerHeight) / 390, .82, 1.45)
// How much an aid helps: slows the view on a target, follows it, pulls to it.
const HELP = [{ slow: 0, stay: 0, pull: 0 }, { slow: .25, stay: .25, pull: 1.6 }, { slow: .42, stay: .45, pull: 3 }, { slow: .55, stay: .7, pull: 5 }]

// The gamepads that are there. Browsers only tell of them once a button was pressed.
export const pads = () => { try { return [...navigator.getGamepads?.() || []].filter(g => g?.connected && g.mapping === 'standard') } catch { return [] } }

export class Input {
  // Without a layer for fingers only a gamepad counts: for all but the first of
  // those who share a screen. port: which gamepad, or nothing for any of them.
  constructor(layer, screen, set) {
    this.layer = layer
    this.screen = screen
    this.set = set
    this.yaw = 0; this.pitch = 0
    this.on = {}
    this.active = false
    this.fingers = new Map()
    this.keys = new Set()
    this.held = {}
    this.stick = { x: 0, y: 0, id: null }
    this.aims = this.lows = this.runs = false
    this.once = {}
    this.pad = { was: [], x: 0, y: 0 }
    this.zoom = 1
    this.slow = 1
    this.touch = !!layer && (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1 && !matchMedia('(pointer: fine)').matches)
    if (!layer) return
    this.base = layer.querySelector('#stick')
    this.knob = this.base.querySelector('b')
    this.lock = layer.querySelector('#lock')
    this.fingersOn()
    this.keysOn()
  }

  // After a new start or a pause nothing is pressed.
  rest() {
    this.keys.clear(); this.fingers.clear(); this.held = {}; this.once = {}
    this.aims = this.lows = this.runs = false
    this.mouseFire = this.mouseAim = false
    // What was pressed in the menu does not count in the match.
    this.pad = { ...this.pad, was: Array(17).fill(true), x: 0, y: 0, fire: false, aim: false }
    if (!this.layer) return
    this.letGo()
    for (const b of this.layer.querySelectorAll('.held')) b.classList.remove('held')
    this.show()
  }
  show() {
    if (!this.layer) return
    this.layer.querySelector('[data-b=aim]').classList.toggle('on', this.aims)
    this.layer.querySelector('[data-b=low]').classList.toggle('on', this.lows)
    this.lock.classList.toggle('on', this.runs)
  }

  // ---- fingers

  place() {
    if (!this.layer) return
    const u = unit(), own = this.set.layout || {}, flip = this.set.hand === 'left'
    for (const [k, d] of Object.entries(LAYOUT)) {
      const el = k === 'stick' ? this.base : this.layer.querySelector(`[data-b=${k}]`), o = { ...d, ...own[k] }, left = !!d.left !== flip, size = o.s * u * (k === 'stick' ? this.set.reach : 1)
      // Safe areas count, or a button would be under the notch.
      el.style.cssText = `width:${size}px;height:${size}px;bottom:calc(${o.y * u - size / 2}px + env(safe-area-inset-bottom));${left ? 'left' : 'right'}:calc(${o.x * u - size / 2}px + env(safe-area-inset-${left ? 'left' : 'right'}))`
    }
    this.layer.style.setProperty('--see', this.set.opacity)
    this.layer.querySelector('[data-b=fire2]').hidden = !this.set.fire2
    this.letGo()
  }

  fingersOn() {
    const l = this.layer
    // Without this Safari scrolls, zooms or selects.
    for (const t of ['touchstart', 'touchmove', 'touchend']) l.addEventListener(t, e => { if (this.active && e.cancelable) e.preventDefault() }, { passive: false })
    for (const t of ['gesturestart', 'contextmenu', 'dblclick']) document.addEventListener(t, e => { if (this.active || t === 'gesturestart') e.preventDefault() })
    l.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' || !this.active) return
      if (!this.touch) { this.touch = true; this.on.touch?.() }
      const el = e.target.closest('[data-b]'), b = el?.dataset.b, side = e.clientX < innerWidth * .44 !== (this.set.hand === 'left')
      const f = { b, el, x: e.clientX, y: e.clientY, t: e.timeStamp, stick: !b && side }
      if (f.stick && this.stick.id !== null) f.stick = false
      this.fingers.set(e.pointerId, f)
      // Fingers are followed also over other buttons and past the edge.
      try { l.setPointerCapture(e.pointerId) } catch { }
      if (b) { el.classList.add('held'); this.press(b, true) }
      if (f.stick) this.take(e)
    })
    l.addEventListener('pointermove', e => {
      const f = this.fingers.get(e.pointerId)
      if (!f) return
      if (f.stick) return this.push(e.clientX, e.clientY)
      const dx = e.clientX - f.x, dy = e.clientY - f.y, dt = Math.max(1, e.timeStamp - f.t)
      f.x = e.clientX; f.y = e.clientY; f.t = e.timeStamp
      this.swipe(dx, dy, dt)
    })
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) l.addEventListener(t, e => {
      const f = this.fingers.get(e.pointerId)
      if (!f) return
      this.fingers.delete(e.pointerId)
      if (f.stick) this.letGo()
      if (f.b && ![...this.fingers.values()].some(o => o.b === f.b)) { f.el.classList.remove('held'); this.press(f.b, false) }
    })
  }

  press(b, down) {
    if (b === 'fire' || b === 'fire2') { this.held[b] = down; if (down) { this.runs = false; this.show() } }
    else if (b === 'aim') {
      if (this.set.aim === 'hold') this.aims = down
      else if (down) this.aims = !this.aims
      if (down) { this.runs = false; this.pulls = .22 }
    } else if (b === 'low') { if (down) { this.lows = !this.lows; this.runs = false; this.lowAt = performance.now() } }
    else if (b === 'jump') { if (down) { const up = !this.lows || this.slides; this.lows = false; if (up) this.once.jump = true } this.held.jump = down }
    else if (down) this.once[b] = true
    this.show()
    if (down && this.set.buzz) navigator.vibrate?.(8)
  }

  // The stick is where the thumb comes down, or always in one place.
  take(e) {
    const s = this.stick, box = this.base.getBoundingClientRect()
    s.id = e.pointerId
    s.r = box.width / 2
    if (this.runs) { this.runs = false; this.show() }
    this.home ??= { x: box.left + s.r, y: box.top + s.r }
    s.cx = this.home.x; s.cy = this.home.y
    if (this.set.stick !== 'fixed') { s.cx = clamp(e.clientX, s.r * .8, innerWidth - s.r * .8); s.cy = clamp(e.clientY, s.r, innerHeight - s.r * .8) }
    this.base.classList.add('held')
    this.push(e.clientX, e.clientY)
  }
  push(x, y) {
    const s = this.stick, floats = this.set.stick !== 'fixed'
    let dx = x - s.cx, dy = y - s.cy
    // It comes along when the thumb goes too far, so that the way back is short,
    // but not ahead: there it runs.
    if (floats) {
      const far = s.r * STICK.drag
      if (Math.abs(dx) > far) s.cx += dx - Math.sign(dx) * far
      if (dy > far) s.cy += dy - far
      dx = x - s.cx; dy = y - s.cy
    }
    const len = Math.hypot(dx, dy), t = clamp((len / s.r - STICK.dead) / (STICK.full - STICK.dead), 0, 1)
    // It moves off at once, not at a crawl.
    const m = t && .25 + .75 * t
    s.x = len ? dx / len * m : 0; s.y = len ? -dy / len * m : 0
    // A little less is enough to go on running than to begin with it.
    s.runs = Math.abs(dx) < -dy && -dy > s.r * (this.set.sprint ? s.runs ? STICK.keep : STICK.run : STICK.far)
    s.locks = -dy > s.r * STICK.lock && Math.abs(dx) < -dy * .8
    const shown = Math.min(len, s.r) / (len || 1)
    this.base.style.transform = `translate(${s.cx - this.home.x}px,${s.cy - this.home.y}px)`
    this.knob.style.transform = `translate(${dx * shown}px,${dy * shown}px)`
    this.base.classList.toggle('runs', s.runs)
    this.lock.classList.toggle('near', s.locks)
    this.lock.style.transform = `translate(${s.cx}px,${s.cy - s.r * (STICK.lock + .25)}px) translate(-50%,-50%)`
  }
  letGo() {
    const s = this.stick
    if (s.id !== null && s.locks) { this.runs = true; this.show() }
    Object.assign(s, { id: null, x: 0, y: 0, runs: false, locks: false })
    this.base.classList.remove('held', 'runs')
    this.lock.classList.remove('near')
    this.base.style.transform = this.knob.style.transform = ''
    this.home = null
  }

  // Slow moves of the thumb are finer, quick ones turn farther.
  swipe(dx, dy, dt) {
    const v = Math.hypot(dx, dy) / dt / unit(), ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t) }
    const curve = this.set.curve ? .72 + .28 * ease(v / .4) + .85 * ease((v - .7) / 2.2) : 1
    const k = .006 * this.set.sens * curve * this.fine() * this.slow / unit()
    this.turn(-dx * k, -dy * k * .78)
    this.moved = performance.now()
  }
  fine() { return this.zoom > 1.02 ? this.set.adsSens / this.zoom ** .9 : 1 }
  turn(a, b) { this.yaw += a; this.pitch = clamp(this.pitch + (this.set.invert ? -b : b), -1.5, 1.5) }

  // ---- the phone itself

  // Has to be asked for again after each start of the page, and iPhones only let
  // one ask when something was tapped. False if it does not work.
  async tilt() {
    if (this.tilting || this.set.gyro === 'off') return true
    if (!window.DeviceMotionEvent) return false
    try { if (DeviceMotionEvent.requestPermission && await DeviceMotionEvent.requestPermission() !== 'granted') return false } catch { return false }
    if (this.tilting) return true
    this.tilting = true
    const tilt = new Tilt()
    let last = 0
    this.feels = false
    addEventListener('devicemotion', e => {
      const dt = last ? clamp((e.timeStamp - last) / 1000, 0, .05) : 0
      last = e.timeStamp
      const t = tilt.turn(e.rotationRate, e.accelerationIncludingGravity, window.orientation ?? screen.orientation?.angle ?? 0, dt)
      if (!t) return
      this.feels = true
      if (!this.active || this.set.gyro === 'off' || this.set.gyro === 'aim' && this.zoom < 1.05) return
      // A bit more than the phone was turned, or one would have to turn around.
      const k = 1.5 * this.set.gyroSens * this.slow / Math.max(1, this.zoom * .6)
      this.yaw += t.left * k; this.pitch = clamp(this.pitch + (this.set.tiltInvert ? -t.up : t.up) * k, -1.5, 1.5)
    })
    // Phones without the sensor say nothing, or nothing of use.
    setTimeout(() => { if (!this.feels) this.on.deaf?.() }, 2500)
    return true
  }

  // ---- keys, mouse, gamepad

  keysOn() {
    addEventListener('keydown', e => {
      if (e.code === 'Tab' && this.active) { e.preventDefault(); this.on.table?.(true) }
      if (!this.active || e.repeat || e.target.closest?.('input')) return
      this.typed = true
      this.keys.add(e.code)
      const once = { KeyR: 'load', KeyG: 'nade', KeyV: 'stab', KeyF: 'stab', KeyQ: 'swap', Space: 'jump' }[e.code]
      if (once) this.once[once] = true
      if (/^Digit[1-3]$/.test(e.code)) this.once.slot = +e.code[5] - 1
      if (e.code === 'Escape' || e.code === 'KeyP') this.on.pause?.()
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault()
    })
    addEventListener('keyup', e => { this.keys.delete(e.code); if (e.code === 'Tab') this.on.table?.(false) })
    addEventListener('blur', () => this.keys.clear())
    // The layer for fingers is above the picture, so both can be clicked.
    for (const el of [this.screen, this.layer]) el.addEventListener('mousedown', e => {
      if (!this.active || this.touch && !matchMedia('(pointer: fine)').matches) return
      if (this.touch) { this.touch = false; this.on.touch?.() }
      if (document.pointerLockElement !== this.screen) { this.capture(); return }
      this.typed = true
      if (e.button === 0) this.mouseFire = true
      if (e.button === 2) { if (this.set.aim === 'tap' && this.set.mouseTap) this.mouseAim = !this.mouseAim; else this.mouseAim = true }
    })
    addEventListener('mouseup', e => { if (e.button === 0) this.mouseFire = false; if (e.button === 2) this.mouseAim = false })
    addEventListener('mousemove', e => {
      if (!this.active || document.pointerLockElement !== this.screen || Math.abs(e.movementX) > 500) return
      const k = .0021 * this.set.mouse * (this.zoom > 1.02 ? this.set.adsSens / this.zoom : 1)
      this.turn(-e.movementX * k, -e.movementY * k)
    })
    addEventListener('wheel', e => { if (this.active && document.pointerLockElement) this.once.wheel = e.deltaY > 0 ? 'next' : 'prev' }, { passive: true })
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && this.active && this.locked) this.on.pause?.(); this.locked = !!document.pointerLockElement })
  }
  capture() { try { this.screen.requestPointerLock()?.catch?.(() => { }) } catch { } }

  gamepad(dt) {
    const all = pads(), p = this.port === undefined ? all.find(g => g.buttons.some(b => b.pressed)) || all.find(g => g.index === this.last) || all[0] : all.find(g => g.index === this.port)
    this.pad.x = this.pad.y = 0
    if (!p) { this.pad.fire = this.pad.aim = false; return }
    if (this.last !== p.index) { this.last = p.index; this.pad.was = p.buttons.map(o => o.value > .35) }
    const dead = v => Math.abs(v) < .16 ? 0 : (v - Math.sign(v) * .16) / .84, b = p.buttons.map(o => o.value > .35), was = this.pad.was, hit = i => b[i] && !was[i]
    this.pad.x = dead(p.axes[0]); this.pad.y = -dead(p.axes[1])
    const x = dead(p.axes[2]), y = dead(p.axes[3]), k = dt * 3.6 * this.set.sens * this.fine() * this.slow
    if (x || y) { this.turn(-x * Math.abs(x) * k, -y * Math.abs(y) * k * .7); this.moved = performance.now() }
    if (hit(0)) this.once.jump = true
    if (hit(1)) { this.lows = !this.lows; this.lowAt = performance.now() }
    if (hit(2)) this.once.load = true
    if (hit(3)) this.once.swap = true
    if (hit(4)) this.once.nade = true
    if (hit(5) || hit(11)) this.once.stab = true
    if (hit(10)) this.runs = !this.runs
    // The browser of an Xbox may keep the menu button, so both sticks pause too.
    if (hit(9) || b[10] && b[11] && !(was[10] && was[11])) { this.pad.was = b; this.runs = false; this.on.pause?.(); return }
    if (b[8] !== !!was[8]) this.on.table?.(b[8])
    for (const [i, n] of [[14, 0], [15, 1], [13, 2]]) if (hit(i)) this.once.slot = n
    if (hit(14) || hit(15)) this.on.pick?.(hit(14) ? -1 : 1)
    if (b[6] && !was[6]) this.pulls = .22
    this.pad.fire = b[7]; this.pad.aim = b[6]
    this.pad.used ||= b.some(v => v) || !!(x || y || this.pad.x || this.pad.y)
    this.pad.was = b
  }

  rumble(much, time) {
    if (!this.set.buzz || !this.pad.used || this.last === undefined) return
    try { pads().find(g => g.index === this.last)?.vibrationActuator?.playEffect('dual-rumble', { duration: time, strongMagnitude: much, weakMagnitude: Math.min(1, much * 1.5) })?.catch?.(() => { }) } catch { }
  }

  // ---- help with aiming, for thumbs only

  assist(f, p, dt) {
    const h = HELP[this.set.assist], thumbs = this.touch || this.pad.used
    this.slow = 1
    this.target = null
    if (!thumbs || !p.alive) return
    const y = p.y + eye(p), w = f.gun(p), pitch = this.pitch + p.ky, yaw = this.yaw + p.kx
    let best = null, top = Infinity
    for (const q of f.soldiers) {
      if (!q.alive || !f.foes(p, q)) continue
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz)
      if (d > 90 || d < .3) continue
      const a = turn(yaw, yawTo(dx, dz)), low = Math.atan2(q.y + tall(q) * .3 - y, d), high = Math.atan2(q.y + tall(q) - .15 - y, d), b = pitch < low ? low - pitch : pitch > high ? high - pitch : 0
      const size = Math.atan2(.42, d), off = Math.hypot(a * Math.cos(pitch), b)
      if (off < size * 2.2 + .045 && off < top) { top = off; best = { q, a, b, d, off, size } }
    }
    if (best) {
      const { q } = best, now = performance.now()
      if (this.seenId !== q.id || now - this.seenAt > 110) { this.seenId = q.id; this.seenAt = now; this.sees = f.world.sees(p.x, y, p.z, q.x, q.y + tall(q) * .7, q.z) || f.world.sees(p.x, y, p.z, q.x, q.y + tall(q) - .15, q.z) }
      if (!this.sees) best = null
    }
    if (!best) { this.follow = null; return }
    this.target = best.q
    const { q, a, b, d, off, size } = best, close = 1 - clamp((off - size) / (size * 1.2 + .045), 0, 1)
    this.slow = 1 - h.slow * close
    // Goes along with someone who moves, but only while the thumbs do something.
    const at = yawTo(q.x - p.x, q.z - p.z), busy = this.stick.id !== null || this.pad.x || this.pad.y || this.held.fire || this.held.fire2 || this.pad.fire || performance.now() - (this.moved || 0) < 160
    if (this.follow?.id === q.id && busy) { const m = turn(this.follow.at, at); if (Math.abs(m) < .12) this.yaw += m * h.stay * close }
    this.follow = { id: q.id, at }
    // The moment the sights come up, or a trigger is held: a gentle pull.
    this.pulls = Math.max(0, (this.pulls || 0) - dt)
    const pull = h.pull * (this.pulls > 0 && !w.melee ? 2.4 : this.held.fire || this.held.fire2 || this.pad.fire ? .8 : 0) * close
    if (pull) { const k = 1 - Math.exp(-pull * dt); this.yaw += Math.sign(a) * Math.max(0, Math.abs(a) - size * .35) * k; this.pitch = clamp(this.pitch + b * k, -1.5, 1.5) }
  }

  // ---- all of it together, for one step of the game

  want(f, p) {
    const k = this.keys, o = this.once, s = this.stick, w = f.gun(p)
    const down = (...l) => l.some(c => k.has(c)) ? 1 : 0
    let x = s.x + this.pad.x + down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft'), z = s.y + this.pad.y + down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown')
    if (this.runs) { if (z < -.2) { this.runs = false; this.show() } else z = 1 }
    let fire = !!(this.held.fire || this.held.fire2 || this.mouseFire || this.pad.fire), aim = this.aims || this.mouseAim || this.pad.aim
    const thumb = this.held.fire || this.held.fire2
    // With a scope: hold to look through it, let go to shoot.
    if (w.scope && this.touch && this.set.release && !aim) {
      if (thumb) { this.scoping = true; aim = true; fire = false }
      else if (this.scoping) {
        aim = true
        if (p.aim > .88 && p.wait <= 0) { fire = true; this.after = .12 }
        else if ((this.after ?? 0) <= 0 && p.aim < .5) this.scoping = false
        if (p.wait > 0) { this.after -= 1 / 60; if (this.after <= 0) this.scoping = false }
      }
    } else this.scoping = false
    if (this.set.sights && this.touch && thumb && !w.scope && !w.melee && w.pellets === 1) aim = true
    // Shoots by itself when someone is in the sights.
    if (this.set.shooting === 'auto' && this.touch && this.onTarget && (!w.scope || p.aim > .9) && (w.auto || Math.floor(performance.now() / 90) % 2)) fire = true
    this.slides = p.slide > 0
    const run = this.runs || s.runs || down('ShiftLeft', 'ShiftRight') || this.pad.y > .95 && this.set.sprint
    const want = {
      x, z, yaw: this.yaw, pitch: this.pitch, jump: !!o.jump || !!this.held.jump && p.climbs || down('Space') && p.climbs, low: this.lows || !!down('KeyC', 'ControlLeft'),
      sprint: !!run && !aim, fire, aim, load: !!o.load, throws: !!o.nade, stab: !!o.stab, swap: o.slot ?? (o.wheel || (o.swap ? 'swap' : undefined))
    }
    if (want.swap === 'swap') want.swap = p.held === 0 ? Math.min(1, p.guns.length - 1) : 0
    if (want.swap !== undefined || !p.alive) { this.aims = false; this.show() }
    if (this.lows && run && z > .9 && !(p.slide > 0) && performance.now() - (this.lowAt || 0) > 350) { this.lows = false; this.show() }
    this.once = {}
    return want
  }
}
