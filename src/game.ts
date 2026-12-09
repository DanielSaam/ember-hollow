import * as ROT from 'rot-js';
import { SPRITES, TILE, composePlayer, biomeTiles } from './sprites';
import { MONSTERS, BIOMES, ELITES, BLESSINGS, NO_BLESSINGS, biomeFor, isBossDepth, type MonsterDef, type Trait, type Blessings, type BlessingDef } from './content';
import { loadMeta, saveMeta, rank, CLASSES, type Meta, type ClassDef } from './meta';
import type { Sfx } from './audio';
import { TALENTS, TREES, CLASS_TREES, CLASS_STARTERS, TIER_LEVEL, ACTIVE_SLOTS, TALENT_POINTS_START, TALENT_POINTS_PER_LEVEL, TV, cooldownFor } from './talents';
import { W, SITES, WORLD_BIOME, siteById, generateWorld, makeQuests, syncQuestIds, buyPrice, sellPrice, potionPrice, restPrice, type World, type Quest } from './world';
import { randomItem, starterWeapon, sumStats, baseOf, itemScore, emptyEquipment, RARITY, type Item, type EquipSlot } from './loot';

export const MAP_W = 60;
export const MAP_H = 40;
const FOV_RADIUS = 8;

const enum T {
  Floor = 0,
  Wall = 1,
  Stairs = 2,
  Swamp = 3,
  Lava = 4,
  Shrine = 5,
  ShrineUsed = 6,
  // Overworld (values shared with world.ts W)
  Grass = 7,
  Tree = 8,
  Water = 9,
  Mountain = 10,
  Road = 11,
  Town = 12,
  Entrance = 13,
  StairsUp = 14,
}

export interface Actor {
  name: string;
  sprite: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  xp: number;
  isPlayer: boolean;
  ai: 'melee' | 'ranged';
  range: number;
  awake: boolean;
  burn: number;
  poison: number;
  stun: number;
  traits: Trait[];
  summon?: string;
  /** Turns since the monster last used a special ability. */
  cd: number;
  summons: number;
  /** Elite affix colour, if this is an elite. */
  elite?: string;
  boss?: boolean;
  crit: number; // % chance
  leech: number; // % of damage dealt healed
  ignite: number; // % chance to set the target on fire
}

export interface Ability {
  key: string;
  id: string;
  name: string;
  desc: string;
  cooldown: number;
  remaining: number;
  use: () => boolean;
}

interface Floater {
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
}

interface Flash {
  x: number;
  y: number;
  color: string;
  age: number;
}

export type GameState = 'title' | 'playing' | 'dead' | 'won';

const RUN_KEY = 'ember-hollow-run-v1';

export type Attr = 'str' | 'con' | 'dex' | 'wil';
export const ATTRS: { id: Attr; name: string; desc: string }[] = [
  { id: 'str', name: 'Stärke', desc: '+1 Angriff' },
  { id: 'con', name: 'Ausdauer', desc: '+6 max. LP' },
  { id: 'dex', name: 'Geschick', desc: '+2 % Krit, alle 3 Punkte +1 Rüstung' },
  { id: 'wil', name: 'Wille', desc: '+5 % Schaden und Heilung von Fähigkeiten' },
];
export const POINTS_PER_LEVEL = 2;

export class Game {
  map: Uint8Array = new Uint8Array(MAP_W * MAP_H);
  explored = new Uint8Array(MAP_W * MAP_H);
  visible = new Uint8Array(MAP_W * MAP_H);
  floorVariant = new Uint8Array(MAP_W * MAP_H);
  bones = new Set<number>();
  potionsOnFloor = new Set<number>();
  itemsOnFloor = new Map<number, Item>();
  equipment: Record<EquipSlot, Item | null> = emptyEquipment();
  /** Extra stats only items give. */
  dodge = 0;
  regen = 0;
  thorns = 0;
  bag: Item[] = [];
  readonly bagSize = 10;
  baseAtk = 4;
  baseDef = 1;
  baseMaxHp = 40;
  attrs: Record<Attr, number> = { str: 0, con: 0, dex: 0, wil: 0 };
  freePoints = 0;
  private abilityActive = false;
  /** Glutsplitter collected this run; banked into meta on death. */
  shards = 0;
  classDef: ClassDef = CLASSES[0];
  monsters: Actor[] = [];
  player!: Actor;
  abilities: Ability[] = [];
  /** Learned talents (id -> rank), unspent talent points, the ability bar and per-talent cooldowns. */
  talents: Record<string, number> = {};
  talentPoints = 0;
  slots: (string | null)[] = [];
  talentCd: Record<string, number> = {};
  /** Talent effects that aren't plain stats. */
  dmgReduce = 0;
  burnBonus = 0;
  vsBurning = 0;
  talentCdr = 0;
  potions = 0;
  depth = 1;
  level = 1;
  xpNext = 15;
  kills = 0;
  turn = 0;
  state: GameState = 'title';
  meta: Meta = loadMeta();
  log: { text: string; color: string }[] = [];
  floaters: Floater[] = [];
  flashes: Flash[] = [];
  deathCause = '';
  abandoned = false;
  trapsHidden = new Set<number>();
  trapsRevealed = new Set<number>();
  blessings: Blessings = { ...NO_BLESSINGS };
  /** Ids of the blessings taken this run, in order (for display). */
  blessingIds: string[] = [];
  /** Pending shrine choice (the UI shows a modal while set). */
  shrineChoice: BlessingDef[] | null = null;
  banner: { text: string; sub: string; color: string; age: number } | null = null;
  get biome() {
    return this.zone ? siteById(this.zone.site)!.biome : WORLD_BIOME;
  }
  /** Where the player is: null on the overworld, else a site and floor. */
  zone: { site: string; floor: number } | null = null;
  worldSeed = 1;
  world: World | null = null;
  worldExplored = new Uint8Array(MAP_W * MAP_H);
  cleared: string[] = [];
  gold = 0;
  quests: Quest[] = [];
  shop: Item[] = [];
  /** True while the town screen is open (the UI shows a modal). */
  townOpen = false;
  get site() {
    return this.zone ? siteById(this.zone.site) : undefined;
  }
  get mainCleared() {
    return this.cleared.filter((id) => siteById(id)?.kind === 'main').length;
  }
  /** Danger of the next area: grows with every main dungeon cleared, whatever the order. */
  baseDanger(kind: 'main' | 'side' | 'world' = 'main') {
    return 1 + 3 * this.mainCleared + (kind === 'side' ? 1 : 0);
  }
  get stairsLabel() {
    const t = this.map[this.idx(this.player.x, this.player.y)];
    if (t === T.Entrance) return 'Betreten';
    if (t === T.StairsUp) return 'Verlassen';
    if (t === T.Stairs && this.zone && this.zone.floor >= (this.site?.floors ?? 1)) return 'Ausgang';
    return 'Hinabsteigen';
  }
  /** Visible map area in tiles; set by the UI depending on screen size. */
  viewW = 25;
  viewH = 15;
  /** Active tap-to-travel order, stepped by the UI on a timer. */
  travel: { x: number; y: number; target?: Actor } | null = null;
  private seenMonsters = new Set<Actor>();
  private spottedNew = false;
  onChange: () => void = () => {};
  sfx: (s: Sfx) => void = () => {};

  private fov = new ROT.FOV.PreciseShadowcasting((x, y) => {
    if (!this.inBounds(x, y)) return false;
    const t = this.map[this.idx(x, y)];
    return t !== T.Wall && t !== T.Tree && t !== T.Mountain;
  });

  // ---------- helpers ----------
  idx(x: number, y: number) {
    return y * MAP_W + x;
  }
  inBounds(x: number, y: number) {
    return x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
  }
  isWalkable(x: number, y: number) {
    if (!this.inBounds(x, y)) return false;
    const t = this.map[this.idx(x, y)];
    return t !== T.Wall && t !== T.Water && t !== T.Mountain;
  }
  monsterAt(x: number, y: number) {
    return this.monsters.find((m) => m.x === x && m.y === y);
  }
  dist(a: { x: number; y: number }, b: { x: number; y: number }) {
    return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  }
  /** Monster is visible to the player (stealthy ones only up close). */
  canSee(m: Actor) {
    return this.isVisible(m.x, m.y) && (!m.traits?.includes('stealth') || this.dist(m, this.player) <= 3);
  }
  isVisible(x: number, y: number) {
    return this.inBounds(x, y) && this.visible[this.idx(x, y)] === 1;
  }
  msg(text: string, color = '#cfc6b8') {
    this.log.push({ text, color });
    if (this.log.length > 60) this.log.shift();
  }
  get onStairs() {
    const t = this.map[this.idx(this.player.x, this.player.y)];
    return t === T.Stairs || t === T.Entrance || t === T.StairsUp;
  }

  // ---------- run lifecycle ----------
  newRun() {
    // Starting fresh while a saved run exists gives that run up (its shards are kept).
    if (this.state !== 'playing' && this.hasSavedRun() && this.loadRun()) this.abandonRun();
    ROT.RNG.setSeed(Date.now());
    this.abandoned = false;
    const cls = CLASSES.find((c) => c.id === this.meta.selectedClass) ?? CLASSES[0];
    this.classDef = cls;
    const up = (id: string) => rank(this.meta, id);
    this.player = {
      name: 'Du', sprite: cls.sprite, x: 0, y: 0, hp: 40, maxHp: 40, atk: 6, def: 1, xp: 0,
      isPlayer: true, ai: 'melee', range: 1, awake: true, burn: 0, poison: 0, stun: 0, crit: 10, leech: 0, ignite: 0,
      traits: [], cd: 0, summons: 0,
    };
    this.baseAtk = cls.atk + up('atk');
    this.baseDef = cls.def + up('def');
    this.baseMaxHp = cls.hp + 6 * up('hp');
    this.player.hp = this.player.maxHp = this.baseMaxHp;
    this.equipment = { ...emptyEquipment(), weapon: starterWeapon() };
    this.bag = [];
    this.recalcStats();
    this.depth = 1;
    this.level = 1;
    this.xpNext = 15;
    this.kills = 0;
    this.turn = 0;
    this.potions = 1 + up('potion');
    this.shards = 0;
    this.attrs = { str: 0, con: 0, dex: 0, wil: 0 };
    this.freePoints = 0;
    this.blessings = { ...NO_BLESSINGS };
    this.blessingIds = [];
    this.shrineChoice = null;
    this.log = [];
    this.floaters = [];
    this.flashes = [];
    this.startTalents();
    this.talentPoints = TALENT_POINTS_START;
    this.recalcStats();
    this.player.hp = this.player.maxHp;
    this.rebuildAbilities();
    this.travel = null;
    this.seenMonsters.clear();
    this.state = 'playing';
    this.meta.runs++;
    saveMeta(this.meta);
    this.worldSeed = ROT.RNG.getUniformInt(1, 2 ** 30);
    this.worldExplored = new Uint8Array(MAP_W * MAP_H);
    this.cleared = [];
    this.gold = 0;
    this.quests = [];
    this.shop = [];
    this.townOpen = false;
    this.zone = null;
    this.enterWorld(null);
    this.msg(`Als ${cls.name} brichst du von Varn aus auf. Wähle selbst, welchen Ort du zuerst erkundest.`, '#f6d55c');
    this.onChange();
  }

  // ---------- overworld ----------
  /** Show the overworld; arriving from `fromSite` puts you at its entrance, else in town. */
  enterWorld(fromSite: string | null) {
    this.zone = null;
    this.depth = this.baseDanger();
    this.world = generateWorld(this.worldSeed);
    this.map.set(this.world.map);
    this.explored.set(this.worldExplored);
    this.bones.clear();
    this.potionsOnFloor.clear();
    this.itemsOnFloor.clear();
    this.trapsHidden.clear();
    this.trapsRevealed.clear();
    this.shrineChoice = null;
    this.monsters = [];
    for (let i = 0; i < this.floorVariant.length; i++) this.floorVariant[i] = ROT.RNG.getUniformInt(0, 3);
    const [px, py] = fromSite ? this.world.sitePos[fromSite] : this.world.town;
    this.player.x = px;
    this.player.y = py;
    // A few wolves and bandits roam the wilds, more the further the story goes.
    const count = 5 + 2 * this.mainCleared;
    const weights: Record<string, number> = { ...WORLD_BIOME.pool };
    const [tx, ty] = this.world.town;
    for (let n = 0, tries = 0; n < count && tries < 400; tries++) {
      const x = ROT.RNG.getUniformInt(2, MAP_W - 3);
      const y = ROT.RNG.getUniformInt(2, MAP_H - 3);
      const t = this.map[this.idx(x, y)];
      if ((t !== T.Grass && t !== T.Road) || this.monsterAt(x, y)) continue;
      if (Math.abs(x - tx) + Math.abs(y - ty) < 9 || this.dist({ x, y }, this.player) < 8) continue;
      this.spawn(MONSTERS[String(ROT.RNG.getWeightedValue(weights))], x, y, true);
      n++;
    }
    // Varn's people know where the dangerous places are: town and entrances start revealed.
    const reveal = (x: number, y: number) => {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (this.inBounds(x + dx, y + dy)) this.explored[this.idx(x + dx, y + dy)] = 1;
    };
    reveal(...this.world.town);
    for (const pos of Object.values(this.world.sitePos)) reveal(...pos);
    if (fromSite || !this.shop.length) this.restockShop();
    this.computeFov();
    this.seenMonsters = new Set(this.monsters.filter((m) => this.isVisible(m.x, m.y)));
    if (!fromSite) this.banner = { text: WORLD_BIOME.name, sub: WORLD_BIOME.intro, color: WORLD_BIOME.color, age: 0 };
  }

  private restockShop() {
    const d = this.baseDanger() + 1;
    this.shop = Array.from({ length: 5 }, () => randomItem(d, ROT.RNG.getUniform() < 0.5 ? 1 : 0, rank(this.meta, 'luck')));
  }

  /** Step into a dungeon or side site from its entrance. */
  private enterSite(id: string) {
    const site = siteById(id);
    if (!site) return;
    if (this.cleared.includes(id)) {
      this.fail(`${site.name} ist bereits befreit.`);
      this.onChange();
      return;
    }
    if (id === 'leere' && this.mainCleared < 3) {
      this.fail('Ein Siegel aus Schatten versperrt den Weg. Besiege erst die drei anderen Wächter.');
      this.onChange();
      return;
    }
    this.worldExplored.set(this.explored);
    this.zone = { site: id, floor: 1 };
    this.depth = this.baseDanger(site.kind);
    this.sfx('descend');
    this.newLevel();
    this.msg(`Du betrittst ${site.name}.`, site.biome.color);
    this.saveRun();
    this.onChange();
  }

  /** Back to the overworld from a dungeon. */
  private leaveSite() {
    const site = this.site;
    this.enterWorld(this.zone?.site ?? null);
    this.msg(site && this.cleared.includes(site.id) ? `Du verlässt ${site.name} als Sieger.` : 'Du kehrst an die Oberfläche zurück.', '#9fd86a');
    this.saveRun();
    this.onChange();
  }

  // ---------- town ----------
  private openTown() {
    this.travel = null;
    this.townOpen = true;
    const offered = this.quests.filter((q) => q.state === 'offered');
    if (offered.length < 2) {
      this.quests = this.quests.filter((q) => q.state !== 'offered');
      this.quests.push(...makeQuests(this.cleared, this.baseDanger(), this.quests, this.mainCleared));
    }
    this.msg('Du erreichst Varn. Händler, Gasthaus und die Auftragstafel erwarten dich.', '#f6d55c');
  }
  closeTown() {
    this.townOpen = false;
    this.onChange();
  }
  buyItem(i: number) {
    const it = this.shop[i];
    if (!it || !this.townOpen) return;
    const price = buyPrice(it);
    if (this.gold < price) return this.townFail('Nicht genug Gold.');
    if (this.bag.length >= this.bagSize) return this.townFail('Dein Rucksack ist voll.');
    this.gold -= price;
    this.shop.splice(i, 1);
    this.bag.push(it);
    this.sfx('pickup');
    this.msg(`Gekauft: ${it.name} für ${price} Gold.`, RARITY[it.rarity].color);
    this.saveRun();
    this.onChange();
  }
  buyPotion() {
    const price = potionPrice(this.baseDanger());
    if (!this.townOpen) return;
    if (this.gold < price) return this.townFail('Nicht genug Gold.');
    this.gold -= price;
    this.potions++;
    this.sfx('potion');
    this.msg(`Heiltrank gekauft (${price} Gold).`, '#d98c8c');
    this.saveRun();
    this.onChange();
  }
  sellItem(bagIndex: number) {
    const it = this.bag[bagIndex];
    if (!it || !this.townOpen) return;
    const price = sellPrice(it);
    this.bag.splice(bagIndex, 1);
    this.gold += price;
    this.msg(`Verkauft: ${it.name} für ${price} Gold.`, '#e6b35c');
    this.saveRun();
    this.onChange();
  }
  rest() {
    const price = restPrice(this.baseDanger());
    if (!this.townOpen) return;
    const p = this.player;
    if (p.hp >= p.maxHp && !p.poison && !p.burn && Object.values(this.talentCd).every((v) => !v)) return this.townFail('Du bist ausgeruht.');
    if (this.gold < price) return this.townFail('Nicht genug Gold.');
    this.gold -= price;
    p.hp = p.maxHp;
    p.poison = p.burn = 0;
    this.talentCd = {};
    this.rebuildAbilities();
    this.sfx('heal');
    this.msg(`Du rastest im Gasthaus „Zur letzten Glut“ (${price} Gold) und bist wieder bei Kräften.`, '#5fae4e');
    this.saveRun();
    this.onChange();
  }
  acceptQuest(id: number) {
    const q = this.quests.find((x) => x.id === id);
    if (!q || q.state !== 'offered') return;
    if (this.quests.filter((x) => x.state === 'active').length >= 3) return this.townFail('Du hast schon 3 Aufträge.');
    q.state = 'active';
    this.msg(`Auftrag angenommen: ${q.text}`, '#f6d55c');
    this.saveRun();
    this.onChange();
  }
  claimQuest(id: number) {
    const q = this.quests.find((x) => x.id === id);
    if (!q || q.state !== 'active' || q.progress < q.goal) return;
    q.state = 'done';
    this.gold += q.gold;
    const sh = this.gainShards(q.shards);
    this.sfx('levelup');
    this.msg(`Auftrag erfüllt! +${q.gold} Gold, +${sh} ◆`, '#f6d55c');
    this.quests = this.quests.filter((x) => x.state !== 'done');
    this.saveRun();
    this.onChange();
  }
  private townFail(text: string) {
    this.fail(text);
    this.onChange();
  }

  /** The Leere's warden fell: the run is won. */
  private win() {
    this.state = 'won';
    this.sfx('levelup');
    const bonus = this.gainShards(40);
    this.meta.totalKills += this.kills;
    this.meta.shards += this.shards;
    this.meta.wins = (this.meta.wins ?? 0) + 1;
    if (this.level > this.meta.bestLevel) this.meta.bestLevel = this.level;
    this.clearSavedRun();
    saveMeta(this.meta);
    this.msg(`Der Leerenwächter ist gefallen. Die Glutsenke ist frei! (+${bonus} ◆)`, '#f6d55c');
  }

  private newLevel() {
    const biome = this.biome;
    this.map.fill(T.Wall);
    this.explored.fill(0);
    this.bones.clear();
    this.potionsOnFloor.clear();
    this.itemsOnFloor.clear();
    this.trapsHidden.clear();
    this.trapsRevealed.clear();
    this.shrineChoice = null;
    this.monsters = [];
    for (let i = 0; i < this.floorVariant.length; i++) this.floorVariant[i] = ROT.RNG.getUniformInt(0, 3);

    // ---- layout ----
    let start: [number, number] | null = null;
    if (biome.layout === 'cave') {
      const cave = new ROT.Map.Cellular(MAP_W, MAP_H);
      cave.randomize(0.48);
      for (let i = 0; i < 4; i++) cave.create();
      cave.connect((x, y, v) => {
        this.map[this.idx(x, y)] = v ? T.Floor : T.Wall;
      }, 1);
      // Keep a solid border.
      for (let x = 0; x < MAP_W; x++) this.map[this.idx(x, 0)] = this.map[this.idx(x, MAP_H - 1)] = T.Wall;
      for (let y = 0; y < MAP_H; y++) this.map[this.idx(0, y)] = this.map[this.idx(MAP_W - 1, y)] = T.Wall;
    } else {
      const gen = biome.layout === 'uniform'
        ? new ROT.Map.Uniform(MAP_W, MAP_H, { roomDugPercentage: 0.3, roomWidth: [3, 8], roomHeight: [3, 6] })
        : new ROT.Map.Digger(MAP_W, MAP_H, { dugPercentage: 0.38, roomWidth: [4, 10], roomHeight: [3, 7] });
      gen.create((x, y, v) => {
        this.map[this.idx(x, y)] = v ? T.Wall : T.Floor;
      });
      const rooms = gen.getRooms();
      if (rooms.length) start = rooms[0].getCenter() as [number, number];
    }
    const floors: number[] = [];
    for (let i = 0; i < this.map.length; i++) if (this.map[i] === T.Floor) floors.push(i);
    if (!start || this.map[this.idx(start[0], start[1])] !== T.Floor) {
      const i = ROT.RNG.getItem(floors)!;
      start = [i % MAP_W, Math.floor(i / MAP_W)];
    }
    this.player.x = start[0];
    this.player.y = start[1];

    // ---- distances from the start (BFS) ----
    const dist = new Int32Array(MAP_W * MAP_H).fill(-1);
    const queue = [this.idx(start[0], start[1])];
    dist[queue[0]] = 0;
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q];
      const x = i % MAP_W;
      const y = Math.floor(i / MAP_W);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const j = this.idx(x + dx, y + dy);
        if (this.inBounds(x + dx, y + dy) && dist[j] < 0 && this.map[j] !== T.Wall) {
          dist[j] = dist[i] + 1;
          queue.push(j);
        }
      }
    }
    // Only keep reachable floor.
    const reachable = floors.filter((i) => dist[i] >= 0);
    let stairs = reachable[0];
    for (const i of reachable) if (dist[i] > dist[stairs]) stairs = i;
    this.map[stairs] = T.Stairs;
    const sx = stairs % MAP_W;
    const sy = Math.floor(stairs / MAP_W);

    const taken = new Set<number>([stairs, this.idx(start[0], start[1])]);
    const randomSpot = (minDist = 6): [number, number] | null => {
      for (let tries = 0; tries < 80; tries++) {
        const i = ROT.RNG.getItem(reachable)!;
        if (dist[i] < minDist || taken.has(i) || this.map[i] !== T.Floor) continue;
        taken.add(i);
        return [i % MAP_W, Math.floor(i / MAP_W)];
      }
      return null;
    };

    // ---- hazards: grow a few blobs of swamp or lava ----
    if (biome.hazard) {
      const tile = biome.hazard === 'swamp' ? T.Swamp : T.Lava;
      const blobs = biome.hazard === 'swamp' ? 7 : 5;
      for (let b = 0; b < blobs; b++) {
        const seed = randomSpot(5);
        if (!seed) continue;
        let frontier = [seed];
        const size = ROT.RNG.getUniformInt(4, biome.hazard === 'swamp' ? 14 : 9);
        for (let n = 0; n < size && frontier.length; n++) {
          const [x, y] = frontier.splice(ROT.RNG.getUniformInt(0, frontier.length - 1), 1)[0];
          const i = this.idx(x, y);
          if (this.map[i] !== T.Floor || dist[i] < 4 || i === stairs) continue;
          this.map[i] = tile;
          taken.add(i);
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) frontier.push([x + dx, y + dy]);
        }
        frontier = [];
      }
    }

    // ---- monsters ----
    const pool = Object.entries(biome.pool).filter(([k]) => (MONSTERS[k].minDepth ?? 1) <= this.depth);
    const weights: Record<string, number> = {};
    for (const [k, w] of pool) weights[k] = w;
    const count = Math.min(30, 5 + Math.floor(this.depth * 2.2));
    for (let i = 0; i < count; i++) {
      const spot = randomSpot(7);
      if (!spot) continue;
      this.spawn(MONSTERS[String(ROT.RNG.getWeightedValue(weights))], spot[0], spot[1], true);
    }
    const site = this.site!;
    if (this.zone!.floor >= site.floors) {
      let spot: [number, number] = [sx, sy];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
        if (this.map[this.idx(sx + dx, sy + dy)] === T.Floor) {
          spot = [sx + dx, sy + dy];
          break;
        }
      }
      const boss = this.spawn(MONSTERS[biome.boss], spot[0], spot[1], false);
      if (site.kind === 'side') {
        // Side sites are guarded by an oversized champion instead of a real boss.
        boss.boss = true;
        boss.name = `Wächter ${boss.name}`;
        boss.hp = boss.maxHp = Math.round(boss.hp * 3);
        boss.atk = Math.round(boss.atk * 1.3);
        boss.def += 1;
        boss.xp *= 3;
      }
      this.msg(site.kind === 'side' ? 'Ein Wächter hütet den Schatz dieses Ortes.' : 'Ein tiefes Grollen erschüttert die Halle. Etwas Mächtiges bewacht den Ausgang.', '#e67e22');
    }

    // ---- loot, traps, shrine ----
    const potionCount = ROT.RNG.getUniformInt(0, 2);
    for (let i = 0; i < potionCount; i++) {
      const spot = randomSpot(3);
      if (spot) this.potionsOnFloor.add(this.idx(spot[0], spot[1]));
    }
    const itemCount = ROT.RNG.getUniformInt(1, 2);
    for (let i = 0; i < itemCount; i++) {
      const spot = randomSpot(3);
      if (spot) this.itemsOnFloor.set(this.idx(spot[0], spot[1]), randomItem(this.depth, 0, rank(this.meta, 'luck')));
    }
    const trapCount = 2 + Math.floor(this.depth / 2);
    for (let i = 0; i < trapCount; i++) {
      const spot = randomSpot(4);
      if (spot) this.trapsHidden.add(this.idx(spot[0], spot[1]));
    }
    if (ROT.RNG.getUniform() < 0.6) {
      const spot = randomSpot(5);
      if (spot) this.map[this.idx(spot[0], spot[1])] = T.Shrine;
    }

    this.computeFov();
    this.seenMonsters = new Set(this.monsters.filter((m) => this.isVisible(m.x, m.y)));
    if (this.zone!.floor === 1) {
      this.map[this.idx(start[0], start[1])] = T.StairsUp;
      this.banner = { text: biome.name, sub: biome.intro, color: biome.color, age: 0 };
      this.msg(`${biome.name}: ${biome.intro}`, biome.color);
    }
  }

  private spawn(def: MonsterDef, x: number, y: number, canBeElite: boolean) {
    // Bosses are balanced for their own depth and only grow when met again deeper down.
    // (Their level can be negative when a dungeon is tackled early.)
    const lvl = def.baseDepth ? this.depth - def.baseDepth : this.depth - 1;
    const hpScale = Math.max(0.5, 1 + 0.32 * lvl) * (def.baseDepth ? 1.3 : 1);
    const atkScale = Math.max(0.55, 1 + 0.2 * lvl);
    const m: Actor = {
      name: def.name, sprite: def.sprite, x, y,
      hp: Math.round(def.hp * hpScale), maxHp: Math.round(def.hp * hpScale),
      atk: Math.round(def.atk * atkScale), def: Math.max(0, def.def + Math.floor(lvl / 2)),
      xp: Math.round(def.xp * Math.max(0.5, 1 + 0.2 * lvl)), isPlayer: false, ai: def.ai, range: def.range ?? 1, awake: false,
      burn: 0, poison: 0, stun: 0, crit: 8, leech: 0, ignite: 0,
      traits: [...(def.traits ?? [])], summon: def.summon, cd: 0, summons: 0, boss: !!def.baseDepth,
    };
    if (canBeElite && ROT.RNG.getUniform() < Math.min(0.4, 0.05 + 0.025 * this.depth)) {
      const e = ROT.RNG.getItem(ELITES)!;
      m.name = `${def.name} ${e.suffix}`;
      m.elite = e.color;
      m.hp = m.maxHp = Math.round(m.hp * 1.8);
      m.atk = Math.round(m.atk * 1.15);
      m.xp = Math.round(m.xp * 2.5);
      if (e.id === 'wut') m.atk = Math.round(m.atk * 1.5);
      if (e.id === 'stein') {
        m.def += 3;
        m.hp = m.maxHp = Math.round(m.hp * 1.3);
      }
      if (e.id === 'blut') m.leech = 40;
      if (e.id === 'glut') m.ignite = 40;
      if (e.id === 'hast' && !m.traits.includes('fast')) m.traits.push('fast');
    }
    this.monsters.push(m);
    return m;
  }

  private computeFov() {
    this.visible.fill(0);
    this.fov.compute(this.player.x, this.player.y, this.zone ? FOV_RADIUS : 11, (x, y) => {
      if (!this.inBounds(x, y)) return;
      const i = this.idx(x, y);
      this.visible[i] = 1;
      this.explored[i] = 1;
    });
  }

  // ---------- abilities ----------
  /** Rank of a talent this run (0 = not learned). */
  rank(id: string) {
    return this.talents[id] ?? 0;
  }

  /** Rebuild the ability bar from the slotted talents. Cooldowns live per talent. */
  rebuildAbilities() {
    this.abilities = this.slots.flatMap((id, i) => {
      if (!id || !TALENTS[id]) return [];
      const t = TALENTS[id];
      const game = this;
      const ab: Ability = {
        key: String(i + 1), id, name: t.name,
        get desc() { return t.desc(game.rank(id)); },
        get cooldown() { return cooldownFor(t, game.rank(id)); },
        get remaining() { return game.talentCd[id] ?? 0; },
        set remaining(v: number) { game.talentCd[id] = v; },
        use: () => this.useTalent(t.impl ?? id, this.rank(id)),
      };
      return [ab];
    });
  }

  /** Spend a talent point on `id`. Costs no turn. */
  learnTalent(id: string) {
    const t = TALENTS[id];
    if (!t || this.state !== 'playing' || this.talentPoints <= 0) return false;
    if (!this.classTalents().includes(id)) return false;
    if (this.level < TIER_LEVEL[t.tier] || this.rank(id) >= t.maxRank) return false;
    const first = this.rank(id) === 0;
    this.talents[id] = this.rank(id) + 1;
    this.talentPoints--;
    if (first && t.kind === 'active') {
      const free = this.slots.indexOf(null);
      if (free >= 0) this.slots[free] = id;
    }
    this.recalcStats();
    this.rebuildAbilities();
    this.sfx('levelup');
    this.msg(first ? `Neues Talent: ${t.name}.` : `${t.name} steigt auf Rang ${this.rank(id)}.`, '#f6d55c');
    this.onChange();
    return true;
  }

  /** Put a learned active talent on the bar, or take it off. Costs no turn. */
  toggleSlot(id: string) {
    if (this.state !== 'playing' || TALENTS[id]?.kind !== 'active' || !this.rank(id)) return;
    const at = this.slots.indexOf(id);
    if (at >= 0) this.slots[at] = null;
    else {
      const free = this.slots.indexOf(null);
      if (free < 0) {
        this.fail('Deine Leiste ist voll. Nimm zuerst eine Fähigkeit heraus.');
        this.onChange();
        return;
      }
      this.slots[free] = id;
    }
    this.rebuildAbilities();
    this.onChange();
  }

  classTalents() {
    return (CLASS_TREES[this.classDef.id] ?? CLASS_TREES.glutklinge).flatMap((t) => TREES[t].talents);
  }

  private startTalents() {
    const starters = CLASS_STARTERS[this.classDef.id] ?? CLASS_STARTERS.glutklinge;
    this.talents = Object.fromEntries(starters.map((id) => [id, 1]));
    this.slots = Array.from({ length: ACTIVE_SLOTS }, (_, i) => starters[i] ?? null);
    this.talentCd = {};
  }

  private adjacentMonsters() {
    return this.monsters.filter((m) => this.dist(m, this.player) === 1);
  }

  private hitAll(targets: Actor[], mult: number, after?: (t: Actor) => void) {
    for (const t of targets) {
      this.attack(this.player, t, mult);
      if (t.hp > 0 && after) after(t);
    }
  }

  /** Effect code for active talents. Returns false (no turn used) if it can't be used. */
  private useTalent(impl: string, r: number): boolean {
    const p = this.player;
    switch (impl) {
      case 'ansturm': {
        const target = this.nearestVisibleMonster(5);
        if (!target) return this.fail('Kein Gegner in Reichweite.');
        if (this.dist(p, target) > 1) {
          const path = this.pathTo(target.x, target.y, target);
          if (path.length < 2 || path.length - 1 > 5) return this.fail('Der Weg ist versperrt.');
          const stop = path[path.length - 2];
          p.x = stop[0];
          p.y = stop[1];
          this.pickup();
        }
        this.flash(target.x, target.y, '#e67e22');
        this.sfx('charge');
        this.attack(p, target, TV.ansturm(r));
        return true;
      }
      case 'klingensturm': {
        const targets = this.adjacentMonsters();
        if (!targets.length) return this.fail('Keine Gegner neben dir.');
        this.flashAround(1, '#cfd6e0');
        this.sfx('hit');
        this.hitAll(targets, TV.klingensturm(r));
        return true;
      }
      case 'hinrichten': {
        const targets = this.adjacentMonsters();
        if (!targets.length) return this.fail('Kein Gegner neben dir.');
        const t = targets.sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        const low = t.hp < t.maxHp * 0.35;
        this.flash(t.x, t.y, '#ff6b5b');
        this.sfx('crit');
        this.attack(p, t, TV.hinrichten(r) * (low ? 2 : 1));
        return true;
      }
      case 'glutbolzen':
        return this.bolt(TV.glutbolzen(r));
      case 'funkenbolzen':
        return this.bolt(TV.funkenbolzen(r));
      case 'flammenwirbel': {
        const targets = this.adjacentMonsters();
        if (!targets.length) return this.fail('Keine Gegner neben dir.');
        this.flashAround(1, '#e67e22');
        this.sfx('fire');
        this.hitAll(targets, TV.flammenwirbel(r), (t) => (t.burn = Math.max(t.burn, TV.flammenBurn(r))));
        return true;
      }
      case 'feuerring': {
        const targets = this.monsters.filter((m) => this.dist(m, p) <= 2 && this.isVisible(m.x, m.y));
        if (!targets.length) return this.fail('Keine Gegner in der Nähe.');
        this.flashAround(2, '#e67e22');
        this.sfx('fire');
        this.hitAll(targets, TV.feuerring(r), (t) => (t.burn = Math.max(t.burn, 3)));
        return true;
      }
      case 'meteor': {
        const target = this.nearestVisibleMonster(7);
        if (!target) return this.fail('Kein sichtbares Ziel.');
        const targets = this.monsters.filter((m) => this.dist(m, target) <= 1);
        for (let dx = -1; dx <= 1; dx++)
          for (let dy = -1; dy <= 1; dy++)
            if (this.isWalkable(target.x + dx, target.y + dy)) this.flash(target.x + dx, target.y + dy, '#ff8a4a');
        this.sfx('fire');
        this.hitAll(targets, TV.meteor(r), (t) => (t.burn = Math.max(t.burn, 2)));
        return true;
      }
      case 'kettenblitz': {
        const targets = this.monsters
          .filter((m) => this.canSee(m) && this.dist(m, p) <= 6)
          .sort((a, b) => this.dist(a, p) - this.dist(b, p))
          .slice(0, TV.kettenblitzTargets(r));
        if (!targets.length) return this.fail('Kein sichtbares Ziel.');
        for (const t of targets) this.flash(t.x, t.y, '#9fd8ff');
        this.sfx('zap');
        this.hitAll(targets, TV.kettenblitz(r));
        return true;
      }
      case 'blinzeln': {
        const range = TV.blinzelnRange(r);
        let best: [number, number] | null = null;
        let bestScore = -1;
        for (let y = p.y - range; y <= p.y + range; y++)
          for (let x = p.x - range; x <= p.x + range; x++) {
            if (!this.isVisible(x, y) || this.map[this.idx(x, y)] === T.Wall || this.monsterAt(x, y)) continue;
            if (this.isHazard(x, y)) continue;
            const d = this.dist({ x, y }, p);
            if (d < 3) continue;
            const nearest = Math.min(99, ...this.monsters.map((m) => this.dist(m, { x, y })));
            const score = nearest * 10 + ROT.RNG.getUniform();
            if (score > bestScore) {
              bestScore = score;
              best = [x, y];
            }
          }
        if (!best) return this.fail('Kein freier Platz in Sicht.');
        this.flash(p.x, p.y, '#5dade2');
        this.sfx('blink');
        p.x = best[0];
        p.y = best[1];
        this.flash(p.x, p.y, '#5dade2');
        this.pickup();
        this.travel = null;
        return true;
      }
      case 'zweiterAtem':
        return this.healAbility(TV.zweiterAtem(r));
      case 'bollwerk':
        return this.healAbility(TV.bollwerk(r));
      case 'schildstoss': {
        const t = this.adjacentMonsters()[0];
        if (!t) return this.fail('Kein Gegner neben dir.');
        this.flash(t.x, t.y, '#9aa4b0');
        this.attack(p, t, TV.schildstoss(r));
        if (t.hp > 0) this.stun(t, TV.schildstossStun(r));
        return true;
      }
      case 'erdstampfer': {
        const targets = this.adjacentMonsters();
        if (!targets.length) return this.fail('Keine Gegner neben dir.');
        this.flashAround(1, '#8e5a3c');
        this.hitAll(targets, TV.erdstampfer(r), (t) => this.stun(t, 1));
        return true;
      }
      case 'erdbeben': {
        const targets = this.monsters.filter((m) => this.dist(m, p) <= 2 && this.isVisible(m.x, m.y));
        if (!targets.length) return this.fail('Keine Gegner in der Nähe.');
        this.flashAround(2, '#b08a5a');
        this.hitAll(targets, TV.erdbeben(r), (t) => this.stun(t, 1));
        return true;
      }
    }
    return false;
  }

  private bolt(mult: number) {
    const target = this.nearestVisibleMonster(7);
    if (!target) return this.fail('Kein sichtbares Ziel.');
    this.flash(target.x, target.y, '#f6d55c');
    this.sfx('bolt');
    this.attack(this.player, target, mult);
    return true;
  }

  private healAbility(pct: number) {
    if (this.player.hp >= this.player.maxHp) return this.fail('Du bist unverletzt.');
    this.heal(Math.round(this.player.maxHp * pct * this.willMult()));
    this.sfx('heal');
    return true;
  }

  private stun(m: Actor, turns: number) {
    m.stun = Math.max(m.stun, turns);
    this.sfx('stun');
    this.floater(m.x, m.y, 'BETÄUBT', '#9aa4b0');
  }

  private flashAround(r: number, color: string) {
    for (let dx = -r; dx <= r; dx++)
      for (let dy = -r; dy <= r; dy++)
        if ((dx || dy) && this.isWalkable(this.player.x + dx, this.player.y + dy)) this.flash(this.player.x + dx, this.player.y + dy, color);
  }

  private fail(text: string) {
    this.msg(text, '#8a8296');
    return false;
  }

  private nearestVisibleMonster(range: number) {
    let best: Actor | undefined;
    for (const m of this.monsters) {
      if (!this.canSee(m)) continue;
      const d = this.dist(m, this.player);
      if (d <= range && (!best || d < this.dist(best, this.player))) best = m;
    }
    return best;
  }

  /** A* path from the player to (tx, ty) over walkable tiles, avoiding monsters except `target`. */
  private isHazard(x: number, y: number) {
    const i = this.idx(x, y);
    const t = this.map[i];
    return t === T.Swamp || t === T.Lava || this.trapsRevealed.has(i);
  }

  private pathTo(tx: number, ty: number, target?: Actor, exploredOnly = false, avoidHazards = false) {
    const astar = new ROT.Path.AStar(
      tx, ty,
      (x, y) => {
        if (!this.isWalkable(x, y)) return false;
        if (exploredOnly && !this.explored[this.idx(x, y)]) return false;
        if (avoidHazards && !(x === tx && y === ty) && this.isHazard(x, y)) return false;
        if (x === this.player.x && y === this.player.y) return true;
        const m = this.monsterAt(x, y);
        return !m || m === target;
      },
      { topology: 8 },
    );
    const path: [number, number][] = [];
    astar.compute(this.player.x, this.player.y, (x, y) => path.push([x, y]));
    return path;
  }

  private heal(amount: number) {
    const before = this.player.hp;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + amount);
    const gained = this.player.hp - before;
    this.floater(this.player.x, this.player.y, `+${gained}`, '#5fae4e');
    this.msg(`Du heilst ${gained} Lebenspunkte.`, '#5fae4e');
  }

  // ---------- player input ----------
  useAbility(i: number) {
    if (this.state !== 'playing' || this.shrineChoice || this.townOpen) return;
    this.travel = null;
    const a = this.abilities[i];
    if (!a) return;
    if (a.remaining > 0) {
      this.fail(`${a.name} lädt noch (${a.remaining} Runden).`);
      this.onChange();
      return;
    }
    this.abilityActive = true;
    const used = a.use();
    this.abilityActive = false;
    if (used) {
      a.remaining = Math.max(1, a.cooldown - this.blessings.cdr - this.talentCdr) + 1; // ticks down once at the end of this turn
      this.endTurn();
    } else this.onChange();
  }

  drinkPotion() {
    if (this.state !== 'playing' || this.shrineChoice || this.townOpen) return;
    this.travel = null;
    if (this.potions <= 0) {
      this.fail('Du hast keine Heiltränke.');
      this.onChange();
      return;
    }
    if (this.player.hp >= this.player.maxHp) {
      this.fail('Du bist unverletzt.');
      this.onChange();
      return;
    }
    this.potions--;
    this.sfx('potion');
    this.heal(Math.round(this.player.maxHp * 0.5));
    this.endTurn();
  }

  move(dx: number, dy: number) {
    if (this.state !== 'playing' || this.shrineChoice || this.townOpen) return;
    this.travel = null;
    this.doMove(dx, dy);
  }

  private doMove(dx: number, dy: number) {
    const nx = this.player.x + dx;
    const ny = this.player.y + dy;
    const m = this.monsterAt(nx, ny);
    if (m) {
      this.attack(this.player, m);
      this.endTurn();
      return;
    }
    if (!this.isWalkable(nx, ny)) return;
    this.player.x = nx;
    this.player.y = ny;
    this.sfx('step');
    this.pickup();
    this.enterTile();
    if (this.state !== 'playing') return;
    if (this.shrineChoice) {
      this.onChange();
      return;
    }
    if (this.onStairs) {
      this.travel = null;
      const t = this.map[this.idx(this.player.x, this.player.y)];
      if (t === T.StairsUp) this.msg('Hier geht es zurück in die Oberwelt. Tippe auf dich (oder Enter) zum Verlassen.', '#9fd86a');
      else if (t === T.Stairs) this.msg(`Hier führt eine Treppe ${this.stairsLabel === 'Ausgang' ? 'hinaus' : 'nach unten'}. Tippe auf dich (oder Enter).`, '#f6d55c');
    }
    this.endTurn();
  }

  /** Effects of the tile the player just stepped on. */
  private enterTile() {
    const p = this.player;
    const i = this.idx(p.x, p.y);
    const t = this.map[i];
    // Walking through Varn on the way elsewhere doesn't open the town screen.
    const passing = this.travel && (this.travel.x !== p.x || this.travel.y !== p.y);
    if (t === T.Town && this.state === 'playing' && !passing) this.openTown();
    if (t === T.Entrance) {
      const site = siteById(this.world?.sites.get(i) ?? '');
      if (site) {
        this.travel = null;
        const status = this.cleared.includes(site.id) ? ' (befreit)' : site.id === 'leere' && this.mainCleared < 3 ? ' (versiegelt)' : '';
        this.msg(`${site.name}${status}: ${site.blurb} Tippe auf dich oder „Betreten“.`, site.biome.color);
      }
    }
    if (t === T.Swamp && p.poison < 3) {
      p.poison = 3;
      this.travel = null;
      this.msg('Der Giftsumpf brennt auf deiner Haut. Du bist vergiftet.', '#7fbf6a');
    }
    if (t === T.Lava) {
      p.burn = Math.max(p.burn, 3);
      this.travel = null;
      this.damagePlayer(3 + Math.floor(this.depth / 3), 'Lava', '#ff8a4a');
      this.msg('Die Lava setzt dich in Brand!', '#ff8a4a');
    }
    if (this.trapsHidden.has(i) || this.trapsRevealed.has(i)) {
      this.trapsHidden.delete(i);
      this.trapsRevealed.add(i);
      this.travel = null;
      this.flash(p.x, p.y, '#ece6d6');
      this.msg('Klick! Stacheln schießen aus dem Boden.', '#ff8a7a');
      this.damagePlayer(3 + this.depth, 'einer Falle', '#ff6b5b');
    }
    if (t === T.Shrine && this.state === 'playing') {
      this.travel = null;
      this.shrineChoice = ROT.RNG.shuffle([...BLESSINGS]).slice(0, 3);
      this.sfx('heal');
      this.msg('Ein alter Schrein glimmt auf. Wähle einen Segen.', '#5fd3c4');
    }
  }

  private damagePlayer(dmg: number, cause: string, color: string) {
    this.player.hp -= dmg;
    this.sfx('hurt');
    this.floater(this.player.x, this.player.y, `${dmg}`, color);
    if (this.player.hp <= 0) this.die(cause);
  }

  /** Take a blessing from the pending shrine choice (index), or -1 to leave it. */
  chooseBlessing(index: number) {
    const choice = this.shrineChoice;
    if (!choice) return;
    this.shrineChoice = null;
    const b = choice[index];
    if (b) {
      b.apply(this.blessings);
      this.blessingIds.push(b.id);
      this.map[this.idx(this.player.x, this.player.y)] = T.ShrineUsed;
      if (b.extra === 'potions') this.potions += 2;
      this.recalcStats();
      if (b.extra === 'heal') this.player.hp = this.player.maxHp;
      this.flashAround(1, '#5fd3c4');
      this.sfx('levelup');
      this.msg(`${b.name}: ${b.desc}.`, '#5fd3c4');
    } else {
      this.msg('Du lässt den Schrein unberührt.', '#8a8296');
    }
    this.endTurn();
  }

  wait() {
    if (this.state !== 'playing' || this.shrineChoice || this.townOpen) return;
    this.travel = null;
    this.endTurn();
  }

  /**
   * Click / tap on a map tile. Tapping yourself waits (or descends on stairs), tapping an adjacent
   * monster attacks, anything else starts walking there automatically until something happens.
   */
  clickTile(x: number, y: number) {
    if (this.state !== 'playing' || this.shrineChoice || this.townOpen) return;
    if (this.travel) {
      // A tap while walking just stops.
      this.travel = null;
      this.onChange();
      return;
    }
    if (x === this.player.x && y === this.player.y) {
      if (this.onStairs) this.descend();
      else this.wait();
      return;
    }
    if (!this.inBounds(x, y) || !this.explored[this.idx(x, y)]) return;
    const m = this.monsterAt(x, y);
    const target = m && this.isVisible(m.x, m.y) ? m : undefined;
    if (target && this.dist(target, this.player) === 1) {
      this.doMove(target.x - this.player.x, target.y - this.player.y);
      return;
    }
    if (!this.isWalkable(x, y)) return;
    this.travel = { x, y, target };
    this.stepTravel();
  }

  /** Take one step of the current travel order. Stops on arrival, danger, or loot. */
  stepTravel() {
    const t = this.travel;
    if (!t) return;
    const stop = () => {
      this.travel = null;
      this.onChange();
    };
    if (this.state !== 'playing') return stop();
    if (t.target) {
      if (!this.monsters.includes(t.target) || !this.isVisible(t.target.x, t.target.y)) return stop();
      t.x = t.target.x;
      t.y = t.target.y;
      if (this.dist(t.target, this.player) === 1) {
        this.travel = null;
        this.doMove(t.x - this.player.x, t.y - this.player.y);
        return;
      }
    }
    if (this.player.x === t.x && this.player.y === t.y) return stop();
    let path = this.pathTo(t.x, t.y, t.target, true, true);
    if (path.length < 2) path = this.pathTo(t.x, t.y, t.target, true);
    // On the overworld you may head for places you've only heard of.
    if (path.length < 2 && !this.zone) path = this.pathTo(t.x, t.y, t.target, false, true);
    if (path.length < 2) return stop();
    const hpBefore = this.player.hp;
    this.doMove(path[1][0] - this.player.x, path[1][1] - this.player.y);
    if (!this.travel) return;
    if (this.player.hp < hpBefore || this.spottedNew || (this.player.x === t.x && this.player.y === t.y)) stop();
  }

  descend() {
    if (this.state !== 'playing' || this.shrineChoice || this.townOpen) return;
    this.travel = null;
    if (!this.onStairs) {
      this.fail('Hier ist keine Treppe.');
      this.onChange();
      return;
    }
    const t = this.map[this.idx(this.player.x, this.player.y)];
    if (t === T.Entrance) {
      const id = this.world?.sites.get(this.idx(this.player.x, this.player.y));
      if (id) this.enterSite(id);
      return;
    }
    if (t === T.StairsUp || !this.zone || this.zone.floor >= (this.site?.floors ?? 1)) {
      this.leaveSite();
      return;
    }
    this.zone.floor++;
    this.depth++;
    this.sfx('descend');
    if (this.depth > this.meta.bestDepth) {
      this.meta.bestDepth = this.depth;
      saveMeta(this.meta);
    }
    this.newLevel();
    const bonus = this.gainShards(this.depth);
    this.saveRun();
    this.msg(`${this.site!.name}, Ebene ${this.zone.floor}. (+${bonus} ◆)`, '#f6d55c');
    this.onChange();
  }

  private pickup() {
    const i = this.idx(this.player.x, this.player.y);
    if (this.potionsOnFloor.has(i)) {
      this.potionsOnFloor.delete(i);
      this.potions++;
      this.sfx('pickup');
      this.travel = null;
      this.msg('Du findest einen Heiltrank.', '#d98c8c');
    }
    const item = this.itemsOnFloor.get(i);
    if (item) {
      this.travel = null;
      this.sfx('pickup');
      const target = this.slotFor(item);
      if (!this.equipment[target]) {
        this.itemsOnFloor.delete(i);
        this.equipment[target] = item;
        this.recalcStats();
        this.msg(`Du legst ${item.name} an.`, RARITY[item.rarity].color);
      } else if (this.bag.length < this.bagSize) {
        this.itemsOnFloor.delete(i);
        this.bag.push(item);
        this.msg(`Aufgehoben: ${item.name} (${RARITY[item.rarity].name}).`, RARITY[item.rarity].color);
      } else {
        this.msg(`Dein Rucksack ist voll. ${item.name} bleibt liegen.`, '#8a8296');
      }
    }
  }

  // ---------- items ----------
  private isFreeForLoot(x: number, y: number) {
    const i = this.idx(x, y);
    return this.map[i] === T.Floor && !this.potionsOnFloor.has(i) && !this.itemsOnFloor.has(i);
  }

  /** Free floor tile at or next to (x, y) for a drop, or null. */
  private dropSpot(x: number, y: number) {
    for (let r = 0; r <= 2; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++)
          if (this.inBounds(x + dx, y + dy) && this.isFreeForLoot(x + dx, y + dy)) return [x + dx, y + dy];
    return null;
  }

  /** Which equipment slot an item goes into: a free ring slot, else the weaker ring. */
  slotFor(item: Item): EquipSlot {
    if (item.slot !== 'ring') return item.slot;
    const { ring1, ring2 } = this.equipment;
    if (!ring1) return 'ring1';
    if (!ring2) return 'ring2';
    return itemScore(ring2) < itemScore(ring1) ? 'ring2' : 'ring1';
  }

  /** Equip an item from the bag, swapping the currently worn one into the bag. Costs no turn. */
  equip(bagIndex: number) {
    if (this.state !== 'playing') return;
    const item = this.bag[bagIndex];
    if (!item) return;
    const target = this.slotFor(item);
    const old = this.equipment[target];
    this.equipment[target] = item;
    this.bag.splice(bagIndex, 1);
    if (old) this.bag.splice(bagIndex, 0, old);
    this.recalcStats();
    this.msg(`Du legst ${item.name} an.`, RARITY[item.rarity].color);
    this.onChange();
  }

  /** Drop an item from the bag onto the floor. */
  discard(bagIndex: number) {
    if (this.state !== 'playing') return;
    const item = this.bag[bagIndex];
    if (!item) return;
    this.bag.splice(bagIndex, 1);
    const spot = this.dropSpot(this.player.x, this.player.y);
    if (spot && !(spot[0] === this.player.x && spot[1] === this.player.y)) this.itemsOnFloor.set(this.idx(spot[0], spot[1]), item);
    this.msg(`Du lässt ${item.name} fallen.`, '#8a8296');
    this.onChange();
  }

  recalcStats() {
    const p = this.player;
    const g = sumStats(Object.values(this.equipment));
    const oldMax = p.maxHp;
    const at = this.attrs;
    const bl = this.blessings;
    const r = (id: string) => this.rank(id);
    p.atk = this.baseAtk + at.str + g.atk + bl.atk + TV.waffenAtk(r('waffenmeister'));
    p.def = this.baseDef + Math.floor(at.dex / 3) + g.def + bl.def + TV.schildwall(r('schildwall'));
    p.maxHp = Math.max(10, Math.round((this.baseMaxHp + 6 * at.con + g.hp + bl.hp) * (1 + TV.zaehigkeit(r('zaehigkeit')))));
    p.crit = 10 + 2 * at.dex + g.crit + bl.crit + TV.waffenCrit(r('waffenmeister'));
    p.leech = g.leech + bl.leech;
    p.ignite = g.burn + bl.ignite + TV.glutherz(r('glutherz')) + TV.brandmeister(r('brandmeister'));
    this.dodge = Math.min(40, g.dodge + TV.ausweichen(r('ausweichschritt')));
    this.regen = g.regen + TV.erholung(r('erholung'));
    this.thorns = g.thorns + TV.vergeltung(r('vergeltung'));
    this.dmgReduce = TV.felsenhaut(r('felsenhaut'));
    this.burnBonus = TV.glutherzBurn(r('glutherz')) + TV.glutherzBurn(r('brandmeister'));
    this.vsBurning = TV.feuersbrunst(r('feuersbrunst'));
    this.talentCdr = TV.zeitdehnung(r('zeitdehnung'));
    // Keep the same fraction of health so gear swaps can't be used to heal.
    if (oldMax > 0 && oldMax !== p.maxHp) p.hp = Math.max(1, Math.round((p.hp * p.maxHp) / oldMax));
    p.hp = Math.min(p.hp, p.maxHp);
  }

  // ---------- combat ----------
  private attack(a: Actor, d: Actor, mult = 1) {
    if (d.isPlayer && this.dodge > 0 && ROT.RNG.getUniform() * 100 < this.dodge) {
      this.floater(d.x, d.y, 'Ausgewichen', '#9fd8ff');
      this.msg(`Du weichst ${a.name} aus.`, '#9fd8ff');
      return;
    }
    if (a.isPlayer && this.abilityActive) mult *= this.willMult();
    if (a.isPlayer && d.burn > 0 && this.vsBurning) mult *= 1 + this.vsBurning;
    // Armour subtracts, but at least a quarter of the hit always gets through,
    // so stacking armour on every slot can't make you untouchable.
    const raw = Math.max(1, Math.round(a.atk * mult + ROT.RNG.getUniformInt(-1, 1)));
    let dmg = Math.max(1, Math.ceil(raw * 0.25), raw - d.def);
    if (d.isPlayer && this.dmgReduce) dmg = Math.max(1, Math.round(dmg * (1 - this.dmgReduce)));
    const crit = ROT.RNG.getUniform() * 100 < a.crit;
    if (crit) dmg = Math.round(dmg * 1.5);
    d.hp -= dmg;
    this.sfx(d.isPlayer ? 'hurt' : crit ? 'crit' : 'hit');
    this.floater(d.x, d.y, crit ? `${dmg}!` : `${dmg}`, d.isPlayer ? '#ff6b5b' : crit ? '#f6d55c' : '#ffffff');
    if (a.isPlayer) this.msg(`Du triffst ${d.name}: ${dmg} Schaden${crit ? ' (kritisch!)' : ''}.`);
    else this.msg(`${a.name} trifft dich: ${dmg} Schaden${crit ? ' (kritisch!)' : ''}.`, '#ff8a7a');
    if (!d.isPlayer) d.awake = true;
    if (a.leech > 0) {
      const healed = Math.min(a.maxHp - a.hp, Math.round((dmg * a.leech) / 100));
      if (healed > 0) {
        a.hp += healed;
        this.floater(a.x, a.y, `+${healed}`, '#5fae4e');
      }
    }
    if (d.hp > 0 && a.ignite > 0 && ROT.RNG.getUniform() * 100 < a.ignite) {
      d.burn = 3;
      if (a.isPlayer) this.msg(`${d.name} fängt Feuer!`, '#e67e22');
    }
    if (d.hp <= 0) this.kill(d, a.name);
  }

  private kill(d: Actor, by: string) {
    if (d.isPlayer) {
      this.die(by);
      return;
    }
    this.monsters = this.monsters.filter((m) => m !== d);
    this.sfx('kill');
    this.bones.add(this.idx(d.x, d.y));
    this.kills++;
    const shards = this.gainShards(Math.max(d.xp >= 4 ? 1 : 0, Math.round(d.xp / 6)) + (d.boss ? 10 : d.elite ? 2 : 0));
    this.msg(`${d.name} zerfällt zu Asche. (+${d.xp} EP${shards ? `, +${shards} ◆` : ''})`, '#e6b35c');
    this.gold += Math.max(1, Math.round(d.xp / 3)) + (d.boss ? 25 : 0);
    this.gainXp(d.xp);
    this.dropLoot(d);
    const site = this.site;
    if (site) {
      for (const q of this.quests) if (q.state === 'active' && q.kind === 'hunt' && q.site === site.id && q.progress < q.goal) q.progress++;
    }
    if (d.boss && site && !this.cleared.includes(site.id)) {
      this.cleared.push(site.id);
      for (const q of this.quests) if (q.state === 'active' && (q.kind === 'boss' || q.kind === 'clear') && q.site === site.id) q.progress = q.goal;
      const bonus = this.gainShards(site.kind === 'main' ? 10 + this.depth : 4);
      this.banner = { text: `${site.name} befreit`, sub: 'Der Ausgang führt zurück in die Oberwelt.', color: '#f6d55c', age: 0 };
      this.msg(`${site.name} ist befreit! (+${bonus} ◆) Neue Gefahren erwachen in der Glutsenke.`, '#f6d55c');
      if (site.id === 'leere') this.win();
    }
    if (d.traits?.includes('explode')) this.explode(d);
  }

  private explode(d: Actor) {
    const dmg = 5 + this.depth;
    this.sfx('fire');
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) this.flash(d.x + dx, d.y + dy, '#ff8a4a');
    this.msg(`${d.name} explodiert!`, '#ff8a4a');
    if (this.dist(d, this.player) <= 1) this.damagePlayer(Math.max(1, dmg - this.player.def), 'einer Explosion', '#ff8a4a');
    for (const m of [...this.monsters]) {
      if (this.dist(d, m) > 1 || m.traits.includes('fireImmune')) continue;
      m.hp -= dmg;
      this.floater(m.x, m.y, `${dmg}`, '#ff8a4a');
      if (m.hp <= 0) this.kill(m, 'Explosion');
    }
  }

  private gainShards(n: number) {
    const total = Math.round(n * (1 + 0.2 * rank(this.meta, 'greed')));
    this.shards += total;
    return total;
  }

  private dropLoot(d: Actor) {
    const boss = !!d.boss;
    const chance = boss ? 1 : d.elite ? 0.6 : d.sprite === 'brute' || d.sprite === 'slag' ? 0.25 : 0.12;
    if (ROT.RNG.getUniform() < chance) {
      const spot = this.dropSpot(d.x, d.y);
      if (spot) {
        const item = randomItem(this.depth, boss ? 2 : d.elite ? 1 : 0, rank(this.meta, 'luck'));
        this.itemsOnFloor.set(this.idx(spot[0], spot[1]), item);
        this.floater(spot[0], spot[1], RARITY[item.rarity].name, RARITY[item.rarity].color);
      }
    }
    if (ROT.RNG.getUniform() < 0.08) {
      const spot = this.dropSpot(d.x, d.y);
      if (spot) this.potionsOnFloor.add(this.idx(spot[0], spot[1]));
    }
  }

  private gainXp(xp: number) {
    this.player.xp += xp;
    while (this.player.xp >= this.xpNext) {
      this.player.xp -= this.xpNext;
      this.level++;
      this.xpNext = Math.round(this.xpNext * 1.5);
      this.baseMaxHp += 4;
      this.freePoints += POINTS_PER_LEVEL;
      this.talentPoints += TALENT_POINTS_PER_LEVEL;
      this.recalcStats();
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.3));
      this.floater(this.player.x, this.player.y, 'STUFE!', '#f6d55c');
      this.sfx('levelup');
      this.msg(`Stufe ${this.level} erreicht! ${POINTS_PER_LEVEL} Attributpunkte und ${TALENT_POINTS_PER_LEVEL} Talentpunkt unter „Held“.`, '#f6d55c');
    }
  }

  // ---------- saving ----------
  hasSavedRun() {
    try {
      return !!localStorage.getItem(RUN_KEY);
    } catch {
      return false;
    }
  }

  /** Short description of the saved run for menus, e.g. "Funkenweber, Tiefe 3". */
  savedRunInfo() {
    try {
      const d = JSON.parse(localStorage.getItem(RUN_KEY) ?? 'null');
      if (!d) return null;
      const cls = CLASSES.find((c) => c.id === d.classId) ?? CLASSES[0];
      const where = d.worldSeed ? (d.zone ? siteById(d.zone.site)?.name ?? 'Dungeon' : 'Oberwelt') : `Tiefe ${d.depth}`;
      return `${cls.name}, ${where}, Stufe ${d.level}`;
    } catch {
      return null;
    }
  }

  saveRun() {
    if (this.state !== 'playing') return;
    const data = {
      classId: this.classDef.id,
      map: Array.from(this.map), explored: Array.from(this.explored), floorVariant: Array.from(this.floorVariant),
      bones: [...this.bones], potionsOnFloor: [...this.potionsOnFloor], itemsOnFloor: [...this.itemsOnFloor],
      monsters: this.monsters, player: this.player, equipment: this.equipment, bag: this.bag,
      zone: this.zone, worldSeed: this.worldSeed, cleared: this.cleared, gold: this.gold, quests: this.quests, shop: this.shop,
      worldExplored: Array.from(this.zone ? this.worldExplored : this.explored),
      talents: this.talents, talentPoints: this.talentPoints, slots: this.slots, talentCd: this.talentCd,
      potions: this.potions, depth: this.depth, level: this.level, xpNext: this.xpNext, kills: this.kills,
      turn: this.turn, shards: this.shards, baseAtk: this.baseAtk, baseDef: this.baseDef, baseMaxHp: this.baseMaxHp,
      attrs: this.attrs, freePoints: this.freePoints,
      trapsHidden: [...this.trapsHidden], trapsRevealed: [...this.trapsRevealed], blessings: this.blessings, blessingIds: this.blessingIds,
      log: this.log.slice(-20),
    };
    try {
      localStorage.setItem(RUN_KEY, JSON.stringify(data));
    } catch {
      // storage full or disabled: the run just can't be resumed
    }
  }

  /** Restore the saved run. Returns false if there is none or it is unreadable. */
  loadRun() {
    try {
      const d = JSON.parse(localStorage.getItem(RUN_KEY) ?? 'null');
      if (!d) return false;
      this.classDef = CLASSES.find((c) => c.id === d.classId) ?? CLASSES[0];
      this.map = Uint8Array.from(d.map);
      this.explored = Uint8Array.from(d.explored);
      this.floorVariant = Uint8Array.from(d.floorVariant);
      this.bones = new Set(d.bones);
      this.potionsOnFloor = new Set(d.potionsOnFloor);
      this.itemsOnFloor = new Map(d.itemsOnFloor);
      const fix = (a: Actor) => Object.assign({ poison: 0, traits: [], cd: 0, summons: 0, stun: 0 }, a);
      this.monsters = d.monsters.map(fix);
      this.player = fix(d.player);
      this.equipment = { ...emptyEquipment(), ...d.equipment };
      this.bag = d.bag;
      Object.assign(this, {
        potions: d.potions, depth: d.depth, level: d.level, xpNext: d.xpNext, kills: d.kills, turn: d.turn,
        shards: d.shards, baseAtk: d.baseAtk, baseDef: d.baseDef, baseMaxHp: d.baseMaxHp, log: d.log ?? [],
        attrs: d.attrs ?? { str: 0, con: 0, dex: 0, wil: 0 }, freePoints: d.freePoints ?? 0,
        trapsHidden: new Set(d.trapsHidden ?? []), trapsRevealed: new Set(d.trapsRevealed ?? []),
        blessings: { ...NO_BLESSINGS, ...(d.blessings ?? {}) }, blessingIds: d.blessingIds ?? [], shrineChoice: null,
      });
      this.floaters = [];
      this.flashes = [];
      this.travel = null;
      this.abandoned = false;
      this.state = 'playing';
      if (d.worldSeed) {
        this.zone = d.zone;
        this.worldSeed = d.worldSeed;
        this.cleared = d.cleared ?? [];
        this.gold = d.gold ?? 0;
        this.quests = d.quests ?? [];
        this.shop = d.shop ?? [];
        this.worldExplored = Uint8Array.from(d.worldExplored ?? []);
      } else {
        // Saves from before the overworld: map the old depth onto the matching dungeon.
        const tier = Math.min(3, Math.floor((this.depth - 1) / 3));
        this.worldSeed = ROT.RNG.getUniformInt(1, 2 ** 30);
        this.cleared = SITES.filter((s) => s.kind === 'main').slice(0, tier).map((s) => s.id);
        this.zone = { site: SITES.filter((s) => s.kind === 'main')[tier].id, floor: Math.min(3, ((this.depth - 1) % 3) + 1) };
        this.gold = 0;
        this.quests = [];
        this.shop = [];
        this.worldExplored = new Uint8Array(MAP_W * MAP_H);
      }
      if (this.worldExplored.length !== MAP_W * MAP_H) this.worldExplored = new Uint8Array(MAP_W * MAP_H);
      this.world = generateWorld(this.worldSeed);
      syncQuestIds(this.quests);
      this.townOpen = false;
      if (d.talents) {
        this.talents = d.talents;
        this.talentPoints = d.talentPoints ?? 0;
        this.slots = d.slots;
        this.talentCd = d.talentCd ?? {};
      } else {
        // Saves from before talents: starting talents plus the points earned so far.
        this.startTalents();
        this.talentPoints = TALENT_POINTS_START + (this.level - 1) * TALENT_POINTS_PER_LEVEL;
      }
      this.rebuildAbilities();
      this.recalcStats();
      this.computeFov();
      this.seenMonsters = new Set(this.monsters.filter((m) => this.isVisible(m.x, m.y)));
      this.msg('Lauf fortgesetzt.', '#f6d55c');
      this.onChange();
      return true;
    } catch {
      this.clearSavedRun();
      return false;
    }
  }

  clearSavedRun() {
    try {
      localStorage.removeItem(RUN_KEY);
    } catch {
      // ignore
    }
  }

  /** Save and leave the run (e.g. to visit the camp). */
  suspendRun() {
    if (this.state !== 'playing') return;
    this.saveRun();
    this.travel = null;
    this.state = 'title';
    this.onChange();
  }

  /** Give up the current run: counts as a death, shards are kept. */
  abandonRun() {
    if (this.state !== 'playing') return;
    this.travel = null;
    this.abandoned = true;
    this.die('Aufgabe');
    this.onChange();
  }

  private die(by: string) {
    this.state = 'dead';
    this.sfx('gameover');
    this.deathCause = by;
    this.meta.totalKills += this.kills;
    this.meta.shards += this.shards;
    this.clearSavedRun();
    if (this.level > this.meta.bestLevel) this.meta.bestLevel = this.level;
    saveMeta(this.meta);
    if (this.abandoned) this.msg('Du hast den Lauf aufgegeben.', '#ff6b5b');
    else this.msg(`Du wurdest von ${by} getötet.`, '#ff6b5b');
  }

  // ---------- turn processing ----------
  private endTurn() {
    this.turn++;
    for (const id of Object.keys(this.talentCd)) if (this.talentCd[id] > 0) this.talentCd[id]--;
    this.computeFov();
    for (const m of [...this.monsters]) {
      if (this.state !== 'playing') break;
      if (!this.monsters.includes(m)) continue;
      this.monsterAct(m);
    }
    this.playerStatus();
    this.computeFov();
    this.spotTraps();
    // Note newly spotted monsters so auto-walking can stop.
    this.spottedNew = false;
    const seen = new Set(this.monsters.filter((m) => this.canSee(m)));
    for (const m of seen) {
      if (!this.seenMonsters.has(m)) {
        this.spottedNew = true;
        if (this.travel && m !== this.travel.target) this.msg(`Du entdeckst: ${m.name}.`, '#e6b35c');
      }
    }
    this.seenMonsters = seen;
    if (this.state === 'playing') this.saveRun();
    this.onChange();
  }

  private playerStatus() {
    const p = this.player;
    if (this.state !== 'playing') return;
    if (this.regen > 0 && this.turn % 3 === 0 && p.hp < p.maxHp) {
      p.hp = Math.min(p.maxHp, p.hp + this.regen);
    }
    if (p.burn > 0) {
      p.burn--;
      this.damagePlayer(2 + Math.floor(this.depth / 3), 'Feuer', '#ff8a4a');
    }
    if (this.state === 'playing' && p.poison > 0) {
      p.poison--;
      this.damagePlayer(1 + Math.floor(this.depth / 3), 'Gift', '#7fbf6a');
    }
  }

  /** Hidden traps close to the player may be noticed. */
  private spotTraps() {
    for (const i of [...this.trapsHidden]) {
      const x = i % MAP_W;
      const y = Math.floor(i / MAP_W);
      if (this.visible[i] && this.dist({ x, y }, this.player) <= 2 && ROT.RNG.getUniform() < 0.35) {
        this.trapsHidden.delete(i);
        this.trapsRevealed.add(i);
        this.travel = null;
        this.msg('Du bemerkst eine Falle im Boden.', '#ece6d6');
      }
    }
  }

  private monsterAct(m: Actor) {
    if (m.burn > 0 && !m.traits.includes('fireImmune')) {
      m.burn--;
      const dmg = 2 + Math.floor(this.depth / 2) + this.burnBonus;
      m.hp -= dmg;
      this.floater(m.x, m.y, `${dmg}`, '#e67e22');
      if (m.hp <= 0) {
        this.kill(m, 'Feuer');
        return;
      }
    } else if (m.burn > 0) m.burn = 0;
    if (m.stun > 0) {
      m.stun--;
      return;
    }
    this.monsterTurn(m);
    if (m.traits.includes('fast') && this.monsters.includes(m) && this.state === 'playing' && m.stun === 0) this.monsterTurn(m);
  }

  private monsterTurn(m: Actor) {
    const seen = this.isVisible(m.x, m.y);
    const d = this.dist(m, this.player);
    if (!m.awake && seen && d <= 7) {
      m.awake = true;
      if (m.boss) this.msg(`${m.name} erhebt sich!`, '#e67e22');
    }
    if (!m.awake) return;
    m.cd++;
    const p = this.player;

    // Summoners call allies every few turns.
    if (m.traits.includes('summoner') && m.summon && seen && m.cd >= 5 && m.summons < (m.boss ? 6 : 3)) {
      const spot = this.freeNeighbour(m.x, m.y);
      if (spot) {
        const minion = this.spawn(MONSTERS[m.summon], spot[0], spot[1], false);
        minion.awake = true;
        minion.xp = Math.max(1, Math.round(minion.xp / 2));
        m.cd = 0;
        m.summons++;
        this.flash(spot[0], spot[1], '#8e44ad');
        this.sfx('zap');
        this.msg(`${m.name} ruft ${minion.name} herbei!`, '#c084fc');
        return;
      }
    }
    // Blinkers step out of the shadows next to the player.
    if (m.traits.includes('blink') && m.cd >= 4 && d > 2 && d <= 9) {
      const spot = this.freeNeighbour(p.x, p.y);
      if (spot) {
        this.flash(m.x, m.y, '#4a235a');
        m.x = spot[0];
        m.y = spot[1];
        m.cd = 0;
        this.flash(m.x, m.y, '#8e44ad');
        this.sfx('blink');
        this.msg(`${m.name} taucht neben dir aus den Schatten auf!`, '#c084fc');
        this.travel = null;
        return;
      }
    }
    if (m.traits.includes('aura') && d === 1 && p.burn < 2) {
      p.burn = 2;
      this.msg(`Die Hitze von ${m.name} versengt dich.`, '#ff8a4a');
    }

    if (m.ai === 'ranged' && seen && d > 1 && d <= m.range) {
      this.flash(p.x, p.y, m.traits.includes('poison') ? '#4f8a3a' : '#8e44ad');
      this.sfx('zap');
      this.attack(m, p, 1);
      this.applyOnHit(m);
      return;
    }
    if (d === 1) {
      this.attack(m, p);
      this.applyOnHit(m);
      if (this.thorns > 0 && this.state === 'playing' && m.hp > 0) {
        m.hp -= this.thorns;
        this.floater(m.x, m.y, `${this.thorns}`, '#9fd86a');
        if (m.hp <= 0) this.kill(m, 'Dornen');
      }
      return;
    }
    const fireOk = m.traits.includes('fireImmune');
    const astar = new ROT.Path.AStar(
      p.x, p.y,
      (x, y) => {
        if (!this.isWalkable(x, y)) return false;
        if (x === p.x && y === p.y) return true;
        if (!fireOk && this.map[this.idx(x, y)] === T.Lava) return false;
        const o = this.monsterAt(x, y);
        return !o || o === m;
      },
      { topology: 8 },
    );
    const path: [number, number][] = [];
    astar.compute(m.x, m.y, (x, y) => path.push([x, y]));
    if (path.length >= 2) {
      const [nx, ny] = path[1];
      if (!(nx === p.x && ny === p.y) && !this.monsterAt(nx, ny)) {
        m.x = nx;
        m.y = ny;
      }
    }
  }

  private applyOnHit(m: Actor) {
    if (this.state !== 'playing') return;
    if (m.traits.includes('poison') && this.player.poison < 3) {
      this.player.poison = 3;
      this.msg('Du bist vergiftet!', '#7fbf6a');
    }
  }

  private freeNeighbour(x: number, y: number): [number, number] | null {
    const opts: [number, number][] = [];
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const nx = x + dx;
        const ny = y + dy;
        if ((dx || dy) && this.map[this.idx(nx, ny)] === T.Floor && !this.monsterAt(nx, ny) && !(nx === this.player.x && ny === this.player.y))
          opts.push([nx, ny]);
      }
    return opts.length ? ROT.RNG.getItem(opts)! : null;
  }

  // ---------- effects ----------
  private floater(x: number, y: number, text: string, color: string) {
    this.floaters.push({ x, y, text, color, age: 0 });
  }
  private flash(x: number, y: number, color: string) {
    this.flashes.push({ x, y, color, age: 0 });
  }

  willMult() {
    return 1 + 0.05 * this.attrs.wil + TV.funkenfokus(this.rank('funkenfokus'));
  }

  /** Spend one free attribute point. Costs no turn. */
  raiseAttr(id: Attr) {
    if (this.state !== 'playing' || this.freePoints <= 0) return;
    this.freePoints--;
    const oldMax = this.player.maxHp;
    const oldHp = this.player.hp;
    this.attrs[id]++;
    this.recalcStats();
    // Constitution gains are added as real health, not just a higher cap.
    this.player.hp = Math.min(this.player.maxHp, oldHp + Math.max(0, this.player.maxHp - oldMax));
    this.sfx('buy');
    this.saveRun();
    this.onChange();
  }

  /** The player's sprite with all worn equipment drawn on. */
  playerSprite() {
    const e = this.equipment;
    return composePlayer({
      classId: this.classDef.id,
      weapon: baseOf(e.weapon),
      armor: baseOf(e.armor),
      armorRarity: e.armor?.rarity,
      helm: baseOf(e.helm),
      amulet: baseOf(e.amulet),
      gloves: baseOf(e.gloves),
      boots: baseOf(e.boots),
      amuletRarity: e.amulet?.rarity,
    });
  }

  // ---------- minimap ----------
  /** Draws the explored map at `px` pixels per tile; important points are drawn larger. */
  drawMinimap(ctx: CanvasRenderingContext2D, px: number, blink: boolean) {
    const W = MAP_W * px;
    const H = MAP_H * px;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(11, 9, 16, 0.78)';
    ctx.fillRect(0, 0, W, H);
    if (!this.player) return;
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const i = this.idx(x, y);
        if (!this.explored[i]) continue;
        const t = this.map[i];
        const world: Record<number, string> = { [T.Grass]: '#34482a', [T.Tree]: '#1f3018', [T.Water]: '#2a4a70', [T.Mountain]: '#5a5560', [T.Road]: '#8a7454', [T.Town]: '#e6b35c', [T.Entrance]: '#34482a' };
        ctx.fillStyle = world[t] ?? (t === T.Wall ? '#2a2431' : t === T.Swamp ? '#3f6b33' : t === T.Lava ? '#c0392b' : this.visible[i] ? '#8f87a0' : '#575066');
        ctx.fillRect(x * px, y * px, px, px);
      }
    }
    // Camera frame.
    const { cx, cy } = this.camera();
    ctx.strokeStyle = 'rgba(207, 198, 184, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx * px + 0.5, cy * px + 0.5, this.viewW * px - 1, this.viewH * px - 1);

    const mark = (x: number, y: number, color: string, size = 3) => {
      const off = Math.floor((size - 1) / 2);
      ctx.fillStyle = '#0b0910';
      ctx.fillRect((x - off) * px - 1, (y - off) * px - 1, size * px + 2, size * px + 2);
      ctx.fillStyle = color;
      ctx.fillRect((x - off) * px, (y - off) * px, size * px, size * px);
    };
    for (let i = 0; i < this.map.length; i++) {
      if (this.map[i] === T.Stairs && this.explored[i]) mark(i % MAP_W, Math.floor(i / MAP_W), '#f6d55c');
      if (this.map[i] === T.Shrine && this.explored[i]) mark(i % MAP_W, Math.floor(i / MAP_W), '#5fd3c4', 2);
      if (this.map[i] === T.StairsUp && this.explored[i]) mark(i % MAP_W, Math.floor(i / MAP_W), '#9fd86a', 2);
      if (this.map[i] === T.Town && this.explored[i]) mark(i % MAP_W, Math.floor(i / MAP_W), '#f6d55c', 4);
      if (this.map[i] === T.Entrance && this.explored[i]) {
        const site = siteById(this.world?.sites.get(i) ?? '');
        mark(i % MAP_W, Math.floor(i / MAP_W), site && !this.cleared.includes(site.id) ? site.biome.color : '#6b6580', site?.kind === 'main' ? 3 : 2);
      }
    }
    for (const i of this.potionsOnFloor) if (this.explored[i]) mark(i % MAP_W, Math.floor(i / MAP_W), '#e0505a', 2);
    for (const [i, it] of this.itemsOnFloor) if (this.explored[i]) mark(i % MAP_W, Math.floor(i / MAP_W), RARITY[it.rarity].color, 2);
    for (const m of this.monsters) {
      if (this.canSee(m)) mark(m.x, m.y, m.boss ? '#ff2a2a' : m.elite ?? '#d9443a', m.boss ? 3 : 2);
    }
    mark(this.player.x, this.player.y, blink ? '#ffffff' : '#e67e22');
  }

  // ---------- rendering ----------
  private drawWorldTile(ctx: CanvasRenderingContext2D, t: number, i: number, px: number, py: number, frame: number) {
    if (t === T.Water) {
      ctx.fillStyle = (frame + (i % 3)) % 3 === 0 ? '#22405e' : '#1d3550';
      ctx.fillRect(px, py, TILE, TILE);
      if ((i + frame) % 5 === 0) {
        ctx.fillStyle = '#3c6a92';
        ctx.fillRect(px + TILE * 0.25, py + TILE * 0.5, TILE * 0.4, TILE / 8);
      }
      return;
    }
    ctx.fillStyle = t === T.Road ? '#4d3f2e' : '#26331e';
    ctx.fillRect(px, py, TILE, TILE);
    if (t === T.Road) {
      ctx.fillStyle = '#5e4e39';
      if (this.floorVariant[i] < 2) ctx.fillRect(px + TILE * 0.5, py + TILE * 0.25, TILE / 8, TILE / 8);
      return;
    }
    if (this.floorVariant[i] === 0) ctx.drawImage(SPRITES.grass1, px, py, TILE, TILE);
    const over = t === T.Tree ? SPRITES.tree : t === T.Mountain ? SPRITES.mountain : t === T.Town ? SPRITES.town : t === T.Entrance ? SPRITES.entrance : null;
    if (over) ctx.drawImage(over, px, py, TILE, TILE);
    if (t === T.Entrance) {
      const id = this.world?.sites.get(i);
      const site = id ? siteById(id) : undefined;
      if (site) {
        // A coloured banner shows which kind of place it is; grey once cleared.
        ctx.fillStyle = this.cleared.includes(site.id) ? '#6b6580' : site.biome.color;
        ctx.fillRect(px + TILE * 0.75, py, TILE / 8, TILE * 0.45);
        ctx.fillRect(px + TILE * 0.5, py, TILE * 0.25, TILE * 0.18);
      }
    }
  }

  camera() {
    const cx = Math.max(0, Math.min(MAP_W - this.viewW, this.player.x - Math.floor(this.viewW / 2)));
    const cy = Math.max(0, Math.min(MAP_H - this.viewH, this.player.y - Math.floor(this.viewH / 2)));
    return { cx, cy };
  }

  draw(ctx: CanvasRenderingContext2D, dt: number) {
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0b0910';
    ctx.fillRect(0, 0, this.viewW * TILE, this.viewH * TILE);
    if (!this.player) return;
    const { cx, cy } = this.camera();
    const tiles = biomeTiles(this.biome.id);
    const frame = Math.floor(performance.now() / 500);

    for (let vy = 0; vy < this.viewH; vy++) {
      for (let vx = 0; vx < this.viewW; vx++) {
        const x = cx + vx;
        const y = cy + vy;
        const i = this.idx(x, y);
        if (!this.explored[i]) continue;
        const px = vx * TILE;
        const py = vy * TILE;
        const t = this.map[i];
        const floor = tiles.floors[this.floorVariant[i]];
        if (t >= T.Grass && t <= T.Entrance) {
          this.drawWorldTile(ctx, t, i, px, py, frame);
        } else if (t === T.Wall) ctx.drawImage(tiles.wall, px, py, TILE, TILE);
        else if (t === T.Swamp) ctx.drawImage(tiles.swamp[(frame + (i % 2)) % 2], px, py, TILE, TILE);
        else if (t === T.Lava) ctx.drawImage(tiles.lava[(frame + (i % 3)) % 3], px, py, TILE, TILE);
        else {
          ctx.drawImage(floor, px, py, TILE, TILE);
          if (t === T.Stairs) ctx.drawImage(SPRITES.stairs, px, py, TILE, TILE);
          if (t === T.StairsUp) ctx.drawImage(SPRITES.stairsUp, px, py, TILE, TILE);
          if (t === T.Shrine) ctx.drawImage(SPRITES.shrine, px, py, TILE, TILE);
          if (t === T.ShrineUsed) ctx.drawImage(SPRITES.shrineUsed, px, py, TILE, TILE);
        }
        if (this.trapsRevealed.has(i)) ctx.drawImage(SPRITES.trap, px, py, TILE, TILE);
        if (this.bones.has(i)) ctx.drawImage(SPRITES.bones, px, py, TILE, TILE);
        if (this.visible[i]) {
          if (this.potionsOnFloor.has(i)) ctx.drawImage(SPRITES.potion, px, py, TILE, TILE);
          const item = this.itemsOnFloor.get(i);
          if (item) {
            ctx.fillStyle = RARITY[item.rarity].color;
            ctx.globalAlpha = 0.28;
            ctx.beginPath();
            ctx.ellipse(px + TILE / 2, py + TILE * 0.78, TILE * 0.42, TILE * 0.18, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
            ctx.drawImage(SPRITES[item.slot], px, py, TILE, TILE);
          }
        } else {
          ctx.fillStyle = 'rgba(11, 9, 16, 0.6)';
          ctx.fillRect(px, py, TILE, TILE);
        }
      }
    }

    const toScreen = (x: number, y: number) => [(x - cx) * TILE, (y - cy) * TILE];

    for (const m of this.monsters) {
      if (!this.canSee(m)) continue;
      const [px, py] = toScreen(m.x, m.y);
      if (m.elite || m.boss) {
        const pulse = 0.25 + 0.1 * Math.sin(performance.now() / 250);
        ctx.fillStyle = m.elite ?? '#ff2a2a';
        ctx.globalAlpha = pulse;
        ctx.beginPath();
        ctx.ellipse(px + TILE / 2, py + TILE * 0.6, TILE * 0.5, TILE * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (m.traits.includes('stealth')) ctx.globalAlpha = 0.7;
      ctx.drawImage(SPRITES[m.sprite], px, py, TILE, TILE);
      ctx.globalAlpha = 1;
      if (m.burn > 0) {
        ctx.fillStyle = 'rgba(230, 126, 34, 0.25)';
        ctx.fillRect(px, py, TILE, TILE);
      }
      if (m.stun > 0) {
        ctx.fillStyle = '#f6d55c';
        ctx.fillRect(px + 4, py + 2, 4, 4);
        ctx.fillRect(px + TILE - 8, py + 2, 4, 4);
      }
      if (m.hp < m.maxHp) {
        ctx.fillStyle = '#1a1420';
        ctx.fillRect(px + 2, py - 4, TILE - 4, 4);
        ctx.fillStyle = '#c0392b';
        ctx.fillRect(px + 2, py - 4, Math.max(0, ((TILE - 4) * m.hp) / m.maxHp), 4);
      }
    }

    if (this.travel) {
      const [px, py] = toScreen(this.travel.x, this.travel.y);
      ctx.strokeStyle = 'rgba(246, 213, 92, 0.7)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
    }

    if (this.state !== 'dead') {
      const [px, py] = toScreen(this.player.x, this.player.y);
      // Epic gear gives the player a faint violet glow.
      if (Object.values(this.equipment).some((it) => it && it.rarity === 3)) {
        const pulse = 0.18 + 0.08 * Math.sin(performance.now() / 300);
        ctx.fillStyle = `rgba(192, 132, 252, ${pulse})`;
        ctx.beginPath();
        ctx.ellipse(px + TILE / 2, py + TILE * 0.55, TILE * 0.5, TILE * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.drawImage(this.playerSprite(), px, py, TILE, TILE);
      if (this.player.poison > 0 || this.player.burn > 0) {
        ctx.fillStyle = this.player.burn > 0 ? 'rgba(255, 138, 74, 0.28)' : 'rgba(127, 191, 106, 0.3)';
        ctx.fillRect(px, py, TILE, TILE);
      }
    }

    // Short-lived tile flashes (ability hits, ranged attacks).
    for (const f of this.flashes) {
      f.age += dt;
      const [px, py] = toScreen(f.x, f.y);
      ctx.globalAlpha = Math.max(0, 0.6 * (1 - f.age / 0.3));
      ctx.fillStyle = f.color;
      ctx.fillRect(px, py, TILE, TILE);
    }
    ctx.globalAlpha = 1;
    this.flashes = this.flashes.filter((f) => f.age < 0.3);

    // Floating damage numbers.
    ctx.font = 'bold 14px "Courier New", monospace';
    ctx.textAlign = 'center';
    for (const f of this.floaters) {
      f.age += dt;
      const [px, py] = toScreen(f.x, f.y);
      const rise = f.age * 28;
      ctx.globalAlpha = Math.max(0, 1 - f.age / 0.9);
      ctx.fillStyle = '#000';
      ctx.fillText(f.text, px + TILE / 2 + 1, py + 6 - rise + 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, px + TILE / 2, py + 6 - rise);
    }
    ctx.globalAlpha = 1;
    this.floaters = this.floaters.filter((f) => f.age < 0.9);

    // Area / boss banner.
    if (this.banner) {
      const b = this.banner;
      b.age += dt;
      const W = this.viewW * TILE;
      const H = this.viewH * TILE;
      const a = b.age < 0.4 ? b.age / 0.4 : b.age > 3 ? Math.max(0, 1 - (b.age - 3) / 0.8) : 1;
      // Lower third, clear of the minimap and the player in the centre.
      const top = Math.round(H * 0.64);
      const size = Math.min(26, Math.floor((W - 24) / (b.text.length * 0.62)));
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(11, 9, 16, 0.8)';
      ctx.fillRect(0, top, W, TILE * 1.9);
      ctx.textAlign = 'center';
      ctx.fillStyle = b.color;
      ctx.font = `bold ${size}px "Courier New", monospace`;
      ctx.fillText(b.text.toUpperCase(), W / 2, top + TILE * 0.95);
      ctx.fillStyle = '#cfc6b8';
      ctx.font = '12px "Courier New", monospace';
      ctx.fillText(b.sub, W / 2, top + TILE * 1.55, W - 12);
      ctx.globalAlpha = 1;
      if (b.age > 3.8) this.banner = null;
    }
  }
}
