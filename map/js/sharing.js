// Shares this device's position for a limited time. Browsers only report it while the page is open and
// on screen, so the screen is kept on meanwhile where the browser allows it.

/** on: place({lat, lon, accuracy, time}), change(), failed(message) */
export function createSharing(on) {
  let watch = null;
  let timer = null;
  let lock = null;
  let until = 0;

  async function keepAwake() {
    if (watch == null || document.hidden || !navigator.wakeLock) return;
    try {
      const got = await navigator.wakeLock.request('screen');
      if (watch == null) got.release();
      else lock = got;
    } catch { /* For example low battery. Sharing works without it while the screen is on. */ }
  }
  // The browser takes the lock away whenever the page is hidden.
  document.addEventListener('visibilitychange', keepAwake);

  function stop() {
    if (watch == null) return;
    navigator.geolocation.clearWatch(watch);
    clearTimeout(timer);
    lock?.release();
    watch = lock = null;
    on.change();
  }

  return {
    get until() { return watch == null ? 0 : until; },
    start(minutes) {
      stop();
      if (!navigator.geolocation) { on.failed('This browser cannot tell where you are.'); return; }
      until = Date.now() + minutes * 60000;
      timer = setTimeout(stop, minutes * 60000);
      watch = navigator.geolocation.watchPosition(
        ({ coords, timestamp }) => {
          // Timers stand still while a phone sleeps, so check the time here too.
          if (Date.now() >= until) stop();
          else on.place({ lat: coords.latitude, lon: coords.longitude, accuracy: Math.round(coords.accuracy), time: Math.min(timestamp, Date.now()) });
        },
        (error) => {
          if (error.code !== error.PERMISSION_DENIED) return; // no fix yet; it keeps trying
          stop();
          on.failed('Your location is not available. Allow it in the browser first.');
        },
        { enableHighAccuracy: true, maximumAge: 5000 },
      );
      keepAwake();
      on.change();
    },
    stop,
  };
}
