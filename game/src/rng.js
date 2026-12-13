// Deterministic seeded random numbers (mulberry32).
// Battles, skirmish spawns and tests all draw from one seeded stream so a
// seed always replays the same fight.

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Integer in [min, max], both ends included.
export function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

// Pick one element; returns undefined for an empty list.
export function pick(rng, list) {
  if (!list.length) return undefined;
  return list[Math.floor(rng() * list.length)];
}

// In-place Fisher-Yates shuffle driven by the seeded stream.
export function shuffle(rng, list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
