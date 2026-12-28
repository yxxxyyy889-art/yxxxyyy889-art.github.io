// Ground as text: for links, for keeping levels, and for the others in a room.
import { W, H, AIR, ROCK } from './shared.js'

const LIMIT = 700000
const toText = bytes => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const toBytes = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))

// Runs of the same kind, each as its length and kind in as few bytes as it takes.
function runs(cells) {
  const out = []
  for (let i = 0; i < cells.length;) {
    let n = i
    while (n < cells.length && cells[n] === cells[i]) n++
    let v = (n - i) * 4 + cells[i]
    while (v > 127) { out.push(v & 127 | 128); v = Math.floor(v / 128) }
    out.push(v)
    i = n
  }
  return out
}
function unroll(bytes, at) {
  const cells = new Uint8Array(W * H)
  let i = 0
  while (at < bytes.length && i < cells.length) {
    let v = 0, k = 1
    do { v += (bytes[at] & 127) * k; k *= 128 } while (bytes[at++] > 127 && k < 1e9)
    const n = Math.floor(v / 4), c = v % 4
    cells.fill(c > ROCK ? AIR : c, i, i + n)
    i += n
  }
  if (i !== cells.length) throw Error('Broken level')
  return cells
}
export const packCells = cells => toText(Uint8Array.from(runs(cells)))
export const unpackCells = text => unroll(toBytes(text), 0)

async function through(stream, bytes) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader(), parts = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > LIMIT) throw Error('Too large')
    parts.push(value)
  }
  const all = new Uint8Array(size)
  let at = 0
  for (const p of parts) { all.set(p, at); at += p.length }
  return all
}

// A level: {name, theme, starts: [[x, y]], spots: [[x, y]], cells}.
export async function encode(l) {
  const spots = list => [list.length, ...list.flatMap(([x, y]) => [x >> 2, y >> 2])], name = new TextEncoder().encode(l.name.slice(0, 24))
  const bytes = Uint8Array.from([1, l.theme, ...spots(l.starts), ...spots(l.spots), name.length, ...name, ...runs(l.cells)])
  try { return '1' + toText(await through(new CompressionStream('deflate-raw'), bytes)) } catch { return '0' + toText(bytes) }
}
export async function decode(text) {
  if (text.length > LIMIT) throw Error('Too large')
  let b = toBytes(text.slice(1)), at = 2
  if (text[0] === '1') b = await through(new DecompressionStream('deflate-raw'), b)
  if (b[0] !== 1) throw Error('Unknown level')
  const spots = max => {
    const n = b[at++], list = []
    for (let k = 0; k < n; k++) { const x = b[at++] * 4 + 2, y = b[at++] * 4 + 2; if (k < max && x < W && y < H) list.push([x, y]) }
    return list
  }
  const starts = spots(8), crates = spots(12), n = b[at++], name = new TextDecoder().decode(b.subarray(at, at += n)).slice(0, 24)
  return { name: name || 'Level', theme: b[1] % 5, starts, spots: crates, cells: unroll(b, at) }
}

// ---- what is kept in this browser

const KEY = 'mato2d_levels', MOST = 12
export function kept() {
  try { return JSON.parse(localStorage.getItem(KEY)).filter(l => typeof l?.id === 'string' && typeof l.data === 'string').slice(0, MOST) } catch { return [] }
}
// Tells whether there was room for it.
export function keep(list) {
  if (list.length > MOST) return false
  try { localStorage.setItem(KEY, JSON.stringify(list)); return true } catch { return false }
}
