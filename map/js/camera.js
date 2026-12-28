// The camera window: every view of one station, and a slider through its last 24 hours.
import { cameraImage, fetchCameraHistory, fetchCameraViews } from './sources.js';
import { el, formatTime } from './util.js';

export function createCameraViewer() {
  const title = el('h2', {});
  const views = el('div', { class: 'chips' });
  const image = el('img', { alt: '' });
  const caption = el('p', { class: 'hint', 'aria-live': 'polite' });
  const slider = el('input', { type: 'range', min: '0', 'aria-label': 'Time of the image' });
  const dialog = el('dialog', { class: 'camera' },
    el('div', { class: 'camera-head' }, title, el('button', { type: 'button', class: 'btn', onclick: () => dialog.close() }, 'Close')),
    views, image, slider, caption,
    el('p', { class: 'hint' }, 'Images: Fintraffic / digitraffic.fi, CC BY 4.0'));
  document.body.append(dialog);

  let request = null;
  let history = {};
  let historyState = 'loading';
  let preset = null;

  image.addEventListener('error', () => { caption.textContent = 'This image could not be loaded.'; });
  dialog.addEventListener('close', () => request?.abort());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });

  function showFrame() {
    const frames = history[preset] || [];
    const frame = frames[Number(slider.value)];
    image.src = frame ? frame.url : cameraImage(preset);
    if (frame) caption.textContent = `${formatTime(frame.time)} (${frames.length} images from the last 24 h)`;
    else caption.textContent = { loading: 'Latest image. Loading earlier ones…', failed: 'Latest image. Earlier ones could not be loaded.', ready: 'Latest image. No earlier ones available.' }[historyState];
  }

  function selectView(id) {
    preset = id;
    for (const button of views.children) button.setAttribute('aria-pressed', String(button.dataset.preset === id));
    const count = (history[id] || []).length;
    slider.hidden = count < 2;
    slider.max = String(Math.max(0, count - 1));
    slider.value = slider.max;
    showFrame();
  }
  slider.addEventListener('input', showFrame);

  return async function open(camera, presetId = camera.presets[0]) {
    request?.abort();
    request = new AbortController();
    const { signal } = request;
    history = {};
    historyState = 'loading';
    title.textContent = camera.name;
    image.alt = `Road camera ${camera.name}`;
    views.replaceChildren(...camera.presets.map((id, i) => el('button', { type: 'button', class: 'chip', 'data-preset': id, onclick: () => selectView(id) }, `View ${i + 1}`)));
    selectView(presetId);
    if (!dialog.open) dialog.showModal();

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
    selectView(preset);
  };
}
