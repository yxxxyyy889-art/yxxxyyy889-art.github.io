// Fewer pixels when a device cannot keep up, more again when it can. Every change
// can be seen, so there are few of them, and what was too much is not tried again.
export class Pace {
  constructor() { this.reset() }
  reset() { this.list = []; this.wait = 0; this.good = 0; this.top = 1; this.from = 0; this.quick = 1000 / 60 }
  // ms: how long the last picture took, scale: what is drawn now, best: what is
  // wanted. Gives another scale, or nothing.
  add(ms, scale, best) {
    if (ms > 250) { this.list.length = 0; return }
    this.list.push(ms)
    if (this.list.length < 80) return
    const l = this.list.sort((a, b) => a - b), mid = l[40]
    this.list = []
    // Screens with more pictures per second do not have to be filled.
    const goal = Math.max(1000 / 62, Math.min(this.quick, mid))
    this.quick = goal
    // The first ones after a change are not counted.
    if (this.wait > 0) { this.wait--; return }
    if (mid > goal * 1.22 || mid > 20.5) {
      this.good = 0
      if (scale <= .5) return
      this.wait = 1
      // More was tried and was too much: back, and that is it.
      if (this.from) { const s = this.top = this.from; this.from = 0; return s }
      this.top = Math.min(this.top, scale - .01)
      return Math.max(.5, scale * (mid > 30 ? .72 : .85))
    }
    if (++this.good < 10) return
    this.good = 0
    const next = Math.min(best, scale * 1.12)
    if (scale < best && next <= this.top) { this.wait = 1; this.from = scale; return next }
  }
}
