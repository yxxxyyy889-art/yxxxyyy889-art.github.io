// Every surface is painted here when the game loads, there are no image files.
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from './lib/three.js'
import { dice } from './shared.js'

const draw = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); f(g, w, h, dice(w * 7 + h + f.toString().length)); return c }

function texture(c, sx, sy = sx, wrap = true) {
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  if (wrap) t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(1 / sx, 1 / sy)
  t.anisotropy = 4
  return t
}

// Dirt in soft spots that goes on over the edges.
function spots(g, w, h, r, n, color, big, alpha) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, s = big * (.3 + r() * .7)
    for (const ox of [0, w, -w]) for (const oy of [0, h, -h]) {
      if (x + ox < -s || x + ox > w + s || y + oy < -s || y + oy > h + s) continue
      const f = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, s)
      f.addColorStop(0, `rgba(${color},${alpha * (.4 + r() * .6)})`); f.addColorStop(1, `rgba(${color},0)`)
      g.fillStyle = f
      g.fillRect(x + ox - s, y + oy - s, s * 2, s * 2)
    }
  }
}
function grain(g, w, h, r, much) {
  const d = g.getImageData(0, 0, w, h)
  for (let i = 0; i < d.data.length; i += 4) { const v = (r() - .5) * much; d.data[i] += v; d.data[i + 1] += v; d.data[i + 2] += v }
  g.putImageData(d, 0, 0)
}
const fill = (g, w, h, c) => { g.fillStyle = c; g.fillRect(0, 0, w, h) }
// A groove: dark, with light on the side of the sun.
function groove(g, x1, y1, x2, y2, w = 2, a = .4) {
  g.lineWidth = w; g.strokeStyle = `rgba(0,0,0,${a})`; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke()
  const o = w * .8; g.lineWidth = w * .6; g.strokeStyle = `rgba(255,255,255,${a * .45})`; g.beginPath(); g.moveTo(x1 + o, y1 + o); g.lineTo(x2 + o, y2 + o); g.stroke()
}

export function materials() {
  const m = {}
  m.deck = [texture(draw(512, 512, (g, w, h, r) => {
    fill(g, w, h, '#5d6f6a')
    spots(g, w, h, r, 40, '40,52,50', 90, .28); spots(g, w, h, r, 26, '136,150,140', 60, .2); spots(g, w, h, r, 16, '122,74,46', 34, .4); spots(g, w, h, r, 9, '20,22,22', 46, .4)
    for (const v of [0, 256]) { groove(g, v + 1, 0, v + 1, h, 3); groove(g, 0, v + 1, w, v + 1, 3) }
    g.fillStyle = 'rgba(20,26,26,.5)'
    for (let y = 16; y < h; y += 32) for (const x of [10, 246, 266, 502]) { g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill() }
    for (let i = 0; i < 34; i++) { g.strokeStyle = `rgba(200,210,200,${.05 + r() * .13})`; g.lineWidth = 1; const x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - .5) * 90, y + (r() - .5) * 90); g.stroke() }
    grain(g, w, h, r, 30)
  }), 6)]
  m.plate = [texture(draw(256, 256, (g, w, h, r) => {
    fill(g, w, h, '#b4b9b6')
    spots(g, w, h, r, 20, '70,74,72', 60, .3); spots(g, w, h, r, 7, '132,84,52', 30, .35)
    g.lineCap = 'round'
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const a = (x + y) % 2 ? .6 : -.6, px = x * 16 + 8, py = y * 16 + 8, c = Math.cos(a) * 5, s = Math.sin(a) * 5; g.lineWidth = 3; g.strokeStyle = 'rgba(40,44,42,.42)'; g.beginPath(); g.moveTo(px - c + 1, py - s + 1); g.lineTo(px + c + 1, py + s + 1); g.stroke(); g.strokeStyle = 'rgba(245,250,246,.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(px - c, py - s); g.lineTo(px + c, py + s); g.stroke() }
    groove(g, 1, 0, 1, h, 3); groove(g, 0, 1, w, 1, 3)
    grain(g, w, h, r, 22)
  }), 2.4)]
  m.grate = [texture(draw(128, 128, (g, w, h, r) => {
    fill(g, w, h, '#262b2e')
    for (let i = 0; i < 16; i++) { g.fillStyle = '#8d979c'; g.fillRect(i * 8, 0, 3, h); g.fillStyle = '#c3ccd0'; g.fillRect(i * 8, 0, 1, h) }
    for (let i = 0; i < 4; i++) { g.fillStyle = '#7c868b'; g.fillRect(0, i * 32, w, 4); g.fillStyle = '#b8c1c5'; g.fillRect(0, i * 32, w, 1) }
    spots(g, w, h, r, 6, '130,80,45', 26, .35)
  }), .8)]
  m.panel = [texture(draw(512, 512, (g, w, h, r) => {
    fill(g, w, h, '#e4e6e4')
    spots(g, w, h, r, 26, '110,116,116', 90, .16)
    // Rain takes dirt and rust down with it.
    for (let i = 0; i < 46; i++) { const x = r() * w, y = r() * h, l = 40 + r() * 170, f = g.createLinearGradient(0, y, 0, y + l), c = r() < .4 ? '134,82,48' : '70,78,78'; f.addColorStop(0, `rgba(${c},${.12 + r() * .24})`); f.addColorStop(1, `rgba(${c},0)`); g.fillStyle = f; for (const o of [0, -h]) g.fillRect(x, y + o, 2 + r() * 7, l) }
    for (let x = 0; x < w; x += 128) groove(g, x + 1, 0, x + 1, h, 3, .42)
    groove(g, 0, 1, w, 1, 3, .42)
    g.fillStyle = 'rgba(30,36,36,.4)'
    for (let y = 14; y < h; y += 42) for (let x = 0; x < w; x += 128) for (const o of [9, 121]) { g.beginPath(); g.arc(x + o, y, 2, 0, 7); g.fill() }
    grain(g, w, h, r, 16)
  }), 4.8, 3.6)]
  m.corr = [texture(draw(256, 256, (g, w, h, r) => {
    for (let x = 0; x < w; x++) { const t = x % 32 / 32, v = t < .34 ? 226 : t < .5 ? 226 - (t - .34) * 700 : t < .84 ? 114 : 114 + (t - .84) * 900; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, 0, 1, h) }
    spots(g, w, h, r, 16, '112,66,38', 40, .4); spots(g, w, h, r, 12, '30,34,36', 60, .24)
    grain(g, w, h, r, 20)
  }), 1.9)]
  m.paint = [texture(draw(256, 256, (g, w, h, r) => {
    fill(g, w, h, '#eceeec')
    spots(g, w, h, r, 16, '110,112,110', 80, .16); spots(g, w, h, r, 6, '128,84,52', 12, .28); spots(g, w, h, r, 10, '255,255,255', 60, .25)
    grain(g, w, h, r, 18)
  }), 2.4)]
  m.steel = [texture(draw(128, 128, (g, w, h, r) => { fill(g, w, h, '#d6d9da'); spots(g, w, h, r, 12, '60,64,66', 50, .2); spots(g, w, h, r, 4, '140,84,50', 14, .35); grain(g, w, h, r, 26) }), 1.5)]
  m.rust = [texture(draw(128, 128, (g, w, h, r) => { fill(g, w, h, '#dfd4cc'); spots(g, w, h, r, 26, '90,40,18', 30, .5); spots(g, w, h, r, 12, '240,190,140', 14, .4); grain(g, w, h, r, 50) }), 2)]
  m.crate = [texture(draw(256, 256, (g, w, h, r) => {
    fill(g, w, h, '#d8c8a8')
    for (let y = 0; y < 6; y++) { const s = r() * 30; g.fillStyle = `rgba(90,64,34,${s / 100})`; g.fillRect(0, y * 43, w, 43); groove(g, 0, y * 43, w, y * 43, 3, .5) }
    for (let i = 0; i < 80; i++) { g.strokeStyle = `rgba(80,54,26,${r() * .22})`; const y = r() * h, x = r() * w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 40 + r() * 80, y + (r() - .5) * 4); g.stroke() }
    g.fillStyle = '#c4b08a'
    for (const [x, y, a, b] of [[0, 0, w, 30], [0, h - 30, w, 30], [0, 0, 30, h], [w - 30, 0, 30, h]]) { g.fillStyle = '#c9b690'; g.fillRect(x, y, a, b); g.strokeStyle = 'rgba(40,26,10,.55)'; g.lineWidth = 3; g.strokeRect(x, y, a, b) }
    g.fillStyle = 'rgba(40,40,40,.7)'
    for (const x of [15, w - 15]) for (const y of [15, 60, h - 60, h - 15]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill() }
    g.fillStyle = 'rgba(40,30,20,.5)'; g.font = '700 34px sans-serif'; g.textAlign = 'center'; g.fillText('RIG 7', w / 2, h / 2 + 12)
    grain(g, w, h, r, 24)
  }), 1, 1, false)]
  m.vent = [texture(draw(64, 64, (g, w, h) => { fill(g, w, h, '#a9b0b3'); for (let y = 6; y < h - 6; y += 8) { g.fillStyle = '#23292c'; g.fillRect(5, y, w - 10, 5); g.fillStyle = '#d9dfe1'; g.fillRect(5, y + 5, w - 10, 1.5) } }), 1, 1, false)]
  m.hazard = [texture(draw(128, 128, (g, w, h, r) => { fill(g, w, h, '#e0b02e'); g.fillStyle = '#23252a'; for (let i = -2; i < 5; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64 + 32, 0); g.lineTo(i * 64 + 32 - 128, h); g.lineTo(i * 64 - 128, h); g.fill() } spots(g, w, h, r, 14, '80,70,60', 30, .45); grain(g, w, h, r, 26) }), 1.1)]
  m.pad = [texture(draw(256, 256, (g, w, h, r) => { fill(g, w, h, '#4c6158'); spots(g, w, h, r, 24, '30,40,38', 60, .35); spots(g, w, h, r, 10, '120,130,120', 40, .22); grain(g, w, h, r, 34) }), 4)]
  return m
}

export const helipad = () => texture(draw(512, 512, (g, w, h) => {
  g.strokeStyle = '#e9e3c8'; g.lineWidth = 20
  g.beginPath(); g.arc(w / 2, h / 2, 226, 0, 7); g.stroke()
  g.strokeStyle = '#e3b43a'; g.lineWidth = 14; g.beginPath(); g.arc(w / 2, h / 2, 186, 0, 7); g.stroke()
  g.fillStyle = '#e9e3c8'; for (const x of [168, 304]) g.fillRect(x, 150, 40, 212); g.fillRect(190, 236, 130, 40)
}), 1, 1, false)

export const sign = s => texture(draw(512, Math.round(512 * s.h / s.w), (g, w, h) => {
  fill(g, w, h, s.bg); g.strokeStyle = '#e8e4d6'; g.lineWidth = 6; g.strokeRect(9, 9, w - 18, h - 18)
  g.fillStyle = '#f1ede0'; g.textAlign = 'center'; g.textBaseline = 'middle'
  let size = h * .56; g.font = `800 ${size}px system-ui, sans-serif`
  const wide = g.measureText(s.text).width; if (wide > w * .88) { size *= w * .88 / wide; g.font = `800 ${size}px system-ui, sans-serif` }
  g.fillText(s.text, w / 2, h / 2 + size * .05)
}), 1, 1, false)

export const label = (text, color) => texture(draw(256, 64, (g, w, h) => {
  g.font = '700 30px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(text, w / 2, 24); g.fillStyle = color; g.fillText(text, w / 2, 24)
  g.beginPath(); g.moveTo(w / 2 - 8, 46); g.lineTo(w / 2 + 8, 46); g.lineTo(w / 2, 56); g.fill()
}), 1, 1, false)

export const hole = () => texture(draw(64, 64, (g, w) => {
  const f = g.createRadialGradient(w / 2, w / 2, 2, w / 2, w / 2, 30)
  f.addColorStop(0, 'rgba(8,8,8,.95)'); f.addColorStop(.28, 'rgba(14,14,14,.9)'); f.addColorStop(.4, 'rgba(70,70,68,.35)'); f.addColorStop(1, 'rgba(60,60,60,0)')
  g.fillStyle = f; g.fillRect(0, 0, w, w)
}), 1, 1, false)
export const blob = () => texture(draw(64, 64, (g, w) => {
  const f = g.createRadialGradient(w / 2, w / 2, 4, w / 2, w / 2, 32)
  f.addColorStop(0, 'rgba(0,0,0,.6)'); f.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = f; g.fillRect(0, 0, w, w)
}), 1, 1, false)
