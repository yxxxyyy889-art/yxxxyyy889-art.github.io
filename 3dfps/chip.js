// Which graphics chip the browser gives, asked in every way there is. Some
// browsers, Edge on an Xbox among them, can end up with one that is only made up
// by the processor, although there is a real one.
const FAKE = /swiftshader|basic render|llvmpipe|softpipe|software|warp/i
export const weak = name => FAKE.test(name)
export function nameOf(gl) {
  const x = gl.getExtension('WEBGL_debug_renderer_info')
  return String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
}

// { name, weak, wish } of the first real one, or of the first at all.
export function findChip(make = () => document.createElement('canvas')) {
  const seen = []
  for (const wish of ['high-performance', 'low-power', 'default']) {
    const c = make(), gl = c.getContext('webgl2', { powerPreference: wish })
    if (!gl) continue
    const name = nameOf(gl), one = { name, weak: weak(name), wish }
    c.width = c.height = 1
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    if (!one.weak) return one
    seen.push(one)
  }
  return seen[0] || { name: '', weak: false, wish: 'high-performance' }
}

// What the newer way to draw, which this game does not use, would get.
export async function newer() {
  try {
    const a = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
    if (!a) return navigator.gpu ? 'no WebGPU chip' : 'no WebGPU'
    const i = a.info || {}
    return `WebGPU ${[i.vendor, i.architecture, i.description].filter(Boolean).join(' ') || 'unnamed'}${i.isFallbackAdapter || a.isFallbackAdapter ? ' (made up)' : ''}`
  } catch { return 'no WebGPU' }
}
