// The camera window: every view of one station, a slider through its last 24 hours, and the next camera with one tap or a swipe.
import { cameraImage, fetchCameraHistory, fetchCameraViews } from './sources.js';
import { distance, el, formatDistance, formatTemp, formatTime } from './util.js';

const SWIPE = 50; // pixels
const STATION_NEAR = 2000;
/** What was measured close to a camera: "air 0.9 °C, road 0.4 °C, 300 m away", or '' */
export function measuredAt(camera, stations) {
  const [near] = stations.filter((s) => Number.isFinite(s.air) || Number.isFinite(s.road)).map((s) => ({ s, away: distance(camera, s) })).filter(({ away }) => away <= STATION_NEAR)
    .sort((a, b) => a.away - b.away);
  if (!near) return '';
  const { s, away } = near;
  return [Number.isFinite(s.air) && `Air ${formatTemp(s.air)}`, Number.isFinite(s.road) && `${Number.isFinite(s.air) ? 'road' : 'Road'} ${formatTemp(s.road)}`, away < 100 ? 'measured here' : `measured ${formatDistance(away)} away`].filter(Boolean).join(', ');
}
/** The cameras that come before and after this one: {before, after, place: its number, of} */
export function besides(camera, list) {
  const at = list.findIndex((other) => other.id === camera.id);
  return at < 0 ? { of: 0 } : { before: list[at - 1], after: list[at + 1], place: at + 1, of: list.length };
}

/** onShare() is called from the window's own Share button, because the window covers the toolbar. measured(camera) says what the weather is there. */
export function createCameraViewer(onShare, measured) {
  const title = el('h2', {});
  const views = el('div', { class: 'chips' });
  const image = el('img', { alt: '' });
  const caption = el('p', { class: 'hint', 'aria-live': 'polite' });
  const slider = el('input', { type: 'range', min: '0', 'aria-label': 'Time of the image' });
  const source = el('p', { class: 'hint' });
  const weather = el('p', { class: 'camera-weather' });
  const step = (text, way) => el('button', { type: 'button', class: 'btn', onclick: () => turn(way) }, text);
  const [previous, next] = [step('‹ Previous', 'before'), step('Next ›', 'after')];
  const count = el('span', { class: 'dim', role: 'status' });
  const others = el('div', { class: 'camera-steps', role: 'group', 'aria-label': 'Other cameras' }, previous, count, next);
  const dialog = el('dialog', { class: 'camera has-picture' },
    el('div', { class: 'camera-head' }, title, el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn', onclick: () => onShare() }, 'Share'), el('button', { type: 'button', class: 'btn', onclick: () => dialog.close() }, 'Close'))),
    image, el('div', { class: 'camera-side' }, views, slider, weather, caption, source), others);
  document.body.append(dialog);

  let request = null;
  let history = {};
  let historyState = 'loading';
  let preset = null;
  let wanted = 0;
  let around = []; // the cameras one can step through
  let shown = null;
  let own = null; // the views of a city's camera, which has no history

  image.addEventListener('error', () => { caption.textContent = 'This image could not be loaded.'; });
  function turn(way) {
    const camera = besides(shown, around)[way];
    if (camera) open(camera, undefined, 0, around);
  }
  let from = null;
  image.addEventListener('touchstart', ({ touches }) => { from = touches.length === 1 ? { x: touches[0].clientX, y: touches[0].clientY } : null; }, { passive: true });
  image.addEventListener('touchend', ({ changedTouches: [to] }) => {
    const [across, down] = from ? [to.clientX - from.x, to.clientY - from.y] : [0, 0];
    if (Math.abs(across) > SWIPE && Math.abs(across) > 2 * Math.abs(down)) turn(across < 0 ? 'after' : 'before');
    from = null;
  });
  dialog.addEventListener('close', () => request?.abort());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });

  function showFrame() {
    const frames = history[preset] || [];
    const frame = frames[Number(slider.value)];
    image.src = frame ? frame.url : cameraImage(preset);
    if (frame) caption.textContent = `${formatTime(frame.time)} (${frames.length} images from the last 24 h)`;
    else if (own) caption.textContent = `Latest image, from ${formatTime(own[preset].time)} or later. The city shares no earlier ones.`;
    else caption.textContent = { loading: 'Latest image. Loading earlier ones…', failed: 'Latest image. Earlier ones could not be loaded.', ready: 'Latest image. No earlier ones available.' }[historyState];
  }

  function selectView(id, time = 0) {
    preset = id;
    for (const button of views.children) button.setAttribute('aria-pressed', String(button.dataset.preset === id));
    const count = (history[id] || []).length;
    slider.hidden = count < 2;
    slider.max = String(Math.max(0, count - 1));
    slider.value = slider.max;
    const at = time ? (history[id] || []).findIndex((frame) => Math.abs(new Date(frame.time) - time) < 60000) : -1;
    if (at >= 0) slider.value = String(at);
    showFrame();
    if (time && at < 0 && historyState === 'ready') caption.textContent = `The shared picture is no longer kept. ${caption.textContent}`;
  }
  slider.addEventListener('input', () => { wanted = 0; showFrame(); });

  /** What is being looked at, for a link: {preset, time}. No time means the latest picture. */
  function current() {
    const frames = history[preset] || [];
    return dialog.open ? { preset, time: Number(slider.value) < frames.length - 1 ? new Date(frames[Number(slider.value)].time).getTime() : 0 } : null;
  }

  /** `list`: the cameras to step through, in their order. */
  async function open(camera, presetId = camera.presets[0], time = 0, list = []) {
    [shown, around] = [camera, list];
    const { before, after, place, of } = besides(camera, list);
    others.hidden = of < 2;
    const held = document.activeElement;
    [previous.disabled, next.disabled] = [!before, !after];
    // A button that goes dead would take the keyboard's place with it.
    if (held === next && !after) previous.focus();
    if (held === previous && !before) next.focus();
    count.textContent = `${place} of ${of}`;
    weather.textContent = measured(camera);
    weather.hidden = !weather.textContent;
    wanted = time;
    request?.abort();
    request = new AbortController();
    const { signal } = request;
    history = {};
    historyState = 'loading';
    own = camera.views || null;
    source.textContent = own ? 'Images: City of Oulu / Oulunliikenne, CC BY 4.0' : 'Images: Fintraffic / digitraffic.fi, CC BY 4.0';
    title.textContent = camera.name;
    image.alt = `Road camera ${camera.name}`;
    views.replaceChildren(...camera.presets.map((id, i) => el('button', { type: 'button', class: 'chip', 'data-preset': id, onclick: () => selectView(id) }, own?.[id].name || `View ${i + 1}`)));
    selectView(presetId);
    if (!dialog.open) dialog.showModal();
    if (own) return;

    // Both are extras: the latest image is already on screen when they fail.
    fetchCameraViews(camera.id, signal).then((names) => {
      if (signal.aborted) return;
      for (const button of views.children) if (names[button.dataset.preset]) button.textContent = names[button.dataset.preset];
    }).catch(() => {});
    try {
      const loaded = await fetchCameraHistory(camera.id, signal);
      if (signal.aborted) return;
      history = loaded;
      historyState = 'ready';
    } catch {
      if (signal.aborted) return;
      historyState = 'failed';
    }
    selectView(preset, wanted);
  }
  return { open, current };
}
