// Compares forecast hours with an activity's limits. Pure functions.

export const LEVELS = ['Good', 'Marginal', 'Poor'];

const MAX_CHECKS = [
  ['wind', 'wind', 'm/s'],
  ['gust', 'gusts', 'm/s'],
  ['wind120', 'wind at 120 m', 'm/s'],
];

/** {level: 0 good | 1 marginal | 2 poor, reasons: []}. A missing value never counts as good. */
export function assessHour(hour, limits) {
  let level = 0;
  const reasons = [];
  const flag = (to, reason) => {
    level = Math.max(level, to);
    reasons.push(reason);
  };
  const has = (key, name) => {
    if (Number.isFinite(hour[key])) return true;
    flag(1, `no ${name} data`);
    return false;
  };

  if (limits.temp && has('temp', 'temperature')) {
    if (hour.temp < limits.temp[0]) flag(2, `${hour.temp.toFixed(0)} °C is cold`);
    if (hour.temp > limits.temp[1]) flag(2, `${hour.temp.toFixed(0)} °C is hot`);
  }
  for (const [key, name, unit] of MAX_CHECKS) {
    if (limits[key] == null || !has(key, name)) continue;
    if (hour[key] > limits[key]) flag(2, `${name} ${hour[key].toFixed(0)} ${unit}`);
    else if (hour[key] > limits[key] * 0.8) flag(1, `${name} ${hour[key].toFixed(0)} ${unit}`);
  }
  if (limits.rain != null && has('rain', 'rain')) {
    if (hour.rain > limits.rain) flag(2, hour.rain < 0.05 ? 'a little rain or snow' : `${hour.rain.toFixed(1)} mm/h rain or snow`);
    else if (hour.rainChance > 50) flag(1, `rain ${hour.rainChance} %`);
  }
  if (limits.visibility != null && has('visibility', 'visibility') && hour.visibility < limits.visibility) {
    flag(2, `visibility ${(hour.visibility / 1000).toFixed(1)} km`);
  }
  if (limits.cloud != null && has('cloud', 'cloud')) {
    if (hour.cloud > limits.cloud) flag(2, `${Math.round(hour.cloud)} % cloud`);
    else if (hour.cloud > limits.cloud * 0.6) flag(1, `${Math.round(hour.cloud)} % cloud`);
  }
  // Kp is forecast for three days only, so a missing value says nothing about the hour.
  if (limits.kp != null && hour.kp > limits.kp) flag(2, `Kp ${hour.kp.toFixed(0)} can disturb GPS`);
  if (limits.aurora && has('kp', 'Kp')) {
    if (hour.kp < hour.kpNeeded - 1) flag(2, `Kp ${hour.kp.toFixed(0)}, needs about ${hour.kpNeeded.toFixed(0)}`);
    else if (hour.kp < hour.kpNeeded) flag(1, `Kp ${hour.kp.toFixed(0)}, needs about ${hour.kpNeeded.toFixed(0)}`);
  }
  if (limits.dark && !hour.isDark) flag(2, 'not dark');
  if (limits.daylight && !hour.isDay) flag(limits.daylight === 'required' ? 2 : 1, 'dark');
  return { level, reasons };
}

/**
 * Kp at which the northern lights reach overhead here. Rule of thumb: Kp 0 reaches 66 degrees of
 * magnetic latitude, and every step brings them 2 degrees further south.
 */
export function kpNeeded({ lat, lon }) {
  const rad = Math.PI / 180;
  const pole = { lat: 80.8, lon: -72.8 };
  const magnetic = Math.asin(Math.sin(lat * rad) * Math.sin(pole.lat * rad) + Math.cos(lat * rad) * Math.cos(pole.lat * rad) * Math.cos((lon - pole.lon) * rad)) / rad;
  return Math.max(0, Math.min(9, (66 - Math.abs(magnetic)) / 2));
}

/** Adds the Kp value of each hour's three-hour step, where there is one. */
export function addKp(hours, steps, point) {
  const needed = kpNeeded(point);
  return hours.map((hour) => ({ ...hour, kpNeeded: needed, kp: steps?.find((step) => hour.t >= step.t && hour.t < step.t + 3 * 3600000)?.kp ?? null }));
}

/** Longest run of good hours as {start, end} indexes (inclusive), or null. */
export function bestWindow(levels) {
  let best = null;
  let start = -1;
  levels.concat(2).forEach((level, i) => {
    if (level === 0) {
      if (start < 0) start = i;
      return;
    }
    if (start >= 0 && (!best || i - start > best.end - best.start + 1)) best = { start, end: i - 1 };
    start = -1;
  });
  return best;
}

/** One entry per calendar day: extremes, rain total and how many hours suit the activity. */
/** The extremes of some hours, and how many of them suit the activity. */
export function summarizeHours(list, limits) {
  const range = (list, key, pick) => {
    const values = list.map((hour) => hour[key]).filter(Number.isFinite);
    return values.length ? pick(...values) : null;
  };
  return {
    min: range(list, 'temp', Math.min),
    max: range(list, 'temp', Math.max),
    wind: range(list, 'wind', Math.max),
    rain: list.some((hour) => Number.isFinite(hour.rain)) ? list.reduce((sum, hour) => sum + (hour.rain || 0), 0) : null,
    good: list.filter((hour) => assessHour(hour, limits).level === 0).length,
  };
}
export const summarizeDays = (hours, limits) => Object.entries(Object.groupBy(hours, (hour) => hour.time.slice(0, 10))).map(([date, list]) => ({ date, hours: list, ...summarizeHours(list, limits) }));

export function describeLimits(limits) {
  const parts = [];
  if (limits.temp) parts.push(`${limits.temp[0]} to ${limits.temp[1]} °C`);
  if (limits.wind != null) parts.push(`wind up to ${limits.wind} m/s`);
  if (limits.gust != null) parts.push(`gusts up to ${limits.gust} m/s`);
  if (limits.wind120 != null) parts.push(`wind at 120 m up to ${limits.wind120} m/s`);
  if (limits.rain != null) parts.push(limits.rain ? `rain or snow up to ${limits.rain} mm/h` : 'no rain or snow');
  if (limits.visibility != null) parts.push(`visibility over ${limits.visibility / 1000} km`);
  if (limits.cloud != null) parts.push(`cloud up to ${limits.cloud} %`);
  if (limits.kp != null) parts.push(`Kp up to ${limits.kp}`);
  if (limits.aurora) parts.push('Kp high enough for this latitude');
  if (limits.dark) parts.push('dark');
  if (limits.daylight) parts.push(`daylight ${limits.daylight}`);
  return parts.join(', ');
}
