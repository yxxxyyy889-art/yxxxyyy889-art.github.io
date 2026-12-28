// Sticks, keys and mouse. The sticks work like those in xrscanner: a finger
// that comes down on the middle, stays about there and goes up again soon was
// a tap, and until that is clear the stick does nothing.
const QUICK = 300
const FIRE = .78, CEASE = .64

export class Input {
  constructor(hud) {
    this.move = { x: 0, y: 0 }
    this.aim = null
    this.stickFire = this.mouseFire = false
    this.keys = new Set()
    this.mouse = null
    this.on = {}
    this.last = { x: 0, at: -1e9 }
    this.sticks = [
      this.stick(hud.querySelector('#move'), {
        moved: (x, y) => { this.move = { x, y }; if (Math.abs(x) > .3) this.last = { x: Math.sign(x), at: performance.now() } },
        up: () => { this.move = { x: 0, y: 0 } },
        tap: () => this.on.jump?.()
      }),
      this.aimStick = this.stick(hud.querySelector('#aim'), {
        moved: (x, y, m) => {
          if (m < .12) return
          this.aim = Math.atan2(y, x)
          this.firing(m > (this.stickFire ? CEASE : FIRE))
        },
        up: () => this.firing(false),
        tap: () => this.on.rope?.()
      })
    ]
    this.listen()
  }

  firing(yes) {
    this.stickFire = yes
    this.aimStick.el.classList.toggle('firing', yes)
  }

  stick(el, act) {
    const knob = el.querySelector('.knob')
    let id = null, tap = null
    const follow = e => {
      const box = el.getBoundingClientRect(), travel = (box.width - knob.offsetWidth) / 2 - 3
      const x = e.clientX - box.left - box.width / 2, y = e.clientY - box.top - box.height / 2, far = Math.hypot(x, y)
      if (tap) {
        if (Math.hypot(x - tap.x, y - tap.y) < .26 * travel) return
        tap = null
      }
      const m = Math.min(1, Math.max(0, (far / travel - .1) / .9)), ux = far ? x / far : 0, uy = far ? y / far : 0
      knob.style.transform = `translate(${ux * m * travel}px,${uy * m * travel}px)`
      act.moved(ux * m, uy * m, m)
    }
    const free = () => {
      id = tap = null
      el.classList.remove('held')
      knob.style.transform = ''
      act.up()
    }
    el.addEventListener('pointerdown', e => {
      e.preventDefault()
      if (id !== null) return
      id = e.pointerId
      try { el.setPointerCapture(id) } catch { }
      el.classList.add('held')
      const box = el.getBoundingClientRect(), travel = (box.width - knob.offsetWidth) / 2 - 3
      const x = e.clientX - box.left - box.width / 2, y = e.clientY - box.top - box.height / 2
      if (Math.hypot(x, y) < .45 * travel) tap = { x, y, at: performance.now() }
      follow(e)
    })
    el.addEventListener('pointermove', e => { if (e.pointerId === id) follow(e) })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, e => {
      if (e.pointerId !== id) return
      const tapped = tap && type === 'pointerup' && performance.now() - tap.at < QUICK
      free()
      if (!tapped) return
      knob.animate?.([{ scale: .8 }, { scale: 1.3 }, { scale: 1 }], { duration: 240, easing: 'ease-out' })
      act.tap()
    })
    el.addEventListener('contextmenu', e => e.preventDefault())
    return { el, free }
  }

  listen() {
    const screen = document.getElementById('screen')
    addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) this.on.pause?.(); return }
      if (!this.on.active?.()) return
      if (/^(Space|Arrow|Tab)/.test(e.code)) e.preventDefault()
      if (e.repeat) return
      this.keys.add(e.code)
      if (e.code === 'Space') this.on.jump?.()
      if (e.code.startsWith('Shift')) this.on.rope?.()
      if (e.code === 'KeyE') this.on.next?.(1)
      if (e.code === 'KeyQ') this.on.next?.(-1)
      if (/^Digit[1-9]$/.test(e.code)) this.on.slot?.(+e.code[5] - 1)
    })
    addEventListener('keyup', e => this.keys.delete(e.code))
    screen.addEventListener('contextmenu', e => e.preventDefault())
    screen.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') this.mouse = { x: e.clientX, y: e.clientY } })
    screen.addEventListener('mousedown', e => {
      if (!this.on.active?.()) return
      e.preventDefault()
      if (e.button === 0) this.mouseFire = true
      if (e.button === 2) this.on.rope?.()
    })
    addEventListener('mouseup', e => { if (e.button === 0) this.mouseFire = false })
    screen.addEventListener('wheel', e => { if (this.on.active?.()) { e.preventDefault(); this.on.next?.(Math.sign(e.deltaY)) } }, { passive: false })
    addEventListener('blur', () => this.release())
  }

  release() {
    this.keys.clear()
    this.mouseFire = false
    for (const s of this.sticks) s.free()
  }

  // What the player's worm is to do now.
  read(into, from) {
    const k = c => this.keys.has(c) ? 1 : 0
    const x = Math.min(1, k('KeyD') + k('ArrowRight')) - Math.min(1, k('KeyA') + k('ArrowLeft'))
    const y = Math.min(1, k('KeyS') + k('ArrowDown')) - Math.min(1, k('KeyW') + k('ArrowUp'))
    if (x) this.last = { x, at: performance.now() }
    into.x = x || this.move.x
    into.y = y || this.move.y
    into.fire = this.stickFire || this.mouseFire
    if (this.mouse && !document.body.classList.contains('touch')) this.aim = Math.atan2(this.mouse.y - from.y, this.mouse.x - from.x)
    into.aim = this.aim
  }

  // A tap takes the finger off the stick, so a jump goes on the way it went.
  get lean() { return performance.now() - this.last.at < 450 ? this.last.x : 0 }
}
