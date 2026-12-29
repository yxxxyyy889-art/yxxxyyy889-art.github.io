// The way back on a phone: from the map to the row of the list that was tapped, and what the phone's own back button closes.

/**
 * Remembers where somebody was in the panel when a tap there brings up the map.
 * hooks: state() -> how high the sheet is, sectionOf(element) -> {name, section}, map
 */
export function createWayBack(panel, hooks) {
  let tapped = null;
  let way = null;
  // Only for as long as the tap is being handled. Safari does not focus a button that is tapped, so that says nothing.
  panel.addEventListener('click', ({ target }) => { tapped = target; setTimeout(() => { tapped = null; }); }, { capture: true });
  const { map } = hooks;
  const container = map.getContainer();
  const moved = () => { if (way) way.view = null; };
  map.on('dragstart', moved);
  container.addEventListener('touchstart', ({ touches }) => { if (touches.length > 1) moved(); }, { passive: true });
  container.addEventListener('wheel', moved, { passive: true });

  return {
    get name() { return way?.name; },
    /** Before the map comes up. keepView: the map is about to go to one thing, and comes back to where it was. */
    leave(keepView) {
      const view = tapped?.closest('.view');
      if (!view) return;
      const button = tapped.closest('button, a');
      const { name, section } = hooks.sectionOf(tapped);
      way = {
        name, view: keepView ? [map.getCenter(), map.getZoom()] : null, state: hooks.state(), tab: view, section, button, text: button?.textContent,
        offset: (button || section || view).getBoundingClientRect().top - view.getBoundingClientRect().top,
      };
    },
    /** The area has changed, so the old view of the map says nothing now. */
    moved,
    /** The panel is up again, however that came: to the same row. Gives what is needed to go all the way back. */
    arrive() {
      const last = way;
      way = null;
      if (!last || last.tab.hidden) return last;
      // The list may have been drawn again in the meantime.
      const button = last.button?.isConnected ? last.button : [...(last.section || last.tab).querySelectorAll('button, a')].find((one) => one.textContent === last.text);
      const spot = button || last.section;
      if (spot) last.tab.scrollTop += spot.getBoundingClientRect().top - last.tab.getBoundingClientRect().top - last.offset;
      button?.focus({ preventScroll: true });
      const row = button?.closest('li, .brief-row, .near-place, .thumb');
      row?.classList.add('came-back');
      setTimeout(() => row?.classList.remove('came-back'), 1600);
      return last;
    },
    get state() { return way?.state; },
  };
}

/**
 * The back button or gesture of Android closes what is on top instead of leaving the page, where the browser has CloseWatcher.
 * next() gives what to close now, or null.
 */
export function createBackButton(next, Watcher = globalThis.CloseWatcher) {
  let watcher = null;
  let planned = false;
  function look() {
    planned = false;
    const wanted = Boolean(next());
    if (!wanted) { watcher?.destroy(); watcher = null; }
    if (!wanted || watcher) return;
    watcher = new Watcher();
    watcher.onclose = () => {
      watcher = null;
      next()?.();
      look();
    };
  }
  /** Something has opened or closed. */
  return () => {
    if (!Watcher || planned) return;
    planned = true;
    queueMicrotask(look);
  };
}
