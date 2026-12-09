import * as ROT from 'rot-js';

export type Slot = 'weapon' | 'armor' | 'helm' | 'gloves' | 'boots' | 'amulet' | 'ring';
/** Where an item is worn. Rings fit into either of two ring slots. */
export type EquipSlot = Exclude<Slot, 'ring'> | 'ring1' | 'ring2';
export type StatKey = 'atk' | 'def' | 'hp' | 'crit' | 'leech' | 'burn' | 'dodge' | 'regen' | 'thorns';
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

export const SLOT_LABEL: Record<Slot | EquipSlot, string> = {
  weapon: 'Waffe', armor: 'Rüstung', helm: 'Helm', gloves: 'Hände', boots: 'Füße', amulet: 'Amulett',
  ring: 'Ring', ring1: 'Ring', ring2: 'Ring',
};
export const SLOT_ORDER: EquipSlot[] = ['weapon', 'helm', 'armor', 'gloves', 'boots', 'amulet', 'ring1', 'ring2'];
export const emptyEquipment = (): Record<EquipSlot, Item | null> => ({
  weapon: null, helm: null, armor: null, gloves: null, boots: null, amulet: null, ring1: null, ring2: null,
});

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
  dodge: { short: 'Ausw.', long: 'Ausweichen', pct: true },
  regen: { short: 'Reg.', long: 'Regeneration (LP alle 3 Züge)', pct: false },
  thorns: { short: 'Dorn', long: 'Dornen (Schaden an Angreifern)', pct: false },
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
  // Waffen
  { name: 'Kurzschwert', slot: 'weapon', minDepth: 1, stats: { atk: 2 } },
  { name: 'Dolch', slot: 'weapon', minDepth: 1, stats: { atk: 1, crit: 6 } },
  { name: 'Handbeil', slot: 'weapon', minDepth: 2, stats: { atk: 3 } },
  { name: 'Glutsäbel', slot: 'weapon', minDepth: 2, stats: { atk: 3, burn: 4 } },
  { name: 'Speer', slot: 'weapon', minDepth: 3, stats: { atk: 3, def: 1 } },
  { name: 'Streitkolben', slot: 'weapon', minDepth: 3, stats: { atk: 4 } },
  { name: 'Aschenklinge', slot: 'weapon', minDepth: 5, stats: { atk: 5, crit: 5 } },
  { name: 'Kriegshammer', slot: 'weapon', minDepth: 5, stats: { atk: 7, crit: -4 } },
  { name: 'Moorsense', slot: 'weapon', minDepth: 6, stats: { atk: 6, leech: 4 } },
  { name: 'Glutzweihänder', slot: 'weapon', minDepth: 8, stats: { atk: 8 } },
  { name: 'Leerenklinge', slot: 'weapon', minDepth: 10, stats: { atk: 7, crit: 10 } },
  // Rüstungen
  { name: 'Lederwams', slot: 'armor', minDepth: 1, stats: { def: 1 } },
  { name: 'Gambeson', slot: 'armor', minDepth: 1, stats: { hp: 6 } },
  { name: 'Kettenhemd', slot: 'armor', minDepth: 2, stats: { def: 2 } },
  { name: 'Schuppenpanzer', slot: 'armor', minDepth: 4, stats: { def: 3, hp: 5 } },
  { name: 'Moorgewand', slot: 'armor', minDepth: 4, stats: { def: 1, hp: 8, dodge: 4 } },
  { name: 'Glutplatte', slot: 'armor', minDepth: 6, stats: { def: 4, hp: 10 } },
  { name: 'Knochenharnisch', slot: 'armor', minDepth: 8, stats: { def: 5, thorns: 2 } },
  { name: 'Leerenpanzer', slot: 'armor', minDepth: 10, stats: { def: 6, hp: 15 } },
  // Helme
  { name: 'Lederkappe', slot: 'helm', minDepth: 1, stats: { def: 1 } },
  { name: 'Kapuze', slot: 'helm', minDepth: 1, stats: { crit: 3 } },
  { name: 'Eisenhelm', slot: 'helm', minDepth: 2, stats: { def: 1, hp: 4 } },
  { name: 'Hörnerhelm', slot: 'helm', minDepth: 4, stats: { def: 2, hp: 6 } },
  { name: 'Schädelmaske', slot: 'helm', minDepth: 5, stats: { def: 1, leech: 4 } },
  { name: 'Glutkrone', slot: 'helm', minDepth: 6, stats: { def: 2, crit: 6 } },
  { name: 'Leerenhaube', slot: 'helm', minDepth: 10, stats: { def: 3, hp: 10, crit: 4 } },
  // Handschuhe
  { name: 'Lederhandschuhe', slot: 'gloves', minDepth: 1, stats: { def: 1 } },
  { name: 'Fingerlinge', slot: 'gloves', minDepth: 1, stats: { crit: 3 } },
  { name: 'Kettenhandschuhe', slot: 'gloves', minDepth: 3, stats: { def: 1, atk: 1 } },
  { name: 'Panzerfäuste', slot: 'gloves', minDepth: 5, stats: { def: 2, atk: 1 } },
  { name: 'Glutgriffe', slot: 'gloves', minDepth: 7, stats: { atk: 2, burn: 6 } },
  { name: 'Leerengriffe', slot: 'gloves', minDepth: 10, stats: { atk: 3, crit: 5 } },
  // Stiefel
  { name: 'Sandalen', slot: 'boots', minDepth: 1, stats: { dodge: 3 } },
  { name: 'Lederstiefel', slot: 'boots', minDepth: 1, stats: { def: 1 } },
  { name: 'Wanderstiefel', slot: 'boots', minDepth: 2, stats: { hp: 6 } },
  { name: 'Eisenstiefel', slot: 'boots', minDepth: 4, stats: { def: 2 } },
  { name: 'Schattenschritte', slot: 'boots', minDepth: 6, stats: { dodge: 7 } },
  { name: 'Glutsohlen', slot: 'boots', minDepth: 8, stats: { def: 2, hp: 10 } },
  // Ringe
  { name: 'Kupferring', slot: 'ring', minDepth: 1, stats: {} },
  { name: 'Silberring', slot: 'ring', minDepth: 2, stats: { crit: 2 } },
  { name: 'Blutring', slot: 'ring', minDepth: 3, stats: { leech: 3 } },
  { name: 'Glutring', slot: 'ring', minDepth: 4, stats: { burn: 5 } },
  { name: 'Dornenring', slot: 'ring', minDepth: 5, stats: { thorns: 2 } },
  { name: 'Mondsteinring', slot: 'ring', minDepth: 6, stats: { regen: 1 } },
  { name: 'Leerenring', slot: 'ring', minDepth: 9, stats: { atk: 2, crit: 3 } },
  // Amulette
  { name: 'Knochenamulett', slot: 'amulet', minDepth: 1, stats: {} },
  { name: 'Glutanhänger', slot: 'amulet', minDepth: 3, stats: { burn: 5 } },
  { name: 'Moortalisman', slot: 'amulet', minDepth: 4, stats: { regen: 1 } },
  { name: 'Schädelkette', slot: 'amulet', minDepth: 7, stats: { atk: 2, thorns: 1 } },
  { name: 'Leerenauge', slot: 'amulet', minDepth: 10, stats: { crit: 5, dodge: 4 } },
];

interface AffixDef {
  stat: StatKey;
  suffix: string;
  roll: (d: number) => number;
  slots: Slot[];
}

const r = (a: number, b: number) => ROT.RNG.getUniformInt(Math.round(a), Math.round(b));

const AFFIXES: AffixDef[] = [
  { stat: 'atk', suffix: 'der Wut', roll: (d) => r(1 + d / 3, 2 + d / 2), slots: ['weapon', 'amulet', 'gloves', 'ring'] },
  { stat: 'def', suffix: 'des Steins', roll: (d) => r(1, 1 + d / 3), slots: ['armor', 'helm', 'amulet', 'gloves', 'boots', 'ring'] },
  { stat: 'hp', suffix: 'des Bären', roll: (d) => r(4 + 2 * d, 8 + 4 * d), slots: ['armor', 'helm', 'amulet', 'weapon', 'boots', 'gloves', 'ring'] },
  { stat: 'crit', suffix: 'der Präzision', roll: (d) => r(3, 6 + d), slots: ['weapon', 'helm', 'amulet', 'gloves', 'ring'] },
  { stat: 'leech', suffix: 'des Vampirs', roll: (d) => r(4, 8 + d), slots: ['weapon', 'amulet', 'ring', 'gloves'] },
  { stat: 'burn', suffix: 'der Glut', roll: (d) => r(10, 15 + 3 * d), slots: ['weapon', 'amulet', 'armor', 'gloves', 'ring'] },
  { stat: 'dodge', suffix: 'des Schattens', roll: (d) => r(3, 5 + d / 2), slots: ['boots', 'armor', 'amulet', 'ring', 'gloves'] },
  { stat: 'regen', suffix: 'der Erneuerung', roll: (d) => r(1, 1 + d / 6), slots: ['armor', 'helm', 'amulet', 'ring', 'boots'] },
  { stat: 'thorns', suffix: 'der Dornen', roll: (d) => r(1 + d / 5, 2 + d / 3), slots: ['armor', 'helm', 'gloves', 'boots', 'ring'] },
];

const EPIC_TITLES = ['Varns', 'Aschkönigs', 'Glutmutter', 'Ewige', 'Verlorene', 'Moorhexen', 'Leerenwächters', 'Vergessene', 'Uralte'];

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

  const affixCount = base.slot === 'amulet' || base.slot === 'ring' ? Math.max(1, rarity) : rarity;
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
  const total: Required<Stats> = { atk: 0, def: 0, hp: 0, crit: 0, leech: 0, burn: 0, dodge: 0, regen: 0, thorns: 0 };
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
/** Rough worth of an item, used to pick which ring a new ring replaces. */
export function itemScore(item: Item | null) {
  if (!item) return -1;
  const w: Record<StatKey, number> = { atk: 3, def: 3, hp: 0.4, crit: 0.8, leech: 1, burn: 0.3, dodge: 1, regen: 4, thorns: 1.5 };
  return (Object.entries(item.stats) as [StatKey, number][]).reduce((a, [k, v]) => a + w[k] * v, 0);
}

export function baseOf(item: Item | null | undefined) {
  if (!item) return undefined;
  return item.base ?? BASES.find((b) => item.name.includes(b.name))?.name;
}
