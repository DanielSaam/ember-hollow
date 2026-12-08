import * as ROT from 'rot-js';

export type Slot = 'weapon' | 'armor' | 'helm' | 'amulet';
export type StatKey = 'atk' | 'def' | 'hp' | 'crit' | 'leech' | 'burn';
export type Stats = Partial<Record<StatKey, number>>;

export interface Item {
  id: number;
  slot: Slot;
  name: string;
  /** Base item name, e.g. "Kettenhemd" (decides how it looks on the player). */
  base?: string;
  rarity: number; // 0 Gewöhnlich, 1 Magisch, 2 Selten, 3 Episch
  stats: Stats;
}

export const SLOT_LABEL: Record<Slot, string> = { weapon: 'Waffe', armor: 'Rüstung', helm: 'Helm', amulet: 'Amulett' };
export const SLOT_ORDER: Slot[] = ['weapon', 'helm', 'armor', 'amulet'];

export const RARITY = [
  { name: 'Gewöhnlich', color: '#cfc6b8' },
  { name: 'Magisch', color: '#5dade2' },
  { name: 'Selten', color: '#f6d55c' },
  { name: 'Episch', color: '#c084fc' },
];

const STAT_INFO: Record<StatKey, { short: string; long: string; pct: boolean }> = {
  atk: { short: 'ANG', long: 'Angriff', pct: false },
  def: { short: 'RÜS', long: 'Rüstung', pct: false },
  hp: { short: 'LP', long: 'Max. LP', pct: false },
  crit: { short: 'Krit', long: 'Krit-Chance', pct: true },
  leech: { short: 'Raub', long: 'Lebensraub', pct: true },
  burn: { short: 'Brand', long: 'Entzündungschance', pct: true },
};

export function formatStat(k: StatKey, v: number, long = false) {
  const info = STAT_INFO[k];
  const sign = v >= 0 ? '+' : '−';
  return `${sign}${Math.abs(v)}${info.pct ? ' %' : ''} ${long ? info.long : info.short}`;
}

export function formatStats(s: Stats, long = false) {
  return (Object.keys(s) as StatKey[]).map((k) => formatStat(k, s[k]!, long));
}

interface Base {
  name: string;
  slot: Slot;
  minDepth: number;
  stats: Stats;
}

const BASES: Base[] = [
  { name: 'Kurzschwert', slot: 'weapon', minDepth: 1, stats: { atk: 2 } },
  { name: 'Glutsäbel', slot: 'weapon', minDepth: 2, stats: { atk: 3 } },
  { name: 'Streitkolben', slot: 'weapon', minDepth: 3, stats: { atk: 4 } },
  { name: 'Aschenklinge', slot: 'weapon', minDepth: 5, stats: { atk: 5, crit: 5 } },
  { name: 'Lederwams', slot: 'armor', minDepth: 1, stats: { def: 1 } },
  { name: 'Kettenhemd', slot: 'armor', minDepth: 2, stats: { def: 2 } },
  { name: 'Schuppenpanzer', slot: 'armor', minDepth: 4, stats: { def: 3, hp: 5 } },
  { name: 'Glutplatte', slot: 'armor', minDepth: 6, stats: { def: 4, hp: 10 } },
  { name: 'Lederkappe', slot: 'helm', minDepth: 1, stats: { def: 1 } },
  { name: 'Eisenhelm', slot: 'helm', minDepth: 2, stats: { def: 1, hp: 4 } },
  { name: 'Hörnerhelm', slot: 'helm', minDepth: 4, stats: { def: 2, hp: 6 } },
  { name: 'Glutkrone', slot: 'helm', minDepth: 6, stats: { def: 2, crit: 6 } },
  { name: 'Knochenamulett', slot: 'amulet', minDepth: 1, stats: {} },
  { name: 'Glutanhänger', slot: 'amulet', minDepth: 3, stats: { burn: 5 } },
];

interface AffixDef {
  stat: StatKey;
  suffix: string;
  roll: (d: number) => number;
  slots: Slot[];
}

const r = (a: number, b: number) => ROT.RNG.getUniformInt(Math.round(a), Math.round(b));

const AFFIXES: AffixDef[] = [
  { stat: 'atk', suffix: 'der Wut', roll: (d) => r(1 + d / 3, 2 + d / 2), slots: ['weapon', 'amulet'] },
  { stat: 'def', suffix: 'des Steins', roll: (d) => r(1, 1 + d / 3), slots: ['armor', 'helm', 'amulet'] },
  { stat: 'hp', suffix: 'des Bären', roll: (d) => r(4 + 2 * d, 8 + 4 * d), slots: ['armor', 'helm', 'amulet', 'weapon'] },
  { stat: 'crit', suffix: 'der Präzision', roll: (d) => r(3, 6 + d), slots: ['weapon', 'helm', 'amulet'] },
  { stat: 'leech', suffix: 'des Vampirs', roll: (d) => r(4, 8 + d), slots: ['weapon', 'amulet'] },
  { stat: 'burn', suffix: 'der Glut', roll: (d) => r(10, 15 + 3 * d), slots: ['weapon', 'amulet', 'armor'] },
];

const EPIC_TITLES = ['Varns', 'Aschkönigs', 'Glutmutter', 'Ewige', 'Verlorene'];

let nextId = 1;

function rollRarity(depth: number, minRarity: number, luck: number) {
  const weights: Record<string, number> = {
    0: Math.max(10, 50 - luck * 10),
    1: 35,
    2: 10 + depth * 2 + luck * 5,
    3: 2 + depth + luck * 3,
  };
  for (let i = 0; i < minRarity; i++) delete weights[i];
  return Number(ROT.RNG.getWeightedValue(weights));
}

export function makeItem(base: Base, rarity: number, depth: number): Item {
  const stats: Stats = {};
  // Higher-tier bases found deeper get a small flat bonus to their main stat.
  for (const [k, v] of Object.entries(base.stats) as [StatKey, number][]) stats[k] = v;
  if (stats.atk) stats.atk += Math.floor((depth - base.minDepth) / 3);
  if (stats.def) stats.def += Math.floor((depth - base.minDepth) / 4);

  const affixCount = base.slot === 'amulet' ? Math.max(1, rarity) : rarity;
  const pool = AFFIXES.filter((a) => a.slots.includes(base.slot));
  const chosen: AffixDef[] = [];
  while (chosen.length < affixCount && chosen.length < pool.length) {
    const a = ROT.RNG.getItem(pool)!;
    if (chosen.includes(a)) continue;
    chosen.push(a);
    // Epic items roll their affixes stronger.
    const v = Math.round(a.roll(depth) * (rarity === 3 ? 1.3 : 1));
    stats[a.stat] = (stats[a.stat] ?? 0) + v;
  }

  let name = base.name;
  if (chosen.length) name += ' ' + chosen[0].suffix;
  if (rarity === 3) name = `${ROT.RNG.getItem(EPIC_TITLES)} ${name}`;
  return { id: nextId++, slot: base.slot, name, base: base.name, rarity, stats };
}

/** A random item appropriate for this depth. */
export function randomItem(depth: number, minRarity = 0, luck = 0): Item {
  const bases = BASES.filter((b) => b.minDepth <= depth);
  // Prefer the newest bases a bit so deeper floors feel rewarding.
  const weights: Record<string, number> = {};
  bases.forEach((b, i) => (weights[i] = 1 + Math.max(0, 3 - (depth - b.minDepth))));
  const base = bases[Number(ROT.RNG.getWeightedValue(weights))];
  return makeItem(base, rollRarity(depth, minRarity, luck), depth);
}

export function starterWeapon(): Item {
  return makeItem(BASES[0], 0, 1);
}

export function sumStats(items: (Item | null)[]): Required<Stats> {
  const total: Required<Stats> = { atk: 0, def: 0, hp: 0, crit: 0, leech: 0, burn: 0 };
  for (const it of items) {
    if (!it) continue;
    for (const [k, v] of Object.entries(it.stats) as [StatKey, number][]) total[k] += v;
  }
  return total;
}

/** Stat differences if `item` replaced `current` (for tooltips). */
export function diffStats(item: Item, current: Item | null): Stats {
  const out: Stats = {};
  const keys = new Set<StatKey>([
    ...(Object.keys(item.stats) as StatKey[]),
    ...(current ? (Object.keys(current.stats) as StatKey[]) : []),
  ]);
  for (const k of keys) {
    const d = (item.stats[k] ?? 0) - (current?.stats[k] ?? 0);
    if (d) out[k] = d;
  }
  return out;
}

/** Base name of an item (older saved items only have the full name). */
export function baseOf(item: Item | null | undefined) {
  if (!item) return undefined;
  return item.base ?? BASES.find((b) => item.name.includes(b.name))?.name;
}
