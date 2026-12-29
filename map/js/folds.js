// Which sections are folded away. Quiet ones say all there is to say in their heading, and open by themselves when there is more.

/** Folded until somebody opens them: needed now and then, not on every visit. */
const SELDOM = ['daily', 'charging', 'elsewhere', 'offline', 'data', 'about'];
/** Folded as long as their heading says it all. */
const QUIET = ['extras', 'residents', 'accidents', 'risks', 'past', 'boating', 'heritage', 'events', 'sports', 'rescue', 'power', 'garages', 'rentals', 'lightning', 'radiation', 'quakes', 'sun', 'air', 'measured', 'lakes', 'sea', 'transit', 'traffic', 'flow', 'roadcond', 'maintenance'];

/** The heading of a section where the answer is all there is to it. */
export const calm = (text) => ({ calm: text });

/** saved: {closed, opened}, what somebody chose on earlier visits. keep(saved) stores it. */
export function createFolds(saved, keep) {
  const closed = new Set(saved.closed);
  const opened = new Set(saved.opened);
  const asked = new Set(); // opened by a link or the search, for this visit
  const resting = new Set(QUIET);
  const byItself = (key) => SELDOM.includes(key) || resting.has(key);
  const isFolded = (key) => !asked.has(key) && (closed.has(key) || (!opened.has(key) && byItself(key)));
  return {
    isFolded,
    /** Somebody pressed the heading. What a section does by itself is no choice worth keeping. */
    turn(key) {
      const on = !isFolded(key);
      asked.delete(key);
      (on ? opened : closed).delete(key);
      if (on !== byItself(key)) (on ? closed : opened).add(key);
      keep({ closed: [...closed], opened: [...opened] });
    },
    open: (key) => { asked.add(key); },
    /**
     * A section has something new to say; gives the text for its heading. It opens when that is worth a look, or when it
     * could not be read. It never folds by itself, as somebody may be reading it.
     */
    say(key, label, failed) {
      if (!QUIET.includes(key)) return label;
      if (failed) { resting.delete(key); return 'did not load'; }
      if (label.calm !== undefined) return label.calm;
      if (label) resting.delete(key);
      return label || 'loading…';
    },
  };
}
