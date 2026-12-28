// Finds the page's own features by name: sections, layers, map modes, activities.

const plain = (words) => String(words).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

/** Lower is better: whole name, start of the name, start of a word in it, start of a keyword, inside the name. */
function rank(query, { label, words = '' }) {
  const name = plain(label);
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  const starts = (text) => text.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(query));
  if (starts(name) || name.includes(` ${query}`)) return 2;
  if (plain(words).includes(` ${query}`) || starts(plain(words))) return 3;
  return query.length > 2 && name.includes(query) ? 4 : Infinity;
}

/** The best matches, in the order given when they are equally good. */
export function findFeatures(text, items, limit = 6) {
  const query = plain(text).trim();
  if (query.length < 2) return [];
  return items.map((item, i) => ({ item, i, rank: rank(query, item) })).filter((m) => m.rank < Infinity)
    .sort((a, b) => a.rank - b.rank || a.i - b.i).slice(0, limit).map((m) => m.item);
}
