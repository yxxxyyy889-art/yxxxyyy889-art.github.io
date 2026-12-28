// This device's position while it is needed. Browsers only report it while the page is open and on
// screen, so the screen is kept on meanwhile where the browser allows it.

/** on: place({lat, lon, accuracy, heading, time}), failed(message). Returns a function that stops it. */
export function watchPosition(on) {
  if (!navigator.geolocation) {
    on.failed('This browser cannot tell where you are.');
    return null;
  }
  let watch = null;
  let lock = null;
  let stopped = false;

  async function keepAwake() {
    if (stopped || document.hidden || !navigator.wakeLock) return;
    try {
      const got = await navigator.wakeLock.request('screen');
      if (stopped) got.release();
      else lock = got;
    } catch { /* For example low battery. It works without this while the screen is on. */ }
  }
  function stop() {
    stopped = true;
    navigator.geolocation.clearWatch(watch);
    document.removeEventListener('visibilitychange', keepAwake);
    lock?.release();
    lock = null;
  }

  watch = navigator.geolocation.watchPosition(
    ({ coords, timestamp }) => !stopped && on.place({
      lat: coords.latitude, lon: coords.longitude, accuracy: Math.round(coords.accuracy),
      heading: Number.isFinite(coords.heading) && coords.speed > 0.5 ? coords.heading : null, time: Math.min(timestamp, Date.now()),
    }),
    (error) => {
      if (stopped || error.code !== error.PERMISSION_DENIED) return; // no fix yet; it keeps trying
      stop();
      on.failed('Your location is not available. Allow it in the browser first.');
    },
    { enableHighAccuracy: true, maximumAge: 5000 },
  );
  // The browser takes the lock away whenever the page is hidden.
  document.addEventListener('visibilitychange', keepAwake);
  keepAwake();
  return stop;
}
