// The "Tools" window: compass, position, slope, heights and signals. Everything happens in the device.
import { blend, headingOf, heightFrom, pitchOf, tiltOf, turnTo, watchMotion } from './heading.js';
import { howToTurn } from './look.js';
import { declination } from './magnetism.js';
import { averagePlace, bearing } from './measure.js';
import { watchPosition } from './position.js';
import { coordinates } from './report.js';
import { degreesMinutes } from './safety.js';
import { sunPlace } from './sun.js';
import { direction, distance, el, formatClock, formatDistance, inFinland, store } from './util.js';

const ENOUGH = 5; // readings for an average
const nameOfNote = (note) => (note.text || 'the note').slice(0, 40);
const TOO_FAR = 100; // metres: then somebody stands at another place
const TABS = { compass: 'Compass', position: 'Position', slope: 'Slope', height: 'Height', signal: 'Light and signals' };
const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const DOT = 300; // ms; slow enough to be safe for people whom flashing lights can harm
const SOS = [...'...---...'].flatMap((sign, i) => [[true, sign === '.' ? DOT : 3 * DOT], [false, i % 3 === 2 ? 3 * DOT : DOT]]).concat([[false, 4 * DOT]]);
/** The distress signal of the mountains: six in a minute, then a minute of silence. */
const WHISTLE = [...Array.from({ length: 6 }, () => [[true, 2000], [false, 8000]]).flat(), [false, 60000]];

const button = (label, onclick, props = {}) => el('button', { type: 'button', class: 'btn', onclick, ...props }, label);
function svg(tag, props = {}, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(props)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}
const nameOf = (angle) => POINTS[Math.round(angle / 45) % 8];
/** Steepness in words. Slab avalanches start on slopes of 30 to 45 degrees. */
export const slopeWords = (steep) => (steep < 3 ? 'Level' : steep < 10 ? 'Gentle' : steep < 20 ? 'Moderate' : steep < 30 ? 'Steep' : steep <= 45 ? 'Very steep. With snow, avalanches start on slopes like this' : 'Extremely steep');

/** hooks: area() -> {center, name}, position(), targets() -> [{id, name, lat, lon}], heights(points), copy(text), note(point with fixes), addFix(note, place), look(target, place), emergency() */
export function createInstruments(hooks) {
  let [view, north, refused, place, ground, asked] = [null, false, false, null, null, null];
  let [endMotion, endPlace, stream, steps, sound] = [null, null, null, null, null];
  let tab = 'compass';
  let marks = {}; // {bottom, top} in degrees
  let zero = store.get('levelZero', null);
  let frame = 0;
  let shownAt = 0;

  // --- Compass
  const ring = svg('g');
  for (let angle = 0; angle < 360; angle += 5) ring.append(svg('line', { x1: 0, x2: 0, y1: -92, y2: angle % 30 ? -87 : -82, transform: `rotate(${angle})`, class: angle % 30 ? 'tick' : 'tick big' }));
  const letters = POINTS.map((name, i) => { const node = svg('text', { class: name === 'N' ? 'north' : name.length > 1 ? 'small' : '' }, name); node.dataset.angle = i * 45; ring.append(node); return node; });
  const sun = svg('g', {}, svg('circle', { cy: -70, r: 6, class: 'sun' }));
  const needle = svg('path', { d: 'M0 -78 L9 -52 L0 -58 L-9 -52 Z', class: 'aim' });
  ring.append(sun, needle);
  const dial = svg('svg', { viewBox: '-100 -100 200 200', class: 'dial', role: 'img', 'aria-label': 'Compass' }, svg('circle', { r: 94, class: 'rim' }), ring, svg('path', { d: 'M0 -99 L6 -88 L-6 -88 Z', class: 'mark' }));
  const degrees = el('p', { class: 'reading' });
  const way = el('p', { class: 'way', role: 'status' });
  const goal = el('select', { onchange: () => { store.set('compassTarget', goal.value); draw(); } });
  const about = el('p', { class: 'hint' });
  // --- Position
  const facts = el('dl', { class: 'facts-list' });
  const placeState = el('p', { class: 'hint' });
  let readings = null; // while the position is averaged, and until the window closes
  let averaging = false;
  let moved = false;
  let again = null; // the note that is measured once more
  const averageState = el('p', { class: 'way', role: 'status' });
  const averageButton = button('Average my position', () => { if (!averaging) readings = []; averaging = !averaging; moved = false; draw(); });
  const moveNote = button('', () => { const [note, spot] = [again, average()]; dialog.close(); hooks.addFix(note, spot); }, { class: 'btn main' });
  const average = () => (readings?.length >= ENOUGH ? averagePlace(readings) : null);
  /** The average when there is one. */
  const best = () => average() || place;
  const placeButtons = el('div', { class: 'actions' }, button('Copy', () => hooks.copy(`${coordinates(best() || hooks.area().center)}`), { class: 'btn main' }), button('Make a note here', () => { const [point, fixes] = [best(), average() ? 1 : 0]; dialog.close(); hooks.note({ lat: point.lat, lon: point.lon, fixes }); }), averageButton, moveNote);
  // --- Slope
  const bubble = svg('circle', { r: 11, class: 'bubble' });
  const level = svg('svg', { viewBox: '-100 -100 200 200', class: 'dial level-dial', role: 'img', 'aria-label': 'Bubble level' }, svg('circle', { r: 94, class: 'rim' }), svg('circle', { r: 45, class: 'tick' }), svg('circle', { r: 14, class: 'tick big' }), svg('path', { d: 'M-94 0H94M0 -94V94', class: 'tick' }), bubble);
  const steepness = el('p', { class: 'reading' });
  const sides = el('p', { class: 'way' });
  const zeroButton = button('Set as level', () => { zero = zero ? null : tiltOf(view); store.set('levelZero', zero && { along: zero.along, across: zero.across }); draw(); });
  // --- Height
  const video = el('video', { playsinline: true, muted: true, 'aria-hidden': 'true' });
  video.muted = true;
  const angle = el('p', { class: 'reading' });
  const away = el('input', { type: 'number', min: 0, step: 1, inputmode: 'decimal', oninput: () => draw() });
  const eyes = el('input', { type: 'number', min: 0.5, max: 3, step: 0.05, inputmode: 'decimal', value: store.get('eyeHeight', 1.6), oninput() { if (eyes.valueAsNumber > 0) store.set('eyeHeight', eyes.valueAsNumber); draw(); } });
  const result = el('p', { class: 'way', role: 'status' });
  const mark = (key, label) => button(label, () => { marks[key] = pitchOf(view.ahead); draw(); }, { class: 'btn main' });
  const markButtons = [mark('bottom', 'Mark the bottom'), mark('top', 'Mark the top')];
  // --- Signals
  const white = el('div', { class: 'white', hidden: true }, button('Stop', () => silence()));
  const signalState = el('p', { class: 'hint', role: 'status' });

  const panes = {
    compass: [dial, degrees, el('label', { class: 'inline-choice' }, 'Point to ', goal), way, about, el('div', { class: 'actions' }, button('Look around with the camera', () => { const [to, from] = [aim(), place]; dialog.close(); hooks.look(to, from); }))],
    position: [facts, averageState, placeButtons, placeState],
    slope: [level, steepness, sides, el('div', { class: 'actions' }, zeroButton), el('p', { class: 'hint' }, 'Lay the phone on the slope, or on a ski or a pole that lies on it. One spot says little about the rest: the layer “Steepness” shows the whole hillside.')],
    height: [el('div', { class: 'sight' }, video, el('i')), angle, el('div', { class: 'actions' }, ...markButtons, button('Clear', () => { marks = {}; draw(); })), result,
      el('div', { class: 'sizes' }, el('label', {}, 'Distance, m ', away), el('label', {}, 'Your eyes, m ', eyes)),
      el('p', { class: 'hint' }, 'Stand on level ground, aim the cross at the foot of a tree or a wall and mark it, then at its top. Without a distance it is worked out from the height of your eyes, which is good to about 30 m away.')],
    signal: [el('div', { class: 'signals' }, button('Light', () => run('light')), button('SOS light', () => run('sos')), button('Whistle', () => run('whistle')), button('Stop', () => silence())), signalState,
      el('p', { class: 'hint' }, 'SOS is three short, three long, three short. The whistle sounds six times in a minute, the distress signal of the mountains. Turn the volume up. A real whistle carries much farther.'),
      el('p', { class: 'hint' }, 'Nobody is called by these. ', el('button', { type: 'button', class: 'link', onclick: () => { dialog.close(); hooks.emergency(); } }, 'Call 112'), ' first if you can.')],
  };
  const tabs = Object.entries(TABS).map(([key, label]) => button(label, () => openTab(key), { 'data-tab': key }));
  const body = el('div', { class: 'instrument' });
  const dialog = el('dialog', { class: 'camera instruments', 'aria-labelledby': 'instruments-title' },
    el('div', { class: 'camera-head' }, el('h2', { id: 'instruments-title' }, 'Tools'), button('Close', () => dialog.close())),
    el('div', { class: 'choices', role: 'group', 'aria-label': 'Tool' }, tabs), body, white);
  document.body.append(dialog);
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => {
    endMotion?.();
    endPlace?.();
    [endMotion, endPlace, view, place, readings, averaging, moved, again] = [null, null, null, null, null, false, false, null];
    silence();
    endCamera();
  });

  const here = () => place || hooks.area().center;
  const aim = () => hooks.targets().find((target) => target.id === goal.value) || null;
  function openTab(key) {
    if (tab !== key) { silence(); endCamera(); }
    tab = key;
    tabs.forEach((node) => node.setAttribute('aria-pressed', String(node.dataset.tab === key)));
    body.replaceChildren(...panes[key]);
    if (key === 'compass') {
      const targets = hooks.targets();
      const kept = store.get('compassTarget', '');
      goal.replaceChildren(el('option', { value: '' }, 'Nothing'), ...targets.map((target) => el('option', { value: target.id, selected: target.id === kept }, target.name)));
    }
    if (key === 'height') startCamera();
    draw();
  }

  // --- Camera and light

  async function startCamera() {
    if (stream || !navigator.mediaDevices?.getUserMedia) return null;
    try {
      const got = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      if (!dialog.open || stream || !(tab === 'height' || steps)) { got.getTracks().forEach((track) => track.stop()); return null; }
      stream = got;
      if (tab === 'height') { video.srcObject = got; await video.play().catch(() => {}); draw(); }
      return got.getVideoTracks()[0];
    } catch { return null; }
  }
  function endCamera() {
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
  }
  function silence() {
    clearTimeout(steps?.timer);
    steps = null;
    white.hidden = true;
    white.classList.remove('dark');
    sound?.close().catch(() => {});
    sound = null;
    if (tab === 'signal') endCamera();
    signalState.textContent = '';
  }
  async function run(kind) {
    silence();
    const mine = steps = { timer: 0 };
    let turn;
    if (kind === 'whistle') {
      sound = new AudioContext();
      const [tone, trill, depth, gain] = [sound.createOscillator(), sound.createOscillator(), sound.createGain(), sound.createGain()];
      // About 3 kHz with a pea's trill: where hearing is the sharpest.
      [tone.type, tone.frequency.value, trill.frequency.value, depth.gain.value, gain.gain.value] = ['square', 3000, 28, 180, 0];
      trill.connect(depth).connect(tone.frequency);
      tone.connect(gain).connect(sound.destination);
      tone.start();
      trill.start();
      turn = (on) => gain.gain.setTargetAtTime(on ? 0.8 : 0, sound.currentTime, 0.01);
      signalState.textContent = 'Whistling, six times a minute.';
    } else {
      const track = await startCamera();
      if (steps !== mine) return;
      const torch = track?.getCapabilities?.().torch;
      if (!torch) { endCamera(); white.hidden = false; }
      turn = (on) => (torch ? track.applyConstraints({ advanced: [{ torch: on }] }).catch(() => { white.hidden = false; }) : white.classList.toggle('dark', !on));
      signalState.textContent = `${kind === 'sos' ? 'Sending SOS' : 'The light is on'}${torch ? '.' : ' on the screen. Turn its brightness up.'}`;
    }
    if (kind === 'light') return void turn(true);
    const list = kind === 'sos' ? SOS : WHISTLE;
    const step = (i) => { turn(list[i][0]); mine.timer = setTimeout(() => step((i + 1) % list.length), list[i][1]); };
    step(0);
  }

  // --- Drawing

  const schedule = () => { if (!frame && dialog.open) frame = requestAnimationFrame(() => { frame = 0; draw(); }); };
  /** Numbers are changed a few times a second, or nobody could read them. */
  const say = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  function draw() {
    if (!dialog.open) return;
    const calm = Date.now() - shownAt < 200;
    const phone = matchMedia('(pointer: coarse)').matches;
    const without = refused ? 'The browser did not allow the motion sensors. Allow them in its settings for this page.' : phone ? 'No answer from the motion sensors yet.' : 'This device has no motion sensors. Open the page on a phone.';
    if (tab === 'compass') {
      const facing = north ? (headingOf(view) + declination(here()) + 360) % 360 : null;
      ring.setAttribute('transform', `rotate(${-(facing || 0)})`);
      letters.forEach((node) => node.setAttribute('transform', `rotate(${node.dataset.angle}) translate(0 -66) rotate(${(facing || 0) - node.dataset.angle})`));
      const light = sunPlace(Date.now(), here());
      sun.setAttribute('transform', `rotate(${light.bearing})`);
      sun.style.display = light.height > -1 ? '' : 'none';
      const target = aim();
      const to = target && bearing(here(), target);
      needle.style.display = target ? '' : 'none';
      if (target) needle.setAttribute('transform', `rotate(${to})`);
      if (calm) return;
      say(degrees, facing === null ? '–' : `${Math.round(facing) % 360}° ${nameOf(facing)}`);
      say(way, target ? `${target.name}: ${formatDistance(distance(here(), target))}, ${Math.round(to) % 360}° ${nameOf(to)}${facing === null ? '' : `. ${howToTurn(facing, to)}`}${place ? '' : ', from the centre of the area'}` : '');
      say(about, [facing === null && `${view ? 'This device cannot tell where north is.' : without} The dial has north up.`,
        light.height > -1 ? `The sun (yellow) is at ${Math.round(light.bearing)}°${facing === null ? '.' : ', so you can check the compass against it.'}` : 'The sun is down.',
        facing !== null && 'North is true north, as on maps. Metal, magnets and cars turn the compass: if it is off, move away from them and wave the phone in a figure of eight.'].filter(Boolean).join(' '));
    } else if (tab === 'position') {
      if (calm) return;
      const { more = {} } = place || {};
      const middle = average();
      const rows = !place ? [] : [
        middle && ['Average', coordinates(middle)],
        ['Degrees and minutes', degreesMinutes(place)], ['Coordinates', coordinates(place)], ['Accuracy', `within ${place.accuracy} m, two times out of three`],
        Number.isFinite(more.altitude) && ['Height by GPS', `${Math.round(more.altitude)} m${more.altitudeAccuracy ? `, within ${Math.round(more.altitudeAccuracy)} m` : ''}${inFinland(place) ? ' (many phones show 15 to 20 m too much in Finland)' : ''}`],
        Number.isFinite(ground) && ['Height of the ground', `${Math.round(ground)} m above the sea, from the terrain model`],
        ['Speed', more.speed > 0.3 ? `${(more.speed * 3.6).toFixed(1)} km/h` : 'standing still'],
        Number.isFinite(place.heading) && ['Moving towards', `${Math.round(place.heading)}° ${nameOf(place.heading)}`],
        ['Measured', formatClock(place.time)],
        ['Magnetic north', `${Math.abs(declination(place)).toFixed(1)}° ${declination(place) < 0 ? 'west' : 'east'} of true north`],
        ['From the centre of the area', `${formatDistance(distance(hooks.area().center, place))} ${direction(hooks.area().center, place)}`],
      ].filter(Boolean);
      facts.replaceChildren(...rows.flatMap(([name, value]) => [el('dt', {}, name), el('dd', {}, value)]));
      placeButtons.hidden = !place;
      say(averageButton, averaging ? 'Stop averaging' : readings ? 'Average again' : 'Average my position');
      if (averaging && middle && distance(middle, place) > Math.max(30, 3 * place.accuracy)) [averaging, moved] = [false, true];
      if (!readings) say(averageState, again && place ? `Stand at “${nameOfNote(again)}” and average your position.` : '');
      else say(averageState, middle ? `${moved ? 'You have moved, so averaging stopped. ' : averaging ? 'Stay still. ' : ''}${middle.count} readings, two out of three within ${Math.max(1, Math.round(middle.spread))} m of the average.` : averaging ? `Stay still. ${readings.length} of ${ENOUGH} readings…` : 'Too few readings for an average.');
      const off = again && middle ? distance(again, middle) : 0;
      moveNote.hidden = !again || !middle;
      moveNote.disabled = off > TOO_FAR;
      say(moveNote, off > TOO_FAR ? `The note is ${formatDistance(off)} away` : `Add this visit to “${again ? nameOfNote(again) : ''}”`);
      say(placeState, !place ? refusedPlace || 'Finding out where you are…' : readings ? 'Satellite errors change slowly, so a few minutes help only a little. For an exact spot, make a note here, come back after an hour or two and choose “Measure again” on the note.' : 'Under open sky it becomes more exact in a minute.');
    } else if (tab === 'slope') {
      const tilt = view && tiltOf(view);
      const lean = tilt && { along: tilt.along - (zero?.along || 0), across: tilt.across - (zero?.across || 0) };
      const far = lean ? Math.min(83, Math.hypot(lean.along, lean.across) * 2) : 0;
      const turn = lean ? Math.atan2(lean.along, lean.across) : 0;
      // The bubble goes to the higher side.
      bubble.setAttribute('cx', far * Math.cos(turn));
      bubble.setAttribute('cy', -far * Math.sin(turn));
      if (calm) return;
      const steep = zero && lean ? Math.hypot(lean.along, lean.across) : tilt?.steep;
      say(steepness, tilt ? `${steep.toFixed(steep < 10 ? 1 : 0)}°` : '–');
      say(sides, tilt ? `${slopeWords(steep)}. ${steep < 80 ? `${Math.round(Math.tan(steep * Math.PI / 180) * 100)} %, or 1 m up in ${steep < 0.6 ? 'more than 100' : (1 / Math.tan(steep * Math.PI / 180)).toFixed(1)} m` : 'Nearly upright'}` : without);
      zeroButton.disabled = !tilt;
      say(zeroButton, zero ? 'Back to the true level' : 'Set as level');
    } else if (tab === 'height') {
      if (calm) return;
      say(angle, view ? `${pitchOf(view.ahead).toFixed(1)}°` : '–');
      markButtons.forEach((node) => { node.disabled = !view; });
      const { bottom, top } = marks;
      const found = bottom != null && top != null ? heightFrom(bottom, top, { metres: away.valueAsNumber, eyes: eyes.valueAsNumber || undefined }) : null;
      say(result, !view ? without : bottom == null ? 'Aim at the foot and mark it.' : top == null ? `Foot at ${bottom.toFixed(1)}°. Now aim at the top.`
        : !Number.isFinite(found.height) ? 'The foot is not below your eyes. Type the distance.' : found.height <= 0 ? 'The top is below the foot. Mark them again.' : `About ${found.height.toFixed(found.height < 10 ? 1 : 0)} m high, ${Math.round(found.away)} m away`);
    }
    shownAt = Date.now();
  }
  let refusedPlace = '';
  // Without new readings nothing would redraw what `calm` left out.
  setInterval(() => { if (dialog.open && !document.hidden) schedule(); }, 1000);

  return {
    get open() { return dialog.open; },
    /** Must be called right after a tap, for the sensors. */
    start(key = 'compass', note = null) {
      if (dialog.open) return;
      again = note;
      [north, refused, refusedPlace, shownAt] = [false, false, '', 0];
      endMotion = watchMotion((seen, knows) => { north = knows; view = blend(view, seen, 0.2); schedule(); }, () => { refused = true; schedule(); });
      place = hooks.position();
      dialog.showModal();
      openTab(key);
      endPlace = watchPosition({
        place(now) {
          if (averaging && now.time !== place?.time) readings.push(now);
          place = now;
          if (!asked || distance(asked, now) > 50) { asked = now; ground = null; hooks.heights([now]).then(([height]) => { ground = height; schedule(); }, () => { asked = null; }); }
          schedule();
        },
        failed(message) { refusedPlace = message; schedule(); },
      });
    },
  };
}
