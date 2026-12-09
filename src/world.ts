// The overworld around the town of Varn: dungeon sites, terrain generation,
// quests and the merchant's prices.
import * as ROT from 'rot-js';
import { BIOMES, type Biome } from './content';
import { itemScore, type Item } from './loot';

export const WORLD_W = 60;
export const WORLD_H = 40;

/** Overworld tile codes (shared with the dungeon tile enum in game.ts). */
export const W = {
  Grass: 7,
  Tree: 8,
  Water: 9,
  Mountain: 10,
  Road: 11,
  Town: 12,
  Entrance: 13,
} as const;

export interface SiteDef {
  id: string;
  name: string;
  kind: 'main' | 'side';
  floors: number;
  biome: Biome;
  /** Short text for the world map and quests. */
  blurb: string;
}

const B = (id: string) => BIOMES.find((b) => b.id === id)!;

export const SITES: SiteDef[] = [
  { id: 'keller', name: 'Aschenkeller', kind: 'main', floors: 3, biome: B('keller'), blurb: 'Gewölbe unter der alten Glutmine.' },
  { id: 'moor', name: 'Moorgrotten', kind: 'main', floors: 3, biome: B('moor'), blurb: 'Giftige Höhlen im Sumpf.' },
  { id: 'schmiede', name: 'Glutschmiede', kind: 'main', floors: 3, biome: B('schmiede'), blurb: 'Verlassene Hallen voller Lava.' },
  { id: 'leere', name: 'Die Leere', kind: 'main', floors: 3, biome: B('leere'), blurb: 'Öffnet sich erst, wenn die drei Wächter gefallen sind.' },
  {
    id: 'krypta', name: 'Vergessene Krypta', kind: 'side', floors: 1, blurb: 'Eine kleine Gruft mit einem Schatz.',
    biome: {
      id: 'keller', name: 'Vergessene Krypta', layout: 'uniform', hazard: null, boss: 'necromancer', color: '#cfc6b8',
      intro: 'Kalte Luft und das Klappern alter Knochen.', pool: { skeleton: 5, necromancer: 2, shade: 1, rat: 2 },
    },
  },
  {
    id: 'raeuber', name: 'Räuberhöhle', kind: 'side', floors: 1, blurb: 'Hier verstecken Banditen ihre Beute.',
    biome: {
      id: 'schmiede', name: 'Räuberhöhle', layout: 'cave', hazard: null, boss: 'brute', color: '#e6b35c',
      intro: 'Fackelschein und Stimmen. Die Räuber erwarten dich.', pool: { bandit: 5, cultist: 2, brute: 2, wolf: 2 },
    },
  },
  {
    id: 'pilz', name: 'Pilzgrotte', kind: 'side', floors: 1, blurb: 'Leuchtende Pilze und hungrige Spinnen.',
    biome: {
      id: 'moor', name: 'Pilzgrotte', layout: 'cave', hazard: 'swamp', boss: 'spider', color: '#7fbf6a',
      intro: 'Sporen tanzen im Licht der Pilze.', pool: { spider: 5, wisp: 3, rat: 2 },
    },
  },
];

export const siteById = (id: string) => SITES.find((s) => s.id === id);

export const WORLD_BIOME: Biome = {
  id: 'welt', name: 'Glutsenke', layout: 'digger', hazard: null, boss: 'boss', color: '#9fd86a',
  intro: 'Die Täler rund um Varn. Wähle selbst, wohin dich dein Weg führt.',
  pool: { wolf: 4, bandit: 3, rat: 2 },
};

export interface World {
  map: Uint8Array;
  town: [number, number];
  /** Tile index -> site id. */
  sites: Map<number, string>;
  sitePos: Record<string, [number, number]>;
}

/** Same seed, same world: the overworld is regenerated from its seed on every visit. */
export function generateWorld(seed: number): World {
  const saved = ROT.RNG.getState();
  ROT.RNG.setSeed(seed);
  const idx = (x: number, y: number) => y * WORLD_W + x;
  const map = new Uint8Array(WORLD_W * WORLD_H);
  const noise = new ROT.Noise.Simplex();
  for (let y = 0; y < WORLD_H; y++)
    for (let x = 0; x < WORLD_W; x++) {
      const n = noise.get(x / 14, y / 14) + 0.45 * noise.get(x / 5, y / 5);
      let t: number = W.Grass;
      if (n < -0.62) t = W.Water;
      else if (n > 0.78) t = W.Mountain;
      else if (n > 0.22 && ROT.RNG.getUniform() < 0.75) t = W.Tree;
      else if (ROT.RNG.getUniform() < 0.06) t = W.Tree;
      if (x < 2 || y < 2 || x >= WORLD_W - 2 || y >= WORLD_H - 2) t = W.Mountain;
      map[idx(x, y)] = t;
    }
  const clear = (cx: number, cy: number, r: number) => {
    for (let y = cy - r; y <= cy + r; y++)
      for (let x = cx - r; x <= cx + r; x++)
        if (x > 1 && y > 1 && x < WORLD_W - 2 && y < WORLD_H - 2 && map[idx(x, y)] !== W.Road) map[idx(x, y)] = W.Grass;
  };
  const town: [number, number] = [WORLD_W / 2 + ROT.RNG.getUniformInt(-4, 4), WORLD_H / 2 + ROT.RNG.getUniformInt(-3, 3)];
  clear(town[0], town[1], 2);
  map[idx(town[0], town[1])] = W.Town;

  // Spread the sites around the town, each in its own direction.
  const sites = new Map<number, string>();
  const sitePos: Record<string, [number, number]> = {};
  const angles = ROT.RNG.shuffle(SITES.map((_, i) => (i / SITES.length) * Math.PI * 2));
  SITES.forEach((s, i) => {
    let best: [number, number] = [4, 4];
    for (let tries = 0; tries < 40; tries++) {
      const a = angles[i] + ROT.RNG.getUniform() * 0.6 - 0.3;
      const r = s.kind === 'main' ? ROT.RNG.getUniformInt(13, 20) : ROT.RNG.getUniformInt(8, 13);
      const x = Math.round(town[0] + Math.cos(a) * r * 1.4);
      const y = Math.round(town[1] + Math.sin(a) * r * 0.85);
      if (x < 4 || y < 4 || x >= WORLD_W - 4 || y >= WORLD_H - 4) continue;
      if (Object.values(sitePos).some(([ox, oy]) => Math.abs(ox - x) + Math.abs(oy - y) < 8)) continue;
      best = [x, y];
      break;
    }
    sitePos[s.id] = best;
  });

  // Winding roads from the town to every site guarantee everything is reachable.
  for (const s of SITES) {
    let [x, y] = town;
    const [tx, ty] = sitePos[s.id];
    let guard = 0;
    while ((x !== tx || y !== ty) && guard++ < 400) {
      const dx = Math.sign(tx - x);
      const dy = Math.sign(ty - y);
      if (dx && (!dy || ROT.RNG.getUniform() < Math.abs(tx - x) / (Math.abs(tx - x) + Math.abs(ty - y)))) x += dx;
      else y += dy;
      if (map[idx(x, y)] !== W.Town) map[idx(x, y)] = W.Road;
    }
  }
  for (const s of SITES) {
    const [x, y] = sitePos[s.id];
    clear(x, y, 1);
    map[idx(x, y)] = W.Entrance;
    sites.set(idx(x, y), s.id);
  }
  ROT.RNG.setState(saved);
  return { map, town, sites, sitePos };
}

// ---------- quests ----------
export interface Quest {
  id: number;
  kind: 'clear' | 'boss' | 'hunt';
  site: string;
  text: string;
  goal: number;
  progress: number;
  gold: number;
  shards: number;
  state: 'offered' | 'active' | 'done';
}

let questId = 1;

/** New quest offers for the town board, avoiding ones already on it. */
export function makeQuests(cleared: string[], danger: number, existing: Quest[], mainCleared: number): Quest[] {
  const out: Quest[] = [];
  const taken = new Set(existing.map((q) => `${q.kind}:${q.site}`));
  const open = SITES.filter((s) => !cleared.includes(s.id) && (s.id !== 'leere' || mainCleared >= 3));
  const pick: Quest[] = [];
  for (const s of open) {
    if (s.kind === 'side') {
      pick.push({
        id: 0, kind: 'clear', site: s.id, text: `Plündere ${s.name}: Besiege den Wächter.`, goal: 1, progress: 0,
        gold: 40 + 8 * danger, shards: 4, state: 'offered',
      });
    } else {
      pick.push({
        id: 0, kind: 'boss', site: s.id, text: `Befreie ${s.name}: Besiege den Herrscher.`, goal: 1, progress: 0,
        gold: 70 + 10 * danger, shards: 8, state: 'offered',
      });
      pick.push({
        id: 0, kind: 'hunt', site: s.id, text: `Jagd: Erlege 12 Kreaturen (${s.name}).`, goal: 12, progress: 0,
        gold: 45 + 6 * danger, shards: 3, state: 'offered',
      });
    }
  }
  for (const q of ROT.RNG.shuffle(pick)) {
    if (out.length >= 3 || taken.has(`${q.kind}:${q.site}`)) continue;
    taken.add(`${q.kind}:${q.site}`);
    out.push({ ...q, id: questId++ });
  }
  return out;
}

export function syncQuestIds(quests: Quest[]) {
  for (const q of quests) questId = Math.max(questId, q.id + 1);
}

// ---------- merchant ----------
const RARITY_PRICE = [1, 1.7, 2.8, 4.5];
export function buyPrice(it: Item) {
  return Math.round((12 + Math.max(0, itemScore(it)) * 3) * RARITY_PRICE[it.rarity]);
}
export function sellPrice(it: Item) {
  return Math.max(1, Math.round(buyPrice(it) * 0.3));
}
export const potionPrice = (danger: number) => 18 + 2 * danger;
export const restPrice = (danger: number) => 8 + 2 * danger;
