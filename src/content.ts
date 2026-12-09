// Bestiary, biomes, elite affixes and shrine blessings.

export type Trait =
  | 'poison' // melee/ranged hits poison the player
  | 'fast' // acts twice per turn
  | 'summoner' // calls allies every few turns
  | 'explode' // bursts into flame on death
  | 'blink' // teleports next to the player
  | 'stealth' // only visible up close
  | 'aura' // burns adjacent player every turn
  | 'fireImmune'; // walks through lava, ignores burning

export interface MonsterDef {
  key: string;
  name: string;
  sprite: string;
  hp: number;
  atk: number;
  def: number;
  xp: number;
  ai: 'melee' | 'ranged';
  range?: number;
  traits?: Trait[];
  summon?: string;
  minDepth?: number;
  /** Bosses: the depth their stats are balanced for. */
  baseDepth?: number;
}

export const MONSTERS: Record<string, MonsterDef> = {
  rat: { key: 'rat', name: 'Aschenratte', sprite: 'rat', hp: 6, atk: 3, def: 0, xp: 2, ai: 'melee' },
  skeleton: { key: 'skeleton', name: 'Knochenwicht', sprite: 'skeleton', hp: 12, atk: 5, def: 1, xp: 5, ai: 'melee' },
  cultist: { key: 'cultist', name: 'Glutkultist', sprite: 'cultist', hp: 9, atk: 4, def: 0, xp: 6, ai: 'ranged', range: 5, minDepth: 2 },
  shieldbearer: { key: 'shieldbearer', name: 'Schildwacht', sprite: 'shieldbearer', hp: 16, atk: 4, def: 4, xp: 8, ai: 'melee', minDepth: 2 },
  brute: { key: 'brute', name: 'Moorschläger', sprite: 'brute', hp: 24, atk: 7, def: 2, xp: 12, ai: 'melee' },
  spider: { key: 'spider', name: 'Moorspinne', sprite: 'spider', hp: 10, atk: 4, def: 0, xp: 6, ai: 'melee', traits: ['poison'] },
  wisp: { key: 'wisp', name: 'Irrlicht', sprite: 'wisp', hp: 6, atk: 3, def: 0, xp: 5, ai: 'melee', traits: ['fast'] },
  necromancer: { key: 'necromancer', name: 'Knochenrufer', sprite: 'necromancer', hp: 14, atk: 4, def: 1, xp: 14, ai: 'ranged', range: 5, traits: ['summoner'], summon: 'skeleton' },
  emberling: { key: 'emberling', name: 'Glutling', sprite: 'emberling', hp: 8, atk: 4, def: 0, xp: 6, ai: 'melee', traits: ['explode', 'fireImmune'] },
  slag: { key: 'slag', name: 'Schlackenknecht', sprite: 'slag', hp: 30, atk: 7, def: 3, xp: 14, ai: 'melee', traits: ['fireImmune'] },
  shade: { key: 'shade', name: 'Schattenwandler', sprite: 'shade', hp: 14, atk: 7, def: 1, xp: 12, ai: 'melee', traits: ['blink', 'stealth'] },
  voidcaster: { key: 'voidcaster', name: 'Leerenseher', sprite: 'voidcaster', hp: 12, atk: 6, def: 1, xp: 12, ai: 'ranged', range: 6 },
  wolf: { key: 'wolf', name: 'Aschenwolf', sprite: 'wolf', hp: 9, atk: 4, def: 0, xp: 4, ai: 'melee' },
  bandit: { key: 'bandit', name: 'Wegelagerer', sprite: 'bandit', hp: 13, atk: 5, def: 1, xp: 6, ai: 'melee' },
  // Bosses
  boss: { key: 'boss', name: 'Aschenkoloss', sprite: 'boss', hp: 60, atk: 8, def: 2, xp: 60, ai: 'melee', baseDepth: 3 },
  witch: { key: 'witch', name: 'Moorhexe', sprite: 'witch', hp: 80, atk: 10, def: 2, xp: 90, ai: 'ranged', range: 6, traits: ['poison', 'summoner'], summon: 'wisp', baseDepth: 6 },
  emberlord: { key: 'emberlord', name: 'Glutfürst', sprite: 'emberlord', hp: 120, atk: 13, def: 4, xp: 130, ai: 'melee', traits: ['aura', 'summoner', 'fireImmune'], summon: 'emberling', baseDepth: 9 },
  warden: { key: 'warden', name: 'Leerenwächter', sprite: 'warden', hp: 150, atk: 15, def: 4, xp: 180, ai: 'ranged', range: 6, traits: ['blink'], baseDepth: 12 },
};

export type Layout = 'digger' | 'cave' | 'uniform';
export type Hazard = 'swamp' | 'lava' | null;

export interface Biome {
  id: string;
  name: string;
  intro: string;
  layout: Layout;
  hazard: Hazard;
  pool: Record<string, number>; // monster key -> weight
  boss: string;
  color: string;
}

export const BIOMES: Biome[] = [
  {
    id: 'keller', name: 'Aschenkeller', layout: 'digger', hazard: null, boss: 'boss', color: '#cfc6b8',
    intro: 'Staub und alte Knochen. Irgendwo tief unten glimmt es.',
    pool: { rat: 6, skeleton: 4, cultist: 3, shieldbearer: 2 },
  },
  {
    id: 'moor', name: 'Moorgrotten', layout: 'cave', hazard: 'swamp', boss: 'witch', color: '#7fbf6a',
    intro: 'Feuchte Höhlen. Giftiger Sumpf blubbert zwischen den Felsen.',
    pool: { spider: 5, wisp: 4, brute: 3, necromancer: 2, rat: 2 },
  },
  {
    id: 'schmiede', name: 'Glutschmiede', layout: 'digger', hazard: 'lava', boss: 'emberlord', color: '#ff8a4a',
    intro: 'Hitze schlägt dir entgegen. Lava fließt durch die alten Hallen.',
    pool: { emberling: 5, slag: 3, cultist: 3, shieldbearer: 2, necromancer: 2 },
  },
  {
    id: 'leere', name: 'Die Leere', layout: 'uniform', hazard: null, boss: 'warden', color: '#b39ddb',
    intro: 'Kein Laut. Die Schatten scheinen dich zu beobachten.',
    pool: { shade: 4, voidcaster: 3, skeleton: 2, wisp: 2, emberling: 2, brute: 2 },
  },
];

export const FLOORS_PER_BIOME = 3;

export function biomeFor(depth: number) {
  return BIOMES[Math.floor((depth - 1) / FLOORS_PER_BIOME) % BIOMES.length];
}

export function isBossDepth(depth: number) {
  return depth % FLOORS_PER_BIOME === 0;
}

export interface EliteDef {
  id: string;
  suffix: string;
  color: string;
}

export const ELITES: EliteDef[] = [
  { id: 'wut', suffix: 'der Wut', color: '#ff6b5b' },
  { id: 'stein', suffix: 'des Steins', color: '#9aa4b0' },
  { id: 'blut', suffix: 'des Blutes', color: '#c0392b' },
  { id: 'glut', suffix: 'der Glut', color: '#e67e22' },
  { id: 'hast', suffix: 'der Hast', color: '#5dade2' },
];

export interface Blessings {
  atk: number;
  def: number;
  hp: number;
  crit: number;
  leech: number;
  ignite: number;
  cdr: number;
}

export const NO_BLESSINGS: Blessings = { atk: 0, def: 0, hp: 0, crit: 0, leech: 0, ignite: 0, cdr: 0 };

export interface BlessingDef {
  id: string;
  name: string;
  desc: string;
  apply: (b: Blessings) => void;
  /** Extra one-off effect handled by the game (heal, potions). */
  extra?: 'heal' | 'potions';
}

export const BLESSINGS: BlessingDef[] = [
  { id: 'kraft', name: 'Segen der Kraft', desc: '+2 Angriff', apply: (b) => (b.atk += 2) },
  { id: 'leben', name: 'Segen des Lebens', desc: '+12 max. LP und volle Heilung', apply: (b) => (b.hp += 12), extra: 'heal' },
  { id: 'klinge', name: 'Segen der Klinge', desc: '+6 % Krit-Chance', apply: (b) => (b.crit += 6) },
  { id: 'blut', name: 'Segen des Blutes', desc: '+6 % Lebensraub', apply: (b) => (b.leech += 6) },
  { id: 'eile', name: 'Segen der Eile', desc: 'Alle Abklingzeiten −1 Runde', apply: (b) => (b.cdr += 1) },
  { id: 'vorrat', name: 'Segen der Vorräte', desc: '+2 Heiltränke', apply: () => {}, extra: 'potions' },
  { id: 'asche', name: 'Segen der Asche', desc: '+1 Rüstung, +10 % Entzündung', apply: (b) => ((b.def += 1), (b.ignite += 10)) },
  { id: 'pakt', name: 'Blutpakt', desc: '+4 Angriff, aber −10 max. LP', apply: (b) => ((b.atk += 4), (b.hp -= 10)) },
];
