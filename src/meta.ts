// Progress that survives death, stored in localStorage.
export interface Meta {
  runs: number;
  bestDepth: number;
  bestLevel: number;
  totalKills: number;
  /** Runs won by defeating the Leere's warden. */
  wins?: number;
  /** Glutsplitter: currency earned in runs and spent in the camp. */
  shards: number;
  upgrades: Record<string, number>;
  unlocked: string[];
  selectedClass: string;
}

export interface UpgradeDef {
  id: string;
  name: string;
  desc: string;
  costs: number[]; // one entry per rank
}

export const UPGRADES: UpgradeDef[] = [
  { id: 'hp', name: 'Zähigkeit', desc: '+6 max. LP pro Rang', costs: [25, 50, 90, 140, 200] },
  { id: 'atk', name: 'Kraft', desc: '+1 Angriff pro Rang', costs: [30, 60, 100, 150, 220] },
  { id: 'def', name: 'Panzerung', desc: '+1 Rüstung pro Rang', costs: [50, 120, 220] },
  { id: 'potion', name: 'Vorrat', desc: '+1 Heiltrank zu Beginn pro Rang', costs: [30, 70, 140] },
  { id: 'luck', name: 'Glück', desc: 'Seltene und epische Beute wird häufiger', costs: [40, 90, 180] },
  { id: 'greed', name: 'Glutsammler', desc: '+20 % Glutsplitter pro Rang', costs: [40, 100, 200] },
];

export interface ClassDef {
  id: string;
  name: string;
  desc: string;
  sprite: string;
  cost: number;
  hp: number;
  atk: number; // before the starting weapon
  def: number;
  abilities: string;
}

export const CLASSES: ClassDef[] = [
  {
    id: 'glutklinge', name: 'Glutklinge', sprite: 'player', cost: 0, hp: 40, atk: 4, def: 1,
    desc: 'Ausgewogener Nahkampf mit Feuer. Stürmt auf Gegner zu und setzt sie in Brand.',
    abilities: 'Talente: Klingenkunst · Glut · Überleben',
  },
  {
    id: 'funkenweber', name: 'Funkenweber', sprite: 'mage', cost: 150, hp: 30, atk: 3, def: 0,
    desc: 'Zerbrechlicher Fernkämpfer. Schießt alle zwei Runden Glutbolzen und teleportiert sich aus Gefahr.',
    abilities: 'Talente: Pyromantie · Arkanes · Überleben',
  },
  {
    id: 'aschenwaechter', name: 'Aschenwächter', sprite: 'tank', cost: 300, hp: 55, atk: 3, def: 2,
    desc: 'Schwer gepanzert. Betäubt Gegner mit dem Schild und hält viel aus.',
    abilities: 'Talente: Schildkunst · Erdkraft · Überleben',
  },
];

const KEY = 'ember-hollow-meta-v1';

function defaults(): Meta {
  return {
    runs: 0, bestDepth: 1, bestLevel: 1, totalKills: 0,
    shards: 0, upgrades: {}, unlocked: ['glutklinge'], selectedClass: 'glutklinge',
  };
}

export function loadMeta(): Meta {
  const base = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const m = { ...base, ...JSON.parse(raw) } as Meta;
      if (!m.unlocked.includes('glutklinge')) m.unlocked.push('glutklinge');
      if (!m.unlocked.includes(m.selectedClass)) m.selectedClass = 'glutklinge';
      return m;
    }
  } catch {
    // ignore corrupt or unavailable storage
  }
  return base;
}

/** Wipe all permanent progress (camp upgrades, classes, shards, records). */
export function resetMeta(m: Meta) {
  Object.assign(m, defaults());
  saveMeta(m);
}

export function saveMeta(m: Meta) {
  try {
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    // storage may be disabled (private mode); progress is then per-session only
  }
}

export const rank = (m: Meta, id: string) => m.upgrades[id] ?? 0;

/** Cost of the next rank, or null when maxed. */
export function nextCost(m: Meta, u: UpgradeDef) {
  const r = rank(m, u.id);
  return r < u.costs.length ? u.costs[r] : null;
}

export function buyUpgrade(m: Meta, id: string) {
  const u = UPGRADES.find((x) => x.id === id);
  if (!u) return false;
  const cost = nextCost(m, u);
  if (cost === null || m.shards < cost) return false;
  m.shards -= cost;
  m.upgrades[id] = rank(m, id) + 1;
  saveMeta(m);
  return true;
}

/** Unlock (if needed and affordable) and select a class. */
export function chooseClass(m: Meta, id: string) {
  const c = CLASSES.find((x) => x.id === id);
  if (!c) return false;
  if (!m.unlocked.includes(id)) {
    if (m.shards < c.cost) return false;
    m.shards -= c.cost;
    m.unlocked.push(id);
  }
  m.selectedClass = id;
  saveMeta(m);
  return true;
}
