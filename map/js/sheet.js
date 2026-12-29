// The panel on a phone: a sheet over the map with three heights, pulled by its grip or by the row of tabs.
export const LOW = 48; // px; the strip that stays when the map has the screen
const HALF = 0.55;
const FLICK = 0.25; // px a millisecond
const MOVED = 8; // px; less is a tap
const ORDER = ['map', 'half', 'full'];

/** Where a sheet that is let go comes to rest: the nearest height, or with a flick the next one that way. speed: px/ms, up is positive. */
export function restAt(height, speed, whole) {
  const rests = [LOW, whole * HALF, whole];
  if (Math.abs(speed) > FLICK) {
    const next = speed > 0 ? rests.findIndex((rest) => rest > height) : rests.findLastIndex((rest) => rest < height);
    return ORDER[next < 0 ? (speed > 0 ? 2 : 0) : next];
  }
  return ORDER[rests.reduce((best, rest, i) => (Math.abs(rest - height) < Math.abs(rests[best] - height) ? i : best), 0)];
}

/** hooks: state(), set(state, {still}): still when the map must not move, grow(): the map now reaches under the sheet. active: a media query. */
export function createSheet({ main, panel, grip, handles, active, state, set, back, grow }) {
  let pull = null; // {id, y, height, whole, moving, last: [[time, y]]}

  function down(event) {
    if (!active.matches || pull || event.button) return;
    pull = { id: event.pointerId, y: event.clientY, height: panel.getBoundingClientRect().height, whole: main.clientHeight, moving: false, last: [[event.timeStamp, event.clientY]] };
  }
  function move(event) {
    if (event.pointerId !== pull?.id) return;
    const up = pull.y - event.clientY;
    if (!pull.moving) {
      if (Math.abs(up) < MOVED) return;
      pull.moving = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      panel.style.height = `${pull.height}px`;
      document.body.classList.add('sheet-pulled');
      grow();
    }
    pull.last = [...pull.last.filter(([time]) => event.timeStamp - time < 100), [event.timeStamp, event.clientY]];
    panel.style.height = `${Math.max(LOW, Math.min(pull.whole, pull.height + up))}px`;
  }
  function end(event) {
    if (event.pointerId !== pull?.id) return;
    const { moving, height, whole, y, last } = pull;
    pull = null;
    if (!moving) return;
    const [[from, before]] = last;
    const speed = event.type === 'pointercancel' ? 0 : (before - event.clientY) / Math.max(1, event.timeStamp - from);
    const rest = restAt(Math.max(LOW, Math.min(whole, height + y - event.clientY)), speed, whole);
    document.body.classList.remove('sheet-pulled');
    panel.style.height = '';
    set(rest, { still: true });
    // The click that follows a pull is not a tap.
    const swallow = (click) => { click.stopPropagation(); click.preventDefault(); };
    main.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => main.removeEventListener('click', swallow, { capture: true }), 50);
  }
  for (const handle of handles) {
    handle.addEventListener('pointerdown', down);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    // Without this the browser takes a flick for a scroll that glides on, and swallows the taps of the next half second.
    handle.addEventListener('touchmove', (event) => { if (pull) event.preventDefault(); }, { passive: false });
  }
  grip.addEventListener('click', () => (state() === 'map' ? back() : set(state() === 'half' ? 'full' : 'half')));
  grip.addEventListener('keydown', (event) => {
    const step = { ArrowUp: 1, ArrowDown: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    set(ORDER[Math.max(0, Math.min(2, ORDER.indexOf(state()) + step))]);
  });
}
