// Progress that survives death, stored in localStorage.
export interface Meta {
  runs: number;
  bestDepth: number;
  bestLevel: number;
  totalKills: number;
}

const KEY = 'ember-hollow-meta-v1';

export function loadMeta(): Meta {
  const base: Meta = { runs: 0, bestDepth: 1, bestLevel: 1, totalKills: 0 };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...base, ...JSON.parse(raw) };
  } catch {
    // ignore corrupt or unavailable storage
  }
  return base;
}

export function saveMeta(m: Meta) {
  try {
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    // storage may be disabled (private mode); progress is then per-session only
  }
}
