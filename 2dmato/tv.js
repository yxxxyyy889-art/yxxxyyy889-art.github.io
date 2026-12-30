// Edge on an Xbox. A controller begins as a mouse there: the right stick zooms,
// B goes back, and a game hears little or nothing of it. Only whoever holds it
// can change that, so this asks for it, notices when it is a mouse again, and
// keeps B and the zoom from ending a round.
import { tv, mouse, A } from './pads.js'

const WINDOW = 1200, ENOUGH = 4, LEAVE = 3000
// What a browser may send for the buttons of a controller.
const button = e => /^(Gamepad|BrowserBack|GoBack|Navigation)/.test(e.key) || e.keyCode >= 195 && e.keyCode <= 218

export class Tv {
  // on: round(), whether one goes on or gets set up. playing(). lost(), the
  // controller is a mouse again. done(), it can go on. leaving(), B was pressed
  // where it would leave the page.
  constructor(root, on) {
    this.root = root
    this.on = on
    this.signs = []
    this.wanted = this.skipped = false
    this.asked = this.tried = -1e9
    this.heard = []
    if (!tv) return
    const $ = s => root.querySelector(s)
    this.steps = [$('#setupFull'), $('#setupMode')]
    this.seen = $('#setupPads')
    this.about = $('#setupAbout')
    $('#setupFullButton').addEventListener('click', () => this.full(true))
    $('#setupSkip').addEventListener('click', () => { this.skipped = true; this.close() })
    this.watch()
  }

  get open() { return !this.root.hidden }

  show(again = false) {
    if (!tv || this.open) return
    this.again = again
    this.sure = false
    this.root.hidden = false
    this.root.querySelector('h2').textContent = again ? 'The controller is a mouse again' : 'Set up the controller'
    this.root.querySelector('#setupFullButton').focus({ preventScroll: true })
    this.tick()
  }
  close() {
    this.root.hidden = true
    this.signs = []
    this.on.done()
  }

  // ---- what kind of controller it is now

  // Signs of a mouse. A few of them at once are no accident.
  sign(weight) {
    const now = performance.now()
    this.pointed = now
    this.signs = this.signs.filter(s => now - s.at < WINDOW)
    this.signs.push({ at: now, weight })
    if (this.skipped || this.open || this.signs.reduce((n, s) => n + s.weight, 0) < ENOUGH || !this.on.round()) return
    this.on.lost()
    this.show(true)
  }

  // A button went down. That it did not click as well proves the mode.
  press(b) {
    const at = performance.now()
    this.full()
    if (b !== A) return
    setTimeout(() => { if (this.open && !(this.pointed > at - 250)) this.close() }, 220)
  }

  watch() {
    const passive = { capture: true, passive: false }
    addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) this.sign(.5) }, true)
    addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { this.sign(1); this.hold() } }, true)
    // The right stick: zooming stays off everywhere, scrolling while playing.
    addEventListener('wheel', e => {
      this.note(e.ctrlKey ? 'zoom' : 'wheel')
      if (e.ctrlKey || this.on.playing()) e.preventDefault()
      this.sign(e.ctrlKey ? 2 : 1)
    }, passive)
    for (const type of ['gesturestart', 'gesturechange']) addEventListener(type, e => e.preventDefault(), passive)
    visualViewport?.addEventListener('resize', () => { if (visualViewport.scale > 1.02) { this.note('zoomed'); this.sign(2) } })
    addEventListener('keydown', e => {
      // Never what somebody types.
      if (e.key.length > 1) this.note(`key ${e.key} ${e.keyCode}`)
      if (button(e) || e.key === 'Backspace' && !e.target.matches?.('input.text')) { e.preventDefault(); if (button(e)) e.stopImmediatePropagation() }
    }, true)
    // Whatever takes the page away, the controller should be one on return.
    for (const type of ['focus', 'pageshow']) addEventListener(type, () => mouse())
    addEventListener('blur', () => setTimeout(() => { if (!document.hasFocus() && this.on.playing()) { this.note('blur'); this.on.lost() } }, 400))
    addEventListener('beforeunload', e => { if (this.on.round()) e.preventDefault() })
    addEventListener('popstate', e => this.back(e))
  }

  // ---- B

  // One step more to go back. Going back to where nobody pressed anything
  // skips it, so it is made right after a press.
  hold() { if (tv && !history.state?.hold) history.pushState({ hold: true }, '') }
  back(e) {
    if (e.state?.hold) return
    this.note('back')
    const now = performance.now()
    if (!this.on.round() && !this.open) {
      if (now - this.asked < LEAVE) return history.back()
      this.asked = now
      this.on.leaving()
    }
    history.forward()
  }

  // ---- full screen

  // Without the bars of the browser there is less to end up in. Edge may want
  // a click for it, so it is tried again at later presses.
  full(asked = false) {
    if (!tv) return
    this.wanted ||= asked
    if (!this.wanted || document.fullscreenElement || !asked && performance.now() - this.tried < LEAVE) return
    this.tried = performance.now()
    document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.then(() => navigator.keyboard?.lock?.(['Escape', 'BrowserBack'])).catch(() => { })
  }

  // ---- on screen

  note(what) { if (this.heard.at(-1) !== what) this.heard = [...this.heard, what].slice(-4) }

  // Once a frame, while it is open.
  tick(list = []) {
    if (!this.open) return
    this.steps[0].classList.toggle('did', !!document.fullscreenElement)
    // Each controller that is heard, with its sticks and whether it is pressed.
    while (this.seen.children.length > list.length) this.seen.lastChild.remove()
    list.forEach((p, k) => {
      let el = this.seen.children[k]
      if (!el) {
        this.seen.append(el = document.createElement('li'))
        el.append(document.createElement('i'), document.createElement('i'), document.createElement('span'))
      }
      el.classList.toggle('on', p.down)
      el.lastChild.textContent = `Controller ${p.index + 1}`
      for (const [n, x, y] of [[0, p.axes[0], p.axes[1]], [1, p.axes[2], p.axes[3]]]) el.children[n].style.setProperty('--at', `${(x || 0) * 8}px ${(y || 0) * 8}px`)
    })
    // For telling what an Xbox does, if this does not help.
    const text = [document.getElementById('version').textContent, `${innerWidth}×${innerHeight} ×${devicePixelRatio}`, list.map(p => `${p.mapping || 'other'} ${p.buttons}/${p.axes.length}`).join(', ') || 'no controller heard', 'gamepadInputEmulation' in navigator ? navigator.gamepadInputEmulation : '', ...this.heard].filter(Boolean).join(' · ')
    if (this.about.textContent !== text) this.about.textContent = text
  }
}
