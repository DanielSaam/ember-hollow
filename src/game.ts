import * as ROT from 'rot-js';
import { SPRITES, FLOORS, TILE, composePlayer } from './sprites';
import { loadMeta, saveMeta, rank, CLASSES, type Meta, type ClassDef } from './meta';
import type { Sfx } from './audio';
import { randomItem, starterWeapon, sumStats, baseOf, RARITY, type Item, type Slot } from './loot';

export const MAP_W = 60;
export const MAP_H = 40;
const FOV_RADIUS = 8;

const enum T {
  Floor = 0,
  Wall = 1,
  Stairs = 2,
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
  stun: number;
  crit: number; // % chance
  leech: number; // % of damage dealt healed
  ignite: number; // % chance to set the target on fire
}

export interface Ability {
  key: string;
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

interface MonsterDef {
  name: string;
  sprite: string;
  hp: number;
  atk: number;
  def: number;
  xp: number;
  ai: 'melee' | 'ranged';
  range?: number;
  minDepth: number;
  weight: number;
}

// Original bestiary of the Ember Hollow.
const MONSTERS: MonsterDef[] = [
  { name: 'Aschenratte', sprite: 'rat', hp: 6, atk: 3, def: 0, xp: 2, ai: 'melee', minDepth: 1, weight: 6 },
  { name: 'Knochenwicht', sprite: 'skeleton', hp: 12, atk: 5, def: 1, xp: 5, ai: 'melee', minDepth: 1, weight: 4 },
  { name: 'Glutkultist', sprite: 'cultist', hp: 9, atk: 4, def: 0, xp: 6, ai: 'ranged', range: 5, minDepth: 2, weight: 3 },
  { name: 'Moorschläger', sprite: 'brute', hp: 24, atk: 7, def: 2, xp: 12, ai: 'melee', minDepth: 3, weight: 2 },
];
const BOSS: MonsterDef = {
  name: 'Aschenkoloss', sprite: 'boss', hp: 70, atk: 10, def: 3, xp: 60, ai: 'melee', minDepth: 5, weight: 0,
};

export type GameState = 'title' | 'playing' | 'dead';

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
  equipment: Record<Slot, Item | null> = { weapon: null, armor: null, helm: null, amulet: null };
  bag: Item[] = [];
  readonly bagSize = 8;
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
  /** Visible map area in tiles; set by the UI depending on screen size. */
  viewW = 25;
  viewH = 15;
  /** Active tap-to-travel order, stepped by the UI on a timer. */
  travel: { x: number; y: number; target?: Actor } | null = null;
  private seenMonsters = new Set<Actor>();
  private spottedNew = false;
  onChange: () => void = () => {};
  sfx: (s: Sfx) => void = () => {};

  private fov = new ROT.FOV.PreciseShadowcasting((x, y) => this.inBounds(x, y) && this.map[this.idx(x, y)] !== T.Wall);

  // ---------- helpers ----------
  idx(x: number, y: number) {
    return y * MAP_W + x;
  }
  inBounds(x: number, y: number) {
    return x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
  }
  isWalkable(x: number, y: number) {
    return this.inBounds(x, y) && this.map[this.idx(x, y)] !== T.Wall;
  }
  monsterAt(x: number, y: number) {
    return this.monsters.find((m) => m.x === x && m.y === y);
  }
  dist(a: { x: number; y: number }, b: { x: number; y: number }) {
    return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  }
  isVisible(x: number, y: number) {
    return this.inBounds(x, y) && this.visible[this.idx(x, y)] === 1;
  }
  msg(text: string, color = '#cfc6b8') {
    this.log.push({ text, color });
    if (this.log.length > 60) this.log.shift();
  }
  get onStairs() {
    return this.map[this.idx(this.player.x, this.player.y)] === T.Stairs;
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
      isPlayer: true, ai: 'melee', range: 1, awake: true, burn: 0, stun: 0, crit: 10, leech: 0, ignite: 0,
    };
    this.baseAtk = cls.atk + up('atk');
    this.baseDef = cls.def + up('def');
    this.baseMaxHp = cls.hp + 6 * up('hp');
    this.player.hp = this.player.maxHp = this.baseMaxHp;
    this.equipment = { weapon: starterWeapon(), armor: null, helm: null, amulet: null };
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
    this.log = [];
    this.floaters = [];
    this.flashes = [];
    this.abilities = this.makeAbilities(cls.id);
    this.travel = null;
    this.seenMonsters.clear();
    this.state = 'playing';
    this.meta.runs++;
    saveMeta(this.meta);
    this.newLevel();
    this.msg(`Als ${cls.name} steigst du hinab in die Glutsenke. Finde die Treppe nach unten.`, '#f6d55c');
    this.onChange();
  }

  private newLevel() {
    this.map.fill(T.Wall);
    this.explored.fill(0);
    this.bones.clear();
    this.potionsOnFloor.clear();
    this.itemsOnFloor.clear();
    this.monsters = [];
    const digger = new ROT.Map.Digger(MAP_W, MAP_H, { dugPercentage: 0.35, roomWidth: [4, 9], roomHeight: [3, 7] });
    digger.create((x, y, v) => {
      this.map[this.idx(x, y)] = v ? T.Wall : T.Floor;
    });
    for (let i = 0; i < this.floorVariant.length; i++) this.floorVariant[i] = ROT.RNG.getUniformInt(0, FLOORS.length - 1);

    const rooms = digger.getRooms();
    const [sx, sy] = rooms[0].getCenter();
    this.player.x = sx;
    this.player.y = sy;

    // Stairs go in the room farthest from the start.
    let far = rooms[rooms.length - 1];
    let best = -1;
    for (const r of rooms) {
      const [cx, cy] = r.getCenter();
      const d = Math.abs(cx - sx) + Math.abs(cy - sy);
      if (d > best) {
        best = d;
        far = r;
      }
    }
    const [tx, ty] = far.getCenter();
    this.map[this.idx(tx, ty)] = T.Stairs;

    const others = rooms.filter((r) => r !== rooms[0]);
    const randomSpot = () => {
      for (let tries = 0; tries < 50; tries++) {
        const r = ROT.RNG.getItem(others)!;
        const x = ROT.RNG.getUniformInt(r.getLeft(), r.getRight());
        const y = ROT.RNG.getUniformInt(r.getTop(), r.getBottom());
        if (this.map[this.idx(x, y)] === T.Floor && !this.monsterAt(x, y) && this.isFreeForLoot(x, y)) return [x, y];
      }
      return null;
    };

    const pool = MONSTERS.filter((m) => m.minDepth <= this.depth);
    const weights: Record<string, number> = {};
    pool.forEach((m, i) => (weights[i] = m.weight));
    const count = 4 + this.depth * 2;
    for (let i = 0; i < count; i++) {
      const spot = randomSpot();
      if (!spot) continue;
      const def = pool[Number(ROT.RNG.getWeightedValue(weights))];
      this.spawn(def, spot[0], spot[1]);
    }
    if (this.depth % 5 === 0) {
      // A boss guards the stairs on every fifth depth.
      const spot = [tx, ty];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (this.map[this.idx(tx + dx, ty + dy)] === T.Floor) {
          spot[0] = tx + dx;
          spot[1] = ty + dy;
          break;
        }
      }
      this.spawn(BOSS, spot[0], spot[1]);
      this.msg('Ein tiefes Grollen erschüttert die Halle...', '#e67e22');
    }
    const potionCount = ROT.RNG.getUniformInt(1, 3);
    for (let i = 0; i < potionCount; i++) {
      const spot = randomSpot();
      if (spot) this.potionsOnFloor.add(this.idx(spot[0], spot[1]));
    }
    const itemCount = ROT.RNG.getUniformInt(1, 2);
    for (let i = 0; i < itemCount; i++) {
      const spot = randomSpot();
      if (spot) this.itemsOnFloor.set(this.idx(spot[0], spot[1]), randomItem(this.depth, 0, rank(this.meta, 'luck')));
    }
    this.computeFov();
    this.seenMonsters = new Set(this.monsters.filter((m) => this.isVisible(m.x, m.y)));
  }

  private spawn(def: MonsterDef, x: number, y: number) {
    const scale = 1 + 0.2 * (this.depth - 1);
    this.monsters.push({
      name: def.name, sprite: def.sprite, x, y,
      hp: Math.round(def.hp * scale), maxHp: Math.round(def.hp * scale),
      atk: Math.round(def.atk * (1 + 0.12 * (this.depth - 1))), def: def.def + Math.floor((this.depth - 1) / 3),
      xp: Math.round(def.xp * scale), isPlayer: false, ai: def.ai, range: def.range ?? 1, awake: false, burn: 0,
      stun: 0, crit: 8, leech: 0, ignite: 0,
    });
  }

  private computeFov() {
    this.visible.fill(0);
    this.fov.compute(this.player.x, this.player.y, FOV_RADIUS, (x, y) => {
      if (!this.inBounds(x, y)) return;
      const i = this.idx(x, y);
      this.visible[i] = 1;
      this.explored[i] = 1;
    });
  }

  // ---------- abilities ----------
  private makeAbilities(classId: string): Ability[] {
    type Def = Omit<Ability, 'key' | 'remaining'>;
    const lib: Record<string, Def> = {
      ansturm: {
        name: 'Ansturm', cooldown: 6,
        desc: 'Stürmt bis zu 4 Felder auf den nächsten Gegner zu und schlägt mit 160 % Schaden zu.',
        use: () => {
          const target = this.nearestVisibleMonster(5);
          if (!target) return this.fail('Kein Gegner in Reichweite.');
          if (this.dist(this.player, target) > 1) {
            const path = this.pathTo(target.x, target.y, target);
            if (path.length < 2 || path.length - 1 > 5) return this.fail('Der Weg ist versperrt.');
            const stop = path[path.length - 2];
            this.player.x = stop[0];
            this.player.y = stop[1];
            this.pickup();
          }
          this.flash(target.x, target.y, '#e67e22');
          this.sfx('charge');
          this.attack(this.player, target, 1.6);
          return true;
        },
      },
      flammenwirbel: {
        name: 'Flammenwirbel', cooldown: 8,
        desc: 'Trifft alle angrenzenden Gegner und setzt sie 3 Runden in Brand.',
        use: () => {
          const targets = this.monsters.filter((m) => this.dist(m, this.player) === 1);
          if (!targets.length) return this.fail('Keine Gegner neben dir.');
          this.flashAround(1, '#e67e22');
          this.sfx('fire');
          for (const t of targets) {
            this.attack(this.player, t, 1.0);
            if (t.hp > 0) t.burn = 3;
          }
          return true;
        },
      },
      glutbolzen: {
        name: 'Glutbolzen', cooldown: 4,
        desc: 'Schleudert einen Glutbolzen auf den nächsten sichtbaren Gegner (Reichweite 7, 110 % Schaden).',
        use: () => this.bolt(1.1),
      },
      glutbolzenMagier: {
        name: 'Glutbolzen', cooldown: 2,
        desc: 'Schleudert einen starken Glutbolzen auf den nächsten sichtbaren Gegner (Reichweite 7, 150 % Schaden).',
        use: () => this.bolt(1.5),
      },
      feuerring: {
        name: 'Feuerring', cooldown: 7,
        desc: 'Ein Flammenring trifft alle Gegner im Umkreis von 2 Feldern und setzt sie in Brand.',
        use: () => {
          const targets = this.monsters.filter((m) => this.dist(m, this.player) <= 2 && this.isVisible(m.x, m.y));
          if (!targets.length) return this.fail('Keine Gegner in der Nähe.');
          this.flashAround(2, '#e67e22');
          this.sfx('fire');
          for (const t of targets) {
            this.attack(this.player, t, 1.0);
            if (t.hp > 0) t.burn = 3;
          }
          return true;
        },
      },
      blinzeln: {
        name: 'Blinzeln', cooldown: 9,
        desc: 'Teleportiert dich 4 bis 6 Felder weit an die sicherste sichtbare Stelle.',
        use: () => {
          let best: [number, number] | null = null;
          let bestScore = -1;
          const p = this.player;
          for (let y = p.y - 6; y <= p.y + 6; y++)
            for (let x = p.x - 6; x <= p.x + 6; x++) {
              if (!this.isVisible(x, y) || this.map[this.idx(x, y)] === T.Wall || this.monsterAt(x, y)) continue;
              const d = this.dist({ x, y }, p);
              if (d < 4) continue;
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
        },
      },
      zweiterAtem: {
        name: 'Zweiter Atem', cooldown: 15,
        desc: 'Heilt 35 % deiner maximalen Lebenspunkte.',
        use: () => this.healAbility(0.35),
      },
      bollwerk: {
        name: 'Bollwerk', cooldown: 12,
        desc: 'Heilt 30 % deiner maximalen Lebenspunkte.',
        use: () => this.healAbility(0.3),
      },
      schildstoss: {
        name: 'Schildstoß', cooldown: 5,
        desc: 'Rammt einen angrenzenden Gegner mit dem Schild (120 % Schaden) und betäubt ihn 2 Runden.',
        use: () => {
          const target = this.monsters.find((m) => this.dist(m, this.player) === 1);
          if (!target) return this.fail('Kein Gegner neben dir.');
          this.flash(target.x, target.y, '#9aa4b0');
          this.attack(this.player, target, 1.2);
          if (target.hp > 0) this.stun(target, 2);
          return true;
        },
      },
      erdstampfer: {
        name: 'Erdstampfer', cooldown: 9,
        desc: 'Trifft alle angrenzenden Gegner (80 % Schaden) und betäubt sie 1 Runde.',
        use: () => {
          const targets = this.monsters.filter((m) => this.dist(m, this.player) === 1);
          if (!targets.length) return this.fail('Keine Gegner neben dir.');
          this.flashAround(1, '#8e5a3c');
          for (const t of targets) {
            this.attack(this.player, t, 0.8);
            if (t.hp > 0) this.stun(t, 1);
          }
          return true;
        },
      },
    };
    const sets: Record<string, string[]> = {
      glutklinge: ['ansturm', 'flammenwirbel', 'glutbolzen', 'zweiterAtem'],
      funkenweber: ['glutbolzenMagier', 'feuerring', 'blinzeln', 'zweiterAtem'],
      aschenwaechter: ['schildstoss', 'erdstampfer', 'ansturm', 'bollwerk'],
    };
    return (sets[classId] ?? sets.glutklinge).map((id, i) => ({ ...lib[id], key: String(i + 1), remaining: 0 }));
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
      if (!this.isVisible(m.x, m.y)) continue;
      const d = this.dist(m, this.player);
      if (d <= range && (!best || d < this.dist(best, this.player))) best = m;
    }
    return best;
  }

  /** A* path from the player to (tx, ty) over walkable tiles, avoiding monsters except `target`. */
  private pathTo(tx: number, ty: number, target?: Actor, exploredOnly = false) {
    const astar = new ROT.Path.AStar(
      tx, ty,
      (x, y) => {
        if (!this.isWalkable(x, y)) return false;
        if (exploredOnly && !this.explored[this.idx(x, y)]) return false;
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
    if (this.state !== 'playing') return;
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
      a.remaining = a.cooldown + 1; // ticks down once at the end of this turn
      this.endTurn();
    } else this.onChange();
  }

  drinkPotion() {
    if (this.state !== 'playing') return;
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
    if (this.state !== 'playing') return;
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
    if (this.onStairs) {
      this.travel = null;
      this.msg('Hier führt eine Treppe nach unten. Tippe auf dich (oder Enter) zum Hinabsteigen.', '#f6d55c');
    }
    this.endTurn();
  }

  wait() {
    if (this.state !== 'playing') return;
    this.travel = null;
    this.endTurn();
  }

  /**
   * Click / tap on a map tile. Tapping yourself waits (or descends on stairs), tapping an adjacent
   * monster attacks, anything else starts walking there automatically until something happens.
   */
  clickTile(x: number, y: number) {
    if (this.state !== 'playing') return;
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
    const path = this.pathTo(t.x, t.y, t.target, true);
    if (path.length < 2) return stop();
    const hpBefore = this.player.hp;
    this.doMove(path[1][0] - this.player.x, path[1][1] - this.player.y);
    if (!this.travel) return;
    if (this.player.hp < hpBefore || this.spottedNew || (this.player.x === t.x && this.player.y === t.y)) stop();
  }

  descend() {
    if (this.state !== 'playing') return;
    this.travel = null;
    if (!this.onStairs) {
      this.fail('Hier ist keine Treppe.');
      this.onChange();
      return;
    }
    this.depth++;
    this.sfx('descend');
    if (this.depth > this.meta.bestDepth) {
      this.meta.bestDepth = this.depth;
      saveMeta(this.meta);
    }
    this.newLevel();
    const bonus = this.gainShards(this.depth * 2);
    this.saveRun();
    this.msg(`Du erreichst Tiefe ${this.depth}. (+${bonus} ◆)`, '#f6d55c');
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
      if (!this.equipment[item.slot]) {
        this.itemsOnFloor.delete(i);
        this.equipment[item.slot] = item;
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

  /** Equip an item from the bag, swapping the currently worn one into the bag. Costs no turn. */
  equip(bagIndex: number) {
    if (this.state !== 'playing') return;
    const item = this.bag[bagIndex];
    if (!item) return;
    const old = this.equipment[item.slot];
    this.equipment[item.slot] = item;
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
    p.atk = this.baseAtk + at.str + g.atk;
    p.def = this.baseDef + Math.floor(at.dex / 3) + g.def;
    p.maxHp = this.baseMaxHp + 6 * at.con + g.hp;
    p.crit = 10 + 2 * at.dex + g.crit;
    p.leech = g.leech;
    p.ignite = g.burn;
    // Keep the same fraction of health so gear swaps can't be used to heal.
    if (oldMax > 0 && oldMax !== p.maxHp) p.hp = Math.max(1, Math.round((p.hp * p.maxHp) / oldMax));
    p.hp = Math.min(p.hp, p.maxHp);
  }

  // ---------- combat ----------
  private attack(a: Actor, d: Actor, mult = 1) {
    if (a.isPlayer && this.abilityActive) mult *= this.willMult();
    let dmg = Math.max(1, Math.round(a.atk * mult + ROT.RNG.getUniformInt(-1, 1)) - d.def);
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
    const shards = this.gainShards(Math.max(1, Math.round(d.xp / 3)) + (d.sprite === 'boss' ? 15 : 0));
    this.msg(`${d.name} zerfällt zu Asche. (+${d.xp} EP, +${shards} ◆)`, '#e6b35c');
    this.gainXp(d.xp);
    this.dropLoot(d);
  }

  private gainShards(n: number) {
    const total = Math.round(n * (1 + 0.2 * rank(this.meta, 'greed')));
    this.shards += total;
    return total;
  }

  private dropLoot(d: Actor) {
    const boss = d.sprite === 'boss';
    const chance = boss ? 1 : d.sprite === 'brute' ? 0.4 : 0.2;
    if (ROT.RNG.getUniform() < chance) {
      const spot = this.dropSpot(d.x, d.y);
      if (spot) {
        const item = randomItem(this.depth, boss ? 2 : 0, rank(this.meta, 'luck'));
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
      this.recalcStats();
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.3));
      this.floater(this.player.x, this.player.y, 'STUFE!', '#f6d55c');
      this.sfx('levelup');
      this.msg(`Stufe ${this.level} erreicht! ${POINTS_PER_LEVEL} Attributpunkte unter „Held“ zu verteilen.`, '#f6d55c');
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
      return `${cls.name}, Tiefe ${d.depth}, Stufe ${d.level}`;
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
      cooldowns: this.abilities.map((a) => a.remaining),
      potions: this.potions, depth: this.depth, level: this.level, xpNext: this.xpNext, kills: this.kills,
      turn: this.turn, shards: this.shards, baseAtk: this.baseAtk, baseDef: this.baseDef, baseMaxHp: this.baseMaxHp,
      attrs: this.attrs, freePoints: this.freePoints,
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
      this.monsters = d.monsters;
      this.player = d.player;
      this.equipment = d.equipment;
      this.bag = d.bag;
      this.abilities = this.makeAbilities(this.classDef.id);
      this.abilities.forEach((a, i) => (a.remaining = d.cooldowns[i] ?? 0));
      Object.assign(this, {
        potions: d.potions, depth: d.depth, level: d.level, xpNext: d.xpNext, kills: d.kills, turn: d.turn,
        shards: d.shards, baseAtk: d.baseAtk, baseDef: d.baseDef, baseMaxHp: d.baseMaxHp, log: d.log ?? [],
        attrs: d.attrs ?? { str: 0, con: 0, dex: 0, wil: 0 }, freePoints: d.freePoints ?? 0,
      });
      this.floaters = [];
      this.flashes = [];
      this.travel = null;
      this.abandoned = false;
      this.state = 'playing';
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
    for (const a of this.abilities) if (a.remaining > 0) a.remaining--;
    this.computeFov();
    for (const m of [...this.monsters]) {
      if (this.state !== 'playing') break;
      if (!this.monsters.includes(m)) continue;
      this.monsterAct(m);
    }
    this.computeFov();
    // Note newly spotted monsters so auto-walking can stop.
    this.spottedNew = false;
    const seen = new Set(this.monsters.filter((m) => this.isVisible(m.x, m.y)));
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

  private monsterAct(m: Actor) {
    if (m.burn > 0) {
      m.burn--;
      const dmg = 2 + Math.floor(this.depth / 2);
      m.hp -= dmg;
      this.floater(m.x, m.y, `${dmg}`, '#e67e22');
      if (m.hp <= 0) {
        this.kill(m, 'Feuer');
        return;
      }
    }
    if (m.stun > 0) {
      m.stun--;
      return;
    }
    const seen = this.isVisible(m.x, m.y);
    const d = this.dist(m, this.player);
    if (!m.awake && seen && d <= 7) {
      m.awake = true;
      if (m.sprite === 'boss') this.msg(`${m.name} erhebt sich!`, '#e67e22');
    }
    if (!m.awake) return;

    if (m.ai === 'ranged' && seen && d > 1 && d <= m.range) {
      this.flash(this.player.x, this.player.y, '#8e44ad');
      this.sfx('zap');
      this.attack(m, this.player, 1);
      return;
    }
    if (d === 1) {
      this.attack(m, this.player);
      return;
    }
    const astar = new ROT.Path.AStar(
      this.player.x, this.player.y,
      (x, y) => {
        if (!this.isWalkable(x, y)) return false;
        if (x === this.player.x && y === this.player.y) return true;
        const o = this.monsterAt(x, y);
        return !o || o === m;
      },
      { topology: 8 },
    );
    const path: [number, number][] = [];
    astar.compute(m.x, m.y, (x, y) => path.push([x, y]));
    if (path.length >= 2) {
      const [nx, ny] = path[1];
      if (!(nx === this.player.x && ny === this.player.y) && !this.monsterAt(nx, ny)) {
        m.x = nx;
        m.y = ny;
      }
    }
  }

  // ---------- effects ----------
  private floater(x: number, y: number, text: string, color: string) {
    this.floaters.push({ x, y, text, color, age: 0 });
  }
  private flash(x: number, y: number, color: string) {
    this.flashes.push({ x, y, color, age: 0 });
  }

  willMult() {
    return 1 + 0.05 * this.attrs.wil;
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
        ctx.fillStyle = t === T.Wall ? '#2a2431' : this.visible[i] ? '#8f87a0' : '#575066';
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
    }
    for (const i of this.potionsOnFloor) if (this.explored[i]) mark(i % MAP_W, Math.floor(i / MAP_W), '#e0505a', 2);
    for (const [i, it] of this.itemsOnFloor) if (this.explored[i]) mark(i % MAP_W, Math.floor(i / MAP_W), RARITY[it.rarity].color, 2);
    for (const m of this.monsters) {
      if (this.isVisible(m.x, m.y)) mark(m.x, m.y, m.sprite === 'boss' ? '#ff2a2a' : '#d9443a', m.sprite === 'boss' ? 3 : 2);
    }
    mark(this.player.x, this.player.y, blink ? '#ffffff' : '#e67e22');
  }

  // ---------- rendering ----------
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

    for (let vy = 0; vy < this.viewH; vy++) {
      for (let vx = 0; vx < this.viewW; vx++) {
        const x = cx + vx;
        const y = cy + vy;
        const i = this.idx(x, y);
        if (!this.explored[i]) continue;
        const px = vx * TILE;
        const py = vy * TILE;
        const t = this.map[i];
        const img = t === T.Wall ? SPRITES.wall : t === T.Stairs ? SPRITES.stairs : FLOORS[this.floorVariant[i]];
        ctx.drawImage(img, px, py, TILE, TILE);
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
      if (!this.isVisible(m.x, m.y)) continue;
      const [px, py] = toScreen(m.x, m.y);
      ctx.drawImage(SPRITES[m.sprite], px, py, TILE, TILE);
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
  }
}
