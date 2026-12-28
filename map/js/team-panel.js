// The Team tab. Unlike the other tabs it is updated piece by piece: people type here while news arrives.
import { MAX_TEXT, tidyName } from './log.js';
import { isSecret } from './secret.js';
import { routeLength } from './route.js';
import { personColor } from './layers.js';
import { distance, el, formatAgo, formatClock, formatDistance, formatTime, loadScript } from './util.js';

const hint = (...text) => el('p', { class: 'hint' }, ...text);
const button = (text, onclick, props = {}) => el('button', { type: 'button', class: 'btn', onclick, ...props }, text);
const linkButton = (text, onclick) => el('button', { type: 'button', class: 'link', onclick }, text);
const SHARE_FOR = [[15, '15 minutes'], [60, '1 hour'], [240, '4 hours'], [600, '10 hours']];

/** The secret in an invite link, or null. */
export function secretFrom(text) {
  const secret = new URLSearchParams(text.trim().split('#')[1] || '').get('t');
  return isSecret(secret) ? secret : null;
}

export function createTeamPanel(app, bodies) {
  const { teamwork } = app;
  let parts = null; // the live pieces while in a team

  function nameField() {
    const input = el('input', { type: 'text', maxlength: '24', value: teamwork.me.name, placeholder: 'Shown to your team', autocomplete: 'nickname' });
    input.addEventListener('change', () => {
      teamwork.setName(input.value);
      input.value = teamwork.me.name;
    });
    return { input, label: el('label', { class: 'field' }, 'Your name', input) };
  }

  // --- Before joining ---

  function outside() {
    const { invite, kept, busy, error } = teamwork;
    const { input, label } = nameField();
    const enter = (action) => () => {
      if (!tidyName(input.value)) {
        input.focus();
        input.setAttribute('aria-invalid', 'true');
        return;
      }
      teamwork.setName(input.value);
      action();
    };
    const count = kept?.items?.filter((item) => !item.gone).length || 0;
    /** Only one team is remembered at a time. */
    const replacing = (action) => () => {
      if (!count || confirm(`This replaces the team kept in this browser, and what was shared in it (${count}). Continue?`)) action();
    };
    const joinInvite = () => teamwork.join(invite);
    const link = el('input', { type: 'text', placeholder: 'Paste an invite link', 'aria-label': 'Invite link', autocomplete: 'off' });
    const problem = el('p', { class: 'error', role: 'alert' }, error ? `Could not join: ${error}.` : '');
    const joinLink = (event) => {
      event.preventDefault();
      const secret = secretFrom(link.value);
      if (secret) enter(kept?.secret === secret ? () => teamwork.join(secret) : replacing(() => teamwork.join(secret)))();
      else problem.textContent = 'That is not an invite link. It ends in &t= and 22 characters.';
    };
    bodies.team('',
      invite ? el('p', { class: 'verdict' }, 'You are invited to a team.') : el('p', {}, 'Research an area together: see each other on the map, and share notes, routes and messages.'),
      label,
      invite
        ? el('div', { class: 'actions' }, button('Join the team', enter(kept?.secret === invite ? joinInvite : replacing(joinInvite)), { disabled: busy }), button('Not now', () => teamwork.declineInvite()))
        : [
          el('div', { class: 'actions' }, button('Start a team', enter(replacing(() => teamwork.start())), { disabled: busy })),
          el('form', { class: 'inline', onsubmit: joinLink }, link, el('button', { type: 'submit', class: 'btn', disabled: busy }, 'Join')),
        ],
      problem,
      kept && !invite && [
        el('h3', {}, 'Your last team'),
        el('p', {}, count ? `Kept in this browser, shared items: ${count}.` : 'Nothing was shared in it yet.'),
        el('div', { class: 'actions' }, button('Rejoin', enter(() => teamwork.join(kept.secret)), { disabled: busy }),
          button('Forget it', () => { if (!count || confirm('Delete this team and what it shared from this browser?')) teamwork.forget(); })),
      ],
      hint('Everything is encrypted between your browsers with a key that is only in the invite link, so anyone with the link can join and read it all. Your teammates and the connection servers can see your IP address. Your location is shared only when you turn it on.'));
  }

  // --- In a team ---

  function inviteBox() {
    const code = el('div', { class: 'qr' });
    const box = el('div', { class: 'invite', hidden: true }, code, el('p', {}, 'Scan to join, or send the link. Anyone with it can join.'),
      el('div', { class: 'actions' },
        navigator.share && button('Share', () => navigator.share({ title: 'Join my team on the map', url: app.inviteLink() }).catch((e) => { if (e.name !== 'AbortError') app.copyInvite(); })),
        button('Copy invite link', () => app.copyInvite())));
    const draw = async () => {
      try {
        if (!globalThis.qrcode) await loadScript('../vendor/qrcode-generator/qrcode.js');
        const qr = globalThis.qrcode(0, 'M');
        qr.addData(app.inviteLink());
        qr.make();
        const size = qr.getModuleCount();
        let path = '';
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
        const svg = (tag, props) => {
          const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
          for (const [key, value] of Object.entries(props)) node.setAttribute(key, value);
          return node;
        };
        const image = svg('svg', { viewBox: `-4 -4 ${size + 8} ${size + 8}`, role: 'img', 'aria-label': 'QR code of the invite link', 'shape-rendering': 'crispEdges' });
        image.append(svg('path', { d: path }));
        code.replaceChildren(image);
      } catch (error) {
        console.error('Drawing the QR code failed', error);
        code.replaceChildren();
      }
    };
    const toggle = button('Invite', () => show(box.hidden), { 'aria-expanded': 'false' });
    const show = (open) => {
      box.hidden = !open;
      toggle.setAttribute('aria-expanded', String(open));
      if (open) draw();
    };
    return { box, toggle, show };
  }

  function inside() {
    const invite = inviteBox();
    const status = el('p', { class: 'verdict', role: 'status' });
    const { label } = nameField();
    bodies.team('', status, el('div', { class: 'actions' }, invite.toggle, button('Leave', () => teamwork.leave())), invite.box, label);

    const time = el('select', { 'aria-label': 'Share for' }, SHARE_FOR.map(([minutes, text]) => el('option', { value: String(minutes), selected: minutes === 60 }, text)));
    const start = el('div', { class: 'inline' }, button('Share my location', () => teamwork.sharing.start(Number(time.value))), time);
    const until = el('span', {});
    const stop = el('div', { class: 'sharing' }, until, button('Stop sharing', () => teamwork.sharing.stop()));
    const people = el('ul', { class: 'rows' });
    bodies.people('', start, stop, people, hint('Your location updates only while this page is open on your screen.'));

    const list = el('ol', { class: 'chat', 'aria-live': 'polite', 'aria-label': 'Messages', tabindex: '0' });
    const text = el('textarea', { rows: '2', maxlength: String(MAX_TEXT), placeholder: 'Message', 'aria-label': 'Message', enterkeyhint: 'send' });
    const send = (event) => {
      event.preventDefault();
      const value = text.value.trim();
      if (value) teamwork.say(value);
      text.value = '';
      text.focus();
    };
    const form = el('form', { class: 'inline', onsubmit: send }, text, el('button', { type: 'submit', class: 'btn' }, 'Send'));
    text.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) send(event);
    });
    bodies.messages('', list, form, el('div', { class: 'actions' }, button('Send this area', () => app.sendArea())));
    parts = { invite, status, start, stop, until, people, list, rows: new Map() };
    invite.show(!teamwork.messages().length);
  }

  function status() {
    if (!parts) return;
    const { team } = teamwork;
    const here = 1 + [...team.people.values()].filter((person) => person.online).length;
    const waiting = team.unreachable
      ? 'Your team is there, but the networks do not let you through. Try the same Wi-Fi or a phone hotspot.'
      : navigator.onLine === false ? 'Offline. What you share is sent when you are back.' : 'Connecting…';
    parts.status.textContent = team.status !== 'online' ? waiting : here > 1 ? `Connected, ${here} people here` : 'Waiting for others. Send them the invite.';
    // Once somebody has come, the code has done its job.
    if (here > 1 && parts.here === 1) parts.invite.show(false);
    parts.here = here;
  }

  function people() {
    if (!parts) return;
    const { team, sharing, me } = teamwork;
    const everyone = [team.me, ...team.people.values()];
    parts.start.hidden = Boolean(sharing.until);
    parts.stop.hidden = !sharing.until;
    parts.until.textContent = sharing.until ? (team.me.place ? `Sharing until ${formatClock(sharing.until)}` : 'Looking for your location…') : '';
    parts.people.replaceChildren(...everyone.map((person) => {
      const mine = person.id === me.id;
      const { place } = person;
      const from = !mine && place && team.me.place ? `, ${formatDistance(distance(team.me.place, place))} from you` : '';
      const where = place ? `Located ${formatAgo(place.time)}${from}` : 'Location not shared';
      const name = `${person.name}${mine ? ' (you)' : ''}`;
      return el('li', { class: 'who' }, el('i', { style: `background:${personColor(person.id)}` }), place ? linkButton(name, () => app.showPerson(person)) : name,
        el('span', { class: 'dim' }, person.online ? where : `Left ${formatAgo(person.seen)}. ${where}`));
    }));
    status();
  }

  function messages() {
    if (!parts) return;
    const { list, rows } = parts;
    const low = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    const items = teamwork.messages();
    const ids = new Set(items.map((item) => item.id));
    for (const [id, node] of rows) if (!ids.has(id)) { node.remove(); rows.delete(id); }
    items.forEach((item, i) => {
      const mine = teamwork.isMine(item);
      let node = rows.get(item.id);
      if (!node) {
        node = el('li', { class: mine ? 'mine' : null }, el('span', { class: 'dim' }, mine ? formatTime(item.at) : `${item.name}, ${formatTime(item.at)}`),
          item.area ? linkButton(item.text, () => app.setArea(item.area, item.area.radius)) : el('span', {}, item.text));
        rows.set(item.id, node);
      }
      const waiting = teamwork.team.unsent.has(item.id);
      node.classList.toggle('unsent', waiting);
      node.title = waiting ? 'Not sent yet' : '';
      // Only what is new or out of place moves, so that screen readers read just that.
      if (list.children[i] !== node) list.insertBefore(node, list.children[i] || null);
    });
    if (low || teamwork.isMine(items.at(-1) || {})) list.scrollTop = list.scrollHeight;
  }

  function routes() {
    if (!parts) return;
    const { points } = app.route;
    const mine = teamwork.routes().find(teamwork.isMine);
    bodies.routes('',
      teamwork.routes().length > 0 && el('ul', { class: 'rows' }, teamwork.routes().map((route) => {
        const line = teamwork.routePoints(route);
        const own = teamwork.isMine(route);
        return el('li', {}, linkButton(route.title || `${route.name}’s route`, () => app.showLine(line)), el('span', { class: 'dim' }, `${formatDistance(routeLength(line))}, by ${own ? 'you' : route.name}`),
          el('div', { class: 'actions' }, own ? button('Stop sharing', () => teamwork.dropItem(route)) : button('Use as my route', () => app.takeRoute(line, route.title))));
      })),
      points.length > 1 ? button(mine ? 'Share my route again' : 'Share my route', () => teamwork.putRoute(app.route)) : hint('Draw a route on the Plan tab to share it here.'));
  }

  function mode() {
    const joined = Boolean(teamwork.team);
    for (const key of ['people', 'messages', 'routes']) bodies[key].section.hidden = !joined;
    parts = null;
    if (!joined) return outside();
    inside();
    people();
    messages();
    return routes();
  }

  // Ages such as "2 min ago" move on by themselves.
  setInterval(() => { if (!document.hidden) people(); }, 20000);
  addEventListener('online', status);
  addEventListener('offline', status);
  return { mode, status, people, messages, routes };
}
