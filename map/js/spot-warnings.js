// Official warnings of countries whose weather service answers for one place at a time: Germany and Austria. Their servers
// say themselves when a place is not theirs, so no border has to be drawn here. A page about safety must not take an
// answer it does not understand for "no warnings", so anything unexpected is an error.
import { KINDS, levelOf } from './alerts.js';
import { fetchJson } from './util.js';

const text = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const upper = (words) => words && words[0].toUpperCase() + words.slice(1);
const inBox = ({ lat, lon }, [south, north, west, east]) => lat > south && lat < north && lon > west && lon < east;
/** Up to a whole sentence. */
const short = (words, most = 420) => (words.length <= most ? words : words.slice(0, words.lastIndexOf('. ', most) + 1) || `${words.slice(0, most)}…`);

/** Our own advice is short enough to read in a hurry, so the official one comes after it, unless there is no other. */
const said = (kind, about, todo) => (KINDS[kind].advice ? { text: [about, todo].filter(Boolean).join(' ') } : { text: about, ...(todo && { advice: todo }) });

/** The first code from which each kind counts, by the list of the German weather service. */
const GERMAN_KINDS = [[11, 'sea-wind'], [22, 'cold'], [24, 'traffic'], [31, 'thunder'], [51, 'wind'], [59, 'other'], [61, 'rain'], [70, 'snow'], [79, 'other'], [82, 'cold'], [84, 'traffic'], [88, 'flood'], [90, 'thunder'], [97, 'other'], [246, 'uv'], [247, 'heat'], [249, 'other']];
/**
 * Four levels, by the names the service gives them. Its first, gusts from 14 m/s, is below the first Finnish warning; its
 * third, from 29 m/s, is about the Finnish red one; its fourth, from 39 m/s, is rare and a danger to life.
 */
const GERMAN_LEVELS = { minor: [1, 0], moderate: [2, 1], severe: [3, 3], extreme: [4, 4] };
const NUISANCE = ['cold', 'heat', 'uv'];

export function readGermany({ alerts, location }) {
  if (!Array.isArray(alerts) || !location) throw new Error('the answer was not understood');
  return {
    place: text(location.name),
    alerts: alerts.filter((a) => a.status === 'actual' && a.response_type !== 'allclear').map((a) => {
      const [step, level] = GERMAN_LEVELS[a.severity] || GERMAN_LEVELS.severe;
      const kind = GERMAN_KINDS.findLast(([from]) => a.event_code >= from)?.[1] || 'other';
      const event = text(a.event_en) || text(a.event_de);
      const todo = text(a.instruction_en).split(/what to do: ?/i).at(-1);
      return {
        id: `dwd|${a.alert_id}`, kind, level: NUISANCE.includes(kind) ? Math.max(0, level - 1) : level, grade: Math.min(step, 3), gradeWords: `level ${step} of 4${event ? `, ${event}` : ''}`,
        title: kind === 'other' && event ? upper(event) : KINDS[kind].name, ...said(kind, short(text(a.description_en) || text(a.description_de)), short(todo)),
        from: Date.parse(a.onset) || Date.parse(a.effective) || null, until: Date.parse(a.expires) || null, sent: Date.parse(a.effective) || null,
      };
    }),
  };
}

const AUSTRIAN_KINDS = { 1: 'wind', 2: 'rain', 3: 'snow', 4: 'traffic', 5: 'thunder', 6: 'heat', 7: 'cold' };
export function readAustria({ properties }) {
  const place = text(properties?.location?.properties?.name);
  if (!place || !Array.isArray(properties.warnings)) throw new Error('the answer was not understood');
  return {
    place,
    alerts: properties.warnings.map(({ properties: w }) => {
      const grade = Number(w?.warnstufeid);
      const [from, until] = [w?.rawinfo?.start, w?.rawinfo?.end].map((seconds) => Number(seconds) * 1000 || null);
      if (!(grade >= 1 && grade <= 3) || !until) throw new Error('a warning was not understood');
      const kind = AUSTRIAN_KINDS[w.warntypid] || 'other';
      return {
        id: `geosphere|${w.warnid}|${w.verlaufid ?? ''}`, kind, grade, level: levelOf(kind, grade), title: KINDS[kind].name, ...said(kind, short([w.text, w.auswirkungen].map(text).filter(Boolean).join(' ')), short(text(w.empfehlungen))),
        from, until, sent: Date.parse(text(w.create).replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')) || null,
      };
    }),
  };
}

const at = ({ lat, lon }) => `lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`;
/** The boxes only say whom to ask; the answer says whether the place is theirs. */
const COUNTRIES = [
  { name: 'Germany', box: [47.2, 55.1, 5.8, 15.1], url: (point) => `https://api.brightsky.dev/alerts?${at(point)}`, read: readGermany, source: 'Deutscher Wetterdienst, through Bright Sky', web: 'https://www.dwd.de/EN/weather/warnings/warnings_node.html' },
  { name: 'Austria', box: [46.3, 49.1, 9.5, 17.2], url: (point) => `https://warnungen.zamg.at/wsapp/api/getWarningsForCoords?lang=en&${at(point)}`, read: readAustria, source: 'GeoSphere Austria, CC BY 4.0', web: 'https://warnungen.zamg.at/' },
];
export const asksSpot = (point) => COUNTRIES.some(({ box }) => inBox(point, box));

/** {country, place, alerts}: country is null where neither service is at home. */
export async function fetchSpotWarnings(point, signal) {
  const answers = await Promise.all(COUNTRIES.filter(({ box }) => inBox(point, box)).map(async ({ name, url, read, source, web }) => {
    try {
      const { place, alerts } = read(await fetchJson(url(point), { signal, fresh: true, timeout: 20000 }));
      return { country: name, place, source, web, alerts: alerts.map((alert) => ({ ...alert, regions: [], here: true, official: true, country: name, area: `${place}, ${name}`, source, url: web })) };
    } catch (error) {
      if (signal?.aborted) throw error;
      return error.status === 404 ? null : { error };
    }
  }));
  const found = answers.find((answer) => answer?.country);
  if (found) return found;
  const failed = answers.find((answer) => answer?.error);
  if (failed) throw failed.error;
  return { country: null, place: '', alerts: [] };
}
