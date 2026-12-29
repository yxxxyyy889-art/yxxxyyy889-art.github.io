// On an upright phone, what somebody taps on the map opens as a card along the bottom edge instead of in a box over the map,
// so that the spot stays in sight. These are Leaflet's own popups, in another place.

const MARGIN = { top: 40, side: 36, right: 64, bottom: 34 }; // px around the spot; right: beside the buttons

/** How far the map has to move for a spot to be in sight above the card: [x, y] for panBy. */
export function moveFor(spot, size, card) {
  const over = (at, from, to) => (at < from ? at - from : Math.max(0, at - Math.max(from, to)));
  return [over(spot.x, MARGIN.side, size.x - MARGIN.right), over(spot.y, MARGIN.top, size.y - card - MARGIN.bottom)];
}

/** active: a media query. shown(), gone(): a card has come up, or no card is left. Uses the global L. */
export function createCard(map, { active, shown, gone }) {
  const pane = map.createPane('card', map.getContainer());
  const frame = map.getContainer().parentElement;
  const ring = L.circleMarker([0, 0], { radius: 21, color: '#2563eb', weight: 4, fillColor: '#fff', fillOpacity: 0.45, interactive: false, className: 'card-spot' });
  const { getPane, _adjustPan: adjustPan } = L.Popup.prototype;
  let open = null;
  let closedAt = -Infinity;

  function settle(popup) {
    ring.setLatLng(popup.getLatLng()).addTo(map);
    if (map._animatingZoom) return map.once('zoomend', () => { if (open === popup) settle(popup); });
    map._panAnim?.stop();
    const [x, y] = moveFor(map.latLngToContainerPoint(popup.getLatLng()), map.getSize(), pane.offsetHeight);
    if (x || y) map.panBy([x, y]);
  }
  L.Popup.include({
    getPane(name) { return !name && active.matches ? pane : getPane.call(this, name); },
    // Before it is open, the panel is still up and the map has another size.
    _adjustPan() { if (!active.matches) adjustPan.call(this); else if (open === this) settle(this); },
  });
  new ResizeObserver(() => frame.style.setProperty('--card', `${pane.offsetHeight}px`)).observe(pane);

  map.on('popupopen', ({ popup }) => {
    open = popup;
    if (!active.matches) return;
    shown();
    settle(popup);
  });
  map.on('popupclose', ({ popup }) => {
    if (open !== popup) return;
    open = null;
    closedAt = performance.now();
    ring.remove();
    // From one pin to the next, the card stays.
    setTimeout(() => { if (!open) gone(); }, 250);
  });
  // Turned, or with the keyboard up.
  map.on('resize', () => { if (open && active.matches) settle(open); });
  active.addEventListener('change', () => {
    if (!open) return;
    open.getPane().append(open.getElement());
    if (!active.matches) ring.remove();
    open.update();
  });
  return {
    /** The tap that is being handled has closed a card. */
    get dismissed() { return active.matches && performance.now() - closedAt < 60; },
    get open() { return active.matches ? open : null; },
    settle() { if (open) settle(open); },
  };
}
