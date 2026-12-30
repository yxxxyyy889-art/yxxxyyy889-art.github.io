// Keeps the room of a section while its answers are on their way, so that what stands below does not jump down when they come.
// The room is what the section took on the last visit, or on a first one what it usually takes.

const TYPICAL = { hazards: 290, now: 400, roadsnow: 330, newsnow: 390, flying: 530, nearby: 440 }; // px
/** Nobody looks at an empty space for longer than this. */
export const HOLD_MS = 8000;

/** saved: {section: px}; keep(saved) stores it. */
export function createHolds(saved, keep) {
  const since = new Map();
  const seen = new Set(); // one height for each visit: later ones depend on what somebody opened
  return {
    /** px to keep free for a section at this moment. */
    room(key, loading, now = Date.now()) {
      if (!loading) { since.delete(key); return 0; }
      if (!since.has(key)) since.set(key, now);
      return now - since.get(key) < HOLD_MS ? saved[key] ?? TYPICAL[key] ?? 0 : 0;
    },
    /** All answers are there, and this is how high it became. */
    settled(key, height) {
      if (!height || seen.has(key)) return;
      seen.add(key);
      if (Math.abs(height - (saved[key] || 0)) < 5) return;
      saved = { ...saved, [key]: Math.round(height) };
      keep(saved);
    },
  };
}

/** Whether a section still waits. states: those of its sources. One that is never asked here does not count, unless none was asked yet. */
export const isWaiting = (states) => states.includes('loading') || (states.length > 0 && states.every((state) => state === 'idle'));
