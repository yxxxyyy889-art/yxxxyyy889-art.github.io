// Draws the game in its own big pixels, then scales that up.
import { W, H } from './shared.js'

const SPRITE = {
  stand: ['..ooo..', '.oowko.', '.oooooo', '..ooo..', '.oolo..', '.oolo..', 'ooooo..'],
  walk: ['..ooo..', '.oowko.', '.oooooo', '..ooo..', '.oolo..', 'ooolo..', '.o.oo..']
}
const TAU = Math.PI * 2
const css = c => `rgb(${c & 255},${c >> 8 & 255},${c >> 16 & 255})`

export class View {
  constructor(canvas, map) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d', { alpha: false })
    this.small = document.createElement('canvas')
    this.low = this.small.getContext('2d', { alpha: false })
    this.map = map
    map.width = W / 4; map.height = H / 4
    this.mapCtx = map.getContext('2d', { alpha: false })
    this.cam = { x: W / 2, y: H / 2 }
    this.shake = 0
    this.sprites = new Map()
    this.resize()
  }

  load(game) {
    this.game = game
    this.image = new ImageData(new Uint8ClampedArray(game.px.buffer), W, H)
    this.ground ??= Object.assign(document.createElement('canvas'), { width: W, height: H })
    this.gctx ??= this.ground.getContext('2d')
    game.dirty = [0, 0, W, H]
  }

  resize() {
    const wide = innerWidth, high = innerHeight, dpr = Math.min(3, devicePixelRatio || 1), touch = document.body.classList.contains('touch')
    this.canvas.width = Math.round(wide * dpr)
    this.canvas.height = Math.round(high * dpr)
    // About the same area for every shape of screen.
    this.scale = Math.max(1, Math.round(Math.sqrt(wide * high) / (touch ? 215 : 270) * dpr))
    this.dpr = dpr
    this.vw = this.canvas.width / this.scale
    this.vh = this.canvas.height / this.scale
    this.small.width = Math.ceil(this.vw) + 2
    this.small.height = Math.ceil(this.vh) + 2
    // Room below the ground, so that thumbs never cover the worm.
    this.below = touch ? Math.min(this.vh * .3, 190 * dpr / this.scale) : 0
  }

  // From the game to CSS pixels.
  where(x, y) {
    const k = this.scale / this.dpr
    return { x: (x - this.cam.x + this.vw / 2) * k, y: (y - this.cam.y + this.vh / 2) * k }
  }

  follow(w, quick = .14) {
    const look = w.dead ? 0 : Math.min(this.vw, this.vh) * .12, high = this.below * .35
    const x = w.x + Math.cos(w.aim) * look, y = w.y + Math.sin(w.aim) * look + high
    const fit = (v, half, size, more) => half * 2 >= size + more ? (size + more) / 2 : Math.max(half, Math.min(size + more - half, v))
    this.cam.x += (fit(x, this.vw / 2, W, 0) - this.cam.x) * quick
    this.cam.y += (fit(y, this.vh / 2, H, this.below) - this.cam.y) * quick
  }

  sprite(w, frame) {
    const key = w.color + frame + w.face
    let c = this.sprites.get(key)
    if (c) return c
    c = document.createElement('canvas')
    c.width = 9; c.height = 9
    const g = c.getContext('2d'), rows = SPRITE[frame]
    const each = f => rows.forEach((row, y) => [...row].forEach((p, x) => { if (p !== '.') f(p, 1 + (w.face > 0 ? x : 6 - x), y + 1) }))
    g.fillStyle = '#120c09'
    each((p, x, y) => { g.fillRect(x - 1, y, 3, 1); g.fillRect(x, y - 1, 1, 3) })
    each((p, x, y) => { g.fillStyle = p === 'w' ? '#fff' : p === 'k' ? '#111' : p === 'l' ? w.light : w.color; g.fillRect(x, y, 1, 1) })
    this.sprites.set(key, c)
    return c
  }

  draw(me) {
    const g = this.game, c = this.low
    if (g.dirty) {
      const [a, b, d, e] = g.dirty
      this.gctx.putImageData(this.image, 0, 0, a, b, d - a, e - b)
      g.dirty = null
    }
    const kick = this.shake > .1 ? this.shake : 0
    this.shake *= .86
    const left = this.cam.x - this.vw / 2 + (Math.random() - .5) * kick, top = this.cam.y - this.vh / 2 + (Math.random() - .5) * kick
    const ox = Math.floor(left), oy = Math.floor(top)
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.fillStyle = '#1b1614'
    c.fillRect(0, 0, this.small.width, this.small.height)
    c.translate(-ox, -oy)
    c.drawImage(this.ground, 0, 0)
    const dot = (x, y, s, ink) => { c.fillStyle = ink; c.fillRect(Math.round(x - s / 2), Math.round(y - s / 2), s, s) }

    for (const k of g.crates) {
      const x = Math.round(k.x) - 4, y = Math.round(k.y) - 4
      c.fillStyle = '#120c09'; c.fillRect(x, y, 9, 9)
      c.fillStyle = k.kind === 'health' ? '#f4efe9' : '#e5b64a'; c.fillRect(x + 1, y + 1, 7, 7)
      c.fillStyle = k.kind === 'health' ? '#d8372c' : '#6b4710'
      if (k.kind === 'health') { c.fillRect(x + 4, y + 2, 1, 5); c.fillRect(x + 2, y + 4, 5, 1) }
      else for (const u of [2, 4, 6]) c.fillRect(x + u, y + 3, 1, 4)
    }

    for (const w of g.worms) if (w.rope) this.line(w.x, w.y, w.rope.x, w.rope.y, '#d9c08c', 1)
    for (const w of g.worms) if (w.rope) dot(w.rope.x, w.rope.y, 3, '#f3e3bd')

    for (const w of g.worms) {
      if (w.dead || w.safe && g.tick % 10 < 4) continue
      const x = Math.round(w.x), y = Math.round(w.y)
      c.drawImage(this.sprite(w, w.ground && w.step % 8 > 4 ? 'walk' : 'stand'), x - 4, y - 5)
      if (w.hurt > 4) { c.globalAlpha = .55; c.fillStyle = '#fff'; c.fillRect(x - 2, y - 3, 5, 7); c.globalAlpha = 1 }
      for (let k = 1; k < 7; k++) dot(w.x + Math.cos(w.aim) * k, w.y + .5 + Math.sin(w.aim) * k, k < 4 ? 2 : 1, k < 4 ? '#37322f' : '#a8a29c')
    }

    for (const s of g.shots) this.shot(s, dot)
    for (const b of g.beams) { this.line(b.x0, b.y0, b.x1, b.y1, '#ff3d5a', 1); dot(b.x1, b.y1, 3, '#ffd6dc') }
    for (const b of g.bits) {
      const k = b.life / b.full
      if (b.kind === 'smoke') dot(b.x, b.y, 2, k > .5 ? '#b9b2ab' : '#6b645e')
      else if (b.kind === 'fire') dot(b.x, b.y, k > .4 ? 3 : 2, k > .7 ? '#fff2b0' : k > .4 ? '#ffb13b' : '#c8441b')
      else dot(b.x, b.y, b.kind === 'gib' ? 2 : 1, css(b.ink))
    }
    for (const b of g.booms) {
      const r = b.r * Math.min(1, .5 + b.t / 9)
      c.beginPath(); c.arc(b.x, b.y, r, 0, TAU)
      if (b.t < 5) { c.fillStyle = b.t < 2 ? '#fffbe0' : '#ffb648'; c.fill() }
      else { c.strokeStyle = '#e8742a'; c.lineWidth = 1.5; c.stroke() }
    }
    if (me && !me.dead && !g.over) this.cross(me, dot)

    const big = this.ctx, s = this.scale
    big.imageSmoothingEnabled = false
    big.drawImage(this.small, Math.round((ox - left) * s), Math.round((oy - top) * s), this.small.width * s, this.small.height * s)
    this.names(me)
    if (g.tick % 6 === 0) this.chart(me)
  }

  line(x0, y0, x1, y1, ink, size) {
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))))
    this.low.fillStyle = ink
    for (let k = 0; k <= n; k++) this.low.fillRect(Math.round(x0 + (x1 - x0) * k / n), Math.round(y0 + (y1 - y0) * k / n), size, size)
  }

  cross(w, dot) {
    const s = w.slots[w.cur], ink = s.load ? '#ff8268' : '#fff'
    for (const d of [16, 23]) dot(w.x + Math.cos(w.aim) * d, w.y + Math.sin(w.aim) * d, 1, ink)
    const x = Math.round(w.x + Math.cos(w.aim) * 32), y = Math.round(w.y + Math.sin(w.aim) * 32), c = this.low
    c.fillStyle = ink
    for (const [u, v] of [[-3, 0], [-2, 0], [2, 0], [3, 0], [0, -3], [0, -2], [0, 2], [0, 3]]) c.fillRect(x + u, y + v, 1, 1)
  }

  shot(s, dot) {
    const { x, y } = s, look = s.def.look, v = Math.hypot(s.vx, s.vy) || 1, ux = s.vx / v, uy = s.vy / v, t = s.t
    if (look === 'shot') { dot(x - ux * 2, y - uy * 2, 1, '#b98f3b'); dot(x, y, 1, '#ffe89a') }
    else if (look === 'long') this.line(x - ux * 9, y - uy * 9, x, y, '#fff3c4', 1)
    else if (look === 'rocket') { for (let k = 0; k < 5; k++) dot(x - ux * k, y - uy * k, 2, k ? '#dcd6cf' : '#e0442f'); dot(x - ux * 6, y - uy * 6, 2, t % 4 < 2 ? '#ffd75e' : '#ff8a2b') }
    else if (look === 'flame') dot(x, y, t < 18 ? 2 : 3, t < 10 ? '#fff2b0' : t < 28 ? '#ffa32e' : '#d1481c')
    else if (look === 'mine') { dot(x, y - .5, 5, '#120c09'); dot(x, y - .5, 3, '#59636b'); if (t > s.def.arm && t % 40 < 20) dot(x, y - 1, 1, '#ff3b30') }
    else if (look === 'dirt') dot(x, y, 4, '#8d5d32')
    else if (look === 'spark') dot(x, y, t % 4 < 2 ? 2 : 1, '#ffc24a')
    else {
      const blink = s.def.fuse - t < 40 && t % 8 < 4
      dot(x, y, look === 'bomblet' ? 3 : 5, '#120c09')
      dot(x, y, look === 'bomblet' ? 1 : 3, blink ? '#fff' : look === 'grenade' ? '#6fb04a' : '#d9843b')
    }
  }

  // Letters stay sharp, on top of the big pixels.
  names(me) {
    const big = this.ctx, d = this.dpr
    big.font = `600 ${11 * d}px system-ui,sans-serif`
    big.textAlign = 'center'
    for (const w of this.game.worms) {
      if (w === me || w.dead) continue
      const p = this.where(w.x, w.y - 9), x = p.x * d, y = p.y * d, wide = 26 * d
      if (x < -50 || y < -20 || x > this.canvas.width + 50 || y > this.canvas.height + 20) continue
      big.fillStyle = '#000a'
      big.fillRect(x - wide / 2 - d, y - 4 * d, wide + 2 * d, 5 * d)
      big.fillStyle = w.color
      big.fillRect(x - wide / 2, y - 3 * d, wide * Math.max(0, w.hp) / 100, 3 * d)
      big.lineWidth = 3 * d
      big.lineJoin = 'round'
      big.strokeStyle = '#000b'
      big.strokeText(w.name, x, y - 8 * d)
      big.fillStyle = '#fff'
      big.fillText(w.name, x, y - 8 * d)
    }
  }

  chart(me) {
    const c = this.mapCtx
    c.imageSmoothingEnabled = true
    c.drawImage(this.ground, 0, 0, W / 4, H / 4)
    for (const k of this.game.crates) { c.fillStyle = k.kind === 'health' ? '#fff' : '#ffcf61'; c.fillRect(k.x / 4 - 1, k.y / 4 - 1, 3, 3) }
    for (const w of this.game.worms) {
      if (w.dead) continue
      const s = w === me ? 7 : 5
      c.fillStyle = w === me ? '#fff' : '#000'
      c.fillRect(w.x / 4 - s / 2, w.y / 4 - s / 2, s, s)
      c.fillStyle = w.color
      c.fillRect(w.x / 4 - s / 2 + 1, w.y / 4 - s / 2 + 1, s - 2, s - 2)
    }
  }
}
