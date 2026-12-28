// Following a route on the move: where on it you are, what is left, and whether you have strayed.
import { bearing } from './measure.js';
import { turnArrow, turnText } from './directions.js';
import { climb, formatHours, travelHours } from './route.js';
import { sunTimes } from './sun.js';
import { direction, distance, el, formatClock, formatDistance, nearestOnSegment, store } from './util.js';
import { watchPosition } from './position.js';

const OFF_ROUTE = 40; // metres, on top of what the position itself may be wrong
const MAX_ERROR = 100; // positions less accurate than this say too little
const ARRIVED = 30;
const SAME_SPOT = 15; // parts of the route this much further away may still be the right one
const MOVED = 30; // metres before the direction of travel is trusted
const WRONG_WAY = 3000; // what heading against a part of the route counts for, in metres of jumping ahead
const PACE_FROM = 500; // metres before your own pace is used
const LOST_MS = 30000;
const HOUR = 3600000;
const WARN_SECONDS = 20; // how long before a turn it is said aloud

/**
 * Finds the place on a route from positions in order. A route may cross itself or come back the same way,
 * so of the parts that are about equally near it takes the one that fits the progress and direction so far.
 */
export function createTracker(points, startAt = null) {
  const starts = [0];
  for (let i = 1; i < points.length; i++) starts.push(starts[i - 1] + distance(points[i - 1], points[i]));
  const total = starts.at(-1);
  let at = startAt;
  let off = false;
  let anchor = null; // where the direction of travel is measured from
  let heading = null;

  return {
    total,
    /** {at, distance, spot, off, arrived}, or null when the position is too inaccurate. */
    update(place) {
      if (place.accuracy > MAX_ERROR) return null;
      if (!anchor) anchor = place;
      else if (distance(anchor, place) > Math.max(MOVED, 2 * (place.accuracy || 0))) {
        heading = bearing(anchor, place);
        anchor = place;
      }
      const spots = points.slice(1).map((b, i) => nearestOnSegment(place, points[i], b));
      const nearest = spots.reduce((least, spot) => Math.min(least, spot.distance), Infinity);
      // Neighbouring near parts are one stretch, and its nearest spot stands for it.
      const stretches = [];
      let open = null;
      spots.forEach((spot, i) => {
        if (spot.distance > nearest + SAME_SPOT) { open = null; return; }
        const turn = heading == null ? 0 : Math.abs(((bearing(points[i], points[i + 1]) - heading + 540) % 360) - 180);
        const against = turn > 120;
        const where = starts[i] + (starts[i + 1] - starts[i]) * spot.t;
        // Two long neighbours can be the way out and the way back: near each other, but far apart along the route.
        if (!open || open.against !== against || where - open.last > 2 * (spot.distance + open.lastDistance) + SAME_SPOT) stretches.push(open = { distance: Infinity, against });
        if (spot.distance < open.distance) Object.assign(open, { distance: spot.distance, i, at: where, t: spot.t });
        Object.assign(open, { last: where, lastDistance: spot.distance });
      });
      const cost = (one) => (at == null ? one.at : Math.abs(one.at - at)) + (one.against ? WRONG_WAY : 0) + one.distance;
      const best = stretches.reduce((a, b) => (cost(b) < cost(a) ? b : a));
      at = best.at;
      const [a, b] = [points[best.i], points[best.i + 1]];
      const limit = OFF_ROUTE + (place.accuracy || 0);
      off = best.distance > (off ? limit * 0.7 : limit);
      return {
        at, distance: best.distance, off, arrived: !off && total - at < ARRIVED,
        spot: { lat: a.lat + (b.lat - a.lat) * best.t, lon: a.lon + (b.lon - a.lon) * best.t },
      };
    },
  };
}

/** The points of the route from the start up to `at` metres. */
export function routeUntil(points, at) {
  const done = [points[0]];
  let before = 0;
  for (let i = 1; i < points.length; i++) {
    const length = distance(points[i - 1], points[i]);
    if (before + length >= at) {
      const t = length ? (at - before) / length : 0;
      done.push({ lat: points[i - 1].lat + (points[i].lat - points[i - 1].lat) * t, lon: points[i - 1].lon + (points[i].lon - points[i - 1].lon) * t });
      return done;
    }
    done.push(points[i]);
    before += length;
  }
  return done;
}

/** Measures your pace against the planned one. Breaks do not count. */
export function createPace() {
  let last = null;
  let hours = 0;
  let metres = 0;
  return {
    add(at, time) {
      if (last) {
        const [walked, took] = [at - last.at, (time - last.time) / HOUR];
        // At least 10 seconds apart, and nothing from when the page was hidden or the position jumped.
        if (took < 10 / 3600) return;
        if (walked > 0 && took < 2 / 60 && walked / 1000 / took > 1 && walked / 1000 / took < 60) {
          hours += took;
          metres += walked;
        }
      }
      last = { at, time };
    },
    /** How many times as long as planned it takes, between half and double. */
    factor: (speed) => (metres < PACE_FROM ? 1 : Math.min(2, Math.max(0.5, hours / (metres / 1000 / speed)))),
    get known() { return metres >= PACE_FROM; },
  };
}

/** What is left from `at` on: {metres, up, hours}. `samples` are heights along the route, when they are known. */
export function whatIsLeft(total, at, samples, speed, factor = 1) {
  const metres = Math.max(0, total - at);
  const ahead = (samples || []).filter((sample) => sample.at >= at).map((sample) => sample.height);
  const up = ahead.length > 1 ? climb(ahead).up : 0;
  return { metres, up, hours: travelHours(metres, up, speed) * factor };
}

function beep() {
  try {
    const audio = new AudioContext();
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    volume.gain.value = 0.15;
    tone.frequency.value = 660;
    tone.connect(volume).connect(audio.destination);
    tone.start();
    tone.frequency.setValueAtTime(440, audio.currentTime + 0.2);
    tone.stop(audio.currentTime + 0.45);
    tone.onended = () => audio.close();
  } catch { /* No sound here; the bar turns red as well. */ }
}

/**
 * layer: {set(place, done), show(place), clear()}. hooks: route() -> {points, samples, speed}, next(at) -> {name, at} or null,
 * changed(active), say(message).
 */
export function createFollower({ bar, layer, hooks }) {
  let unwatch = null;
  let tracker = null;
  let pace = null;
  let place = null;
  let found = null;
  let centred = true;
  let arrived = false;
  let clock = null;
  let sound = store.get('followSound', true);
  let voice = store.get('followVoice', false);
  let said = null;

  const turning = el('b', { class: 'follow-turn' });
  const main = el('b', { class: 'follow-main' });
  const facts = el('span', { class: 'follow-facts' });
  const state = el('span', { class: 'follow-state', role: 'status' });
  const centre = el('button', { type: 'button', class: 'btn', onclick: () => { centred = true; draw(); } }, 'Centre on me');
  const mute = el('input', { type: 'checkbox', checked: sound, onchange: () => { sound = mute.checked; store.set('followSound', sound); } });
  const speaks = el('input', { type: 'checkbox', checked: voice, onchange: () => { voice = speaks.checked; store.set('followVoice', voice); if (voice) speak('Voice on.'); else globalThis.speechSynthesis?.cancel(); } });
  bar.append(turning, main, facts, state, el('label', { class: 'check' }, mute, 'Sound'), globalThis.speechSynthesis ? el('label', { class: 'check' }, speaks, 'Voice') : '', centre, el('button', { type: 'button', class: 'btn', onclick: stop }, 'Stop'));

  function speak(text) {
    if (!voice || !globalThis.speechSynthesis) return;
    const words = new SpeechSynthesisUtterance(text);
    words.lang = 'en';
    speechSynthesis.speak(words);
  }
  /** Shows the next turn, and says it once when it is close. */
  function drawTurn(turns, speed) {
    const next = !arrived && found && !found.off && turns.find((turn) => turn.at > found.at - 8);
    turning.textContent = next ? `${turnArrow(next)} ${turnText(next)}${next.at - found.at > 15 ? ` in ${formatDistance(next.at - found.at)}` : ' now'}` : '';
    if (!next || said === next.at || next.at - found.at > Math.min(250, Math.max(40, speed / 3.6 * WARN_SECONDS))) return;
    said = next.at;
    speak(`${next.at - found.at > 15 ? `In ${Math.round((next.at - found.at) / 10) * 10} metres, ` : ''}${turnText(next)}`);
  }

  const say = (text) => { if (state.textContent !== text) state.textContent = text; };

  function draw() {
    if (!unwatch) return;
    centre.hidden = centred || !place;
    const lost = !place || Date.now() - place.time > LOST_MS;
    const vague = place?.accuracy > MAX_ERROR && `Your position is only accurate to ${formatDistance(place.accuracy)}, waiting for a better one…`;
    bar.classList.toggle('off-route', Boolean(found?.off) && !lost);
    if (!found) {
      turning.textContent = '';
      main.textContent = formatDistance(tracker.total);
      facts.textContent = '';
      say((!lost && vague) || 'Finding where you are…');
      return;
    }
    const { points, samples, speed, turns = [] } = hooks.route();
    drawTurn(turns, speed);
    const left = whatIsLeft(tracker.total, found.at, samples, speed, pace.factor(speed));
    const arrival = Date.now() + left.hours * HOUR;
    const { set } = sunTimes(Date.now(), points.at(-1));
    const next = hooks.next(found.at);
    main.textContent = arrived ? 'You are there' : `${formatDistance(left.metres)} left`;
    facts.textContent = arrived ? '' : [
      `about ${formatHours(left.hours)}, there at ${formatClock(arrival)}${pace.known ? ' at your pace' : ''}`,
      left.up >= 10 && `${Math.round(left.up / 10) * 10} m to climb`,
      Number.isFinite(set) && Date.now() < set && arrival > set && `after sunset (${formatClock(set)})`,
      next && `${next.name} in ${formatDistance(next.at - found.at)}`,
    ].filter(Boolean).join(' · ');
    if (lost) say(`No position since ${formatClock(place.time)}. It only updates while this page is on screen.`);
    else if (vague) say(vague);
    // Rounded, so that a screen reader does not read out every step.
    else if (found.off) say(`Off the route: it is ${formatDistance(Math.max(10, found.distance))} to the ${direction(place, found.spot)}.`);
    else say('');
    layer.set(place, routeUntil(points, found.at));
    if (centred) layer.show(place);
  }

  function moved(now) {
    place = now;
    const was = found;
    const update = tracker.update(now);
    if (update) {
      found = update;
      if (!found.off) pace.add(found.at, now.time);
      // Only straying is worth an alarm, not starting from somewhere else.
      if (found.off && was && !was.off) {
        navigator.vibrate?.([200, 100, 200]);
        if (sound) beep();
        speak('You are off the route.');
      }
      if (found.arrived && was && was.at < found.at && !arrived) {
        arrived = true;
        speak('You are there.');
        navigator.vibrate?.(400);
      }
      if (arrived && tracker.total - found.at > 5 * ARRIVED) arrived = false;
      store.tab.set('follow', String(Math.round(found.at)));
    } else layer.set(place, found ? routeUntil(hooks.route().points, found.at) : []);
    draw();
  }

  function restart(at = null) {
    tracker = createTracker(hooks.route().points, at);
    pace = createPace();
    said = null;
    found = null;
    arrived = false;
  }

  function start(at = null) {
    if (unwatch) return;
    if (hooks.route().points.length < 2) return;
    restart(at);
    place = null;
    centred = true;
    unwatch = watchPosition({ place: moved, failed(message) { stop(); hooks.say(message); } });
    if (!unwatch) return;
    store.tab.set('follow', String(at || 0));
    bar.hidden = false;
    clock = setInterval(draw, 5000);
    draw();
    hooks.changed(true);
  }

  function stop() {
    store.tab.set('follow', null);
    clearInterval(clock);
    globalThis.speechSynthesis?.cancel();
    bar.hidden = true;
    if (!unwatch) return;
    unwatch();
    unwatch = null;
    layer.clear();
    hooks.changed(false);
  }

  return {
    get active() { return Boolean(unwatch); },
    get place() { return unwatch ? place : null; },
    start,
    stop,
    /** After a reload in the same tab. */
    resume() {
      const at = store.tab.get('follow');
      if (at != null) start(Number(at) || null);
    },
    /** The route was changed or removed. */
    routeChanged() {
      if (!unwatch) return;
      if (hooks.route().points.length < 2) return stop();
      restart();
      if (place) moved(place);
    },
    redraw: draw,
    /** Somebody moved the map themselves, so it stays there. */
    letGo() { if (unwatch && centred) { centred = false; draw(); } },
  };
}
