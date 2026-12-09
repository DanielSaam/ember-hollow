// Hand-drawn 8x8 pixel sprites, scaled up with nearest-neighbour filtering.
// Each character maps to a palette colour; '.' is transparent.

export const TILE = 32; // on-screen size of one tile in px
const PX = 8; // sprite resolution

const PALETTE: Record<string, string> = {
  k: '#1a1420', // outline / near black
  d: '#2b2533', // dark stone
  g: '#4a4458', // stone
  G: '#6b6580', // light stone
  s: '#f2c9a0', // skin
  o: '#e67e22', // ember orange
  y: '#f6d55c', // yellow glow
  r: '#c0392b', // red
  q: '#d98c8c', // pink
  w: '#ece6d6', // bone white
  b: '#9aa4b0', // steel
  B: '#3d4a5c', // dark steel
  n: '#8e5a3c', // brown
  N: '#5a3825', // dark brown
  p: '#8e44ad', // purple
  P: '#4a235a', // dark purple
  e: '#5fae4e', // green
  E: '#2f6b2a', // dark green
  c: '#5dade2', // blue
  C: '#2e5f8a', // dark blue
};

const ART: Record<string, string[]> = {
  wolf: [
    '........',
    '........',
    'k.....k.',
    'gk...kGk',
    '.gggggGk',
    '.gGgggg.',
    '.g.g.g.g',
    '.k.k.k.k',
  ],
  bandit: [
    '..kkkk..',
    '.krrrrk.',
    '.kskskk.',
    '..kssk..',
    '.NnNNnN.',
    's.NnnN.b',
    '..NNNN.b',
    '..k..k..',
  ],
  grass1: [
    '........',
    '...e....',
    '........',
    '......E.',
    '.E......',
    '....e...',
    '........',
    '..E.....',
  ],
  tree: [
    '...kk...',
    '..kEEk..',
    '.kEeEEk.',
    '.EEEEeE.',
    'kEeEEEEk',
    '.kEEEEk.',
    '...NN...',
    '...Nk...',
  ],
  mountain: [
    '...kk...',
    '..kwGk..',
    '..kGgk..',
    '.kGggdk.',
    '.Gggdgdk',
    'kgggdddk',
    'Ggdgdddd',
    'dddddddd',
  ],
  town: [
    '...rr...',
    '..rrrr..',
    '.rrrrrr.',
    '.nnnnnn.',
    '.nyNNyn.',
    '.nnNNnn.',
    '.nnNNnn.',
    'GGGGGGGG',
  ],
  entrance: [
    '..GGGG..',
    '.GggggG.',
    'GggkkggG',
    'Ggkkkkgg',
    'gkkkkkkg',
    'gkkokkkg',
    'gkkkkkkg',
    'dddddddd',
  ],
  stairsUp: [
    'kkkkkkkk',
    'kkkkdddk',
    'kGGGGddk',
    'kkkkkddk',
    'kGGGGGdk',
    'kkkkkkdk',
    'kGGGGGGk',
    'kkkkkkkk',
  ],
  wall: [
    'GGGgGGGg',
    'gggdgggd',
    'dddddddd',
    'GgGGGgGG',
    'gdggggdg',
    'dddddddd',
    'GGGgGGGg',
    'gggdgggd',
  ],
  stairs: [
    'kkkkkkkk',
    'kGGGGGGk',
    'kdkkkkkk',
    'kdGGGGGk',
    'kddkkkkk',
    'kddGGGGk',
    'kdddkkkk',
    'kkkkkkkk',
  ],
  player: [
    '...oo...',
    '..bbbb..',
    '..byyb.w',
    '..bbbb.w',
    '.oBBBBob',
    '.sBooB.n',
    '..BBBB..',
    '..N..N..',
  ],
  mage: [
    '...C....',
    '..CcC...',
    '.CCCCC..',
    '..sks..y',
    '.cCccCco',
    '..cccc.n',
    '..cCcc.n',
    '.CC..CC.',
  ],
  tank: [
    '..bbbb..',
    '.bBBBBb.',
    '.bbyybb.',
    'rrBBBBbb',
    'rorBBBbb',
    'rrBBBBb.',
    '..BBBB..',
    '..NN.NN.',
  ],
  rat: [
    '........',
    '........',
    '........',
    '..kk....',
    '.knnnk..',
    'knrnnnkq',
    '.wnnnnkq',
    '..k..k..',
  ],
  skeleton: [
    '..www...',
    '.wkwkw..',
    '..www...',
    '...w..b.',
    '.wwwwwb.',
    'w..w..b.',
    '..w.w...',
    '.w...w..',
  ],
  cultist: [
    '..PPP...',
    '.PpppP.y',
    '.PkokP.o',
    '.PpppP.n',
    'PppppppP',
    '.ppPpp.n',
    '.ppPpp..',
    '.PPPPP..',
  ],
  brute: [
    '.eeeee..',
    'eeyeeye.',
    'eeeeeee.',
    '.eNNNe..',
    'EeeeeeeE',
    'e.EeeE.e',
    '..e..e..',
    '.NN..NN.',
  ],
  boss: [
    'k.kkkk.k',
    'kkrrrrkk',
    'kryooyrk',
    'krrrrrrk',
    'okooookr',
    'ookrrkoo',
    '.krkkrk.',
    '.kk..kk.',
  ],
  potion: [
    '........',
    '...nn...',
    '...ww...',
    '..wrrw..',
    '.wrrrrw.',
    '.wrrrrw.',
    '..wwww..',
    '........',
  ],
  // Item sprites are keyed by equipment slot.
  weapon: [
    '......wb',
    '.....wb.',
    '....wb..',
    '...wb...',
    '.nwb....',
    '..n.....',
    '.N.n....',
    'N.......',
  ],
  armor: [
    '........',
    '.BB..BB.',
    '.BbbbbB.',
    '..bBBb..',
    '..bbbb..',
    '..bBBb..',
    '..bbbb..',
    '........',
  ],
  amulet: [
    '..nnnn..',
    '.n....n.',
    '.n....n.',
    '..n..n..',
    '...yy...',
    '..yooy..',
    '..yooy..',
    '...yy...',
  ],
  spider: ['........', 'k.k..k.k', '.kkPPkk.', 'kPrPPrPk', '.kPPPPk.', 'k.kPPk.k', '.k....k.', '........'],
  wisp: ['........', '...cc...', '..cwwc..', '.cwwwwc.', '..cwwc..', '...cc...', '....c...', '...c....'],
  shieldbearer: ['..www...', '.wkwkw..', 'bbwww...', 'bBb.w...', 'bBbwwww.', 'bBb.w..b', 'bbbw.w.b', '.w...w..'],
  necromancer: ['..kkk..w', '.kPPPk.w', '.kwkwk.n', '.kPPPk.n', 'kPPPPPPn', '.PPkPP.n', '.PPkPP..', '.kkkkk..'],
  emberling: ['...y....', '..yoy.y.', '.yoooyo.', '.oykyko.', '.ooooor.', '..roor..', '.r.rr.r.', '........'],
  slag: ['.kkkkk..', 'kgoggok.', 'kgggggk.', '.kgogk..', 'kggggggk', 'g.goog.g', '..g..g..', '.kk..kk.'],
  shade: ['..kkk...', '.kPPPk..', '.PcPcP..', '.PPPPP..', 'PPPPPPP.', '.PPPPP..', '..P.P.P.', '.P.P.P..'],
  voidcaster: ['..PPPP..', '.PppppP.', 'PpwwwwpP', 'PpwkkwpP', 'PpwwwwpP', '.PppppP.', '..P..P..', '.P....P.'],
  witch: ['...EE...', '..EEE...', '.EEEEEE.', '..eyey..', '.EEeeEEn', 'EEEEEEEn', '.EEEEE.n', '.E.E.E..'],
  emberlord: ['y.y..y.y', 'yoyyyyoy', '.rrrrrr.', 'rykrrkyr', 'orrrrrro', 'oorkkroo', '.rr..rr.', '.kk..kk.'],
  warden: ['P..PP..P', 'PP.PP.PP', '.PPPPPP.', 'PpcPPcpP', '.PPPPPP.', 'PPpppPPP', '.P.PP.P.', 'P..PP..P'],
  shrine: ['........', '...yy...', '..yooy..', '...yy...', '..GGGG..', '..gGGg..', '.GGGGGG.', '.gggggg.'],
  shrineUsed: ['........', '........', '...dd...', '........', '..GGGG..', '..gGGg..', '.GGGGGG.', '.gggggg.'],
  trap: ['........', '.w...w..', '.b...b..', '...w...w', '...b...b', '.w...w..', '.b...b..', '........'],
  bones: [
    '........',
    '........',
    '........',
    '........',
    '..w...w.',
    '.www.ww.',
    '..w.ww..',
    '........',
  ],
};

function fromArt(rows: string[]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = PX;
  c.height = PX;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  rows.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const col = PALETTE[ch];
      if (!col) return;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    });
  });
  return c;
}

// Floors are generated procedurally: a dark base with a few speckles.
function makeFloor(seed: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = PX;
  c.height = PX;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#302a39';
  ctx.fillRect(0, 0, PX, PX);
  let s = seed * 9301 + 49297;
  const rnd = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = rnd() < 0.5 ? '#3d3548' : '#241f2b';
    ctx.fillRect(Math.floor(rnd() * PX), Math.floor(rnd() * PX), 1, 1);
  }
  return c;
}

// Sprite canvases use willReadFrequently so the browser keeps them in CPU memory:
// Android drops GPU canvas memory when an app goes to the background, which used
// to leave every sprite blank (a black map) after resuming.
export const SPRITES: Record<string, HTMLCanvasElement> = {};
export const FLOORS: HTMLCanvasElement[] = [];
function buildBaseSprites() {
  for (const [k, v] of Object.entries(ART)) SPRITES[k] = fromArt(v);
  FLOORS.splice(0, FLOORS.length, ...[0, 1, 2, 3].map(makeFloor));
  SPRITES.helm = fromArt(HELM_ICON);
  SPRITES.gloves = fromArt(['........', '.n.n....', '.nnnn.n.', '.nnnnnn.', '.nnnnn..', '..nnn...', '..NNN...', '........']);
  SPRITES.boots = fromArt(['........', '..NN....', '..NN....', '..NN....', '..NNNN..', '.NNNNNN.', '.kkkkkk.', '........']);
  SPRITES.ring = fromArt(['........', '...cc...', '..yccy..', '.y....y.', '.y....y.', '.y....y.', '..yyyy..', '........']);
}

// ---------- paper-doll player ----------
// The player sprite is composed from layers so worn equipment is visible.
// Layer art uses palette letters; A/B/R/T/L are placeholders filled per item or class.

export interface PlayerLook {
  classId: string;
  armor?: string; // base item names
  armorRarity?: number;
  helm?: string;
  weapon?: string;
  amulet?: string;
  amuletRarity?: number;
  gloves?: string;
  boots?: string;
}

const RARITY_TRIM = ['', '#5dade2', '#f6d55c', '#c084fc'];

const BODY = ['..NNNN..', '.NssssN.', '.skssks.', '..ssss..', '.TTTTTT.', 's.TTTT.s', '..LLLL..', '..N..N..'];

const CLASS_COLORS: Record<string, { T: string; L: string }> = {
  glutklinge: { T: '#e67e22', L: '#3d4a5c' },
  funkenweber: { T: '#5dade2', L: '#2e5f8a' },
  aschenwaechter: { T: '#6b6580', L: '#3d4a5c' },
};

const ARMOR_LAYERS: Record<string, { rows: string[]; A: string; B: string }> = {
  Lederwams: { rows: ['.RAAAAR.', '..ABBA..', '..AAAA..'], A: '#8e5a3c', B: '#5a3825' },
  Kettenhemd: { rows: ['.RABABR.', '..BABA..', '..ABAB..'], A: '#9aa4b0', B: '#5f6875' },
  Schuppenpanzer: { rows: ['.RAAAAR.', '..BABA..', '..ABAB..'], A: '#3f8f7a', B: '#24584b' },
  Glutplatte: { rows: ['.RAAAAR.', '..AyyA..', '..ABBA..'], A: '#7a2a22', B: '#3a1414' },
  Gambeson: { rows: ['.RAAAAR.', '..ABAA..', '..AABA..'], A: '#b8a27a', B: '#8a7655' },
  Moorgewand: { rows: ['.RAAAAR.', '..ABBA..', '.AAAAAA.'], A: '#3f6b3a', B: '#24401f' },
  Knochenharnisch: { rows: ['.RABABR.', '..AAAA..', '..BAAB..'], A: '#ece6d6', B: '#8a8296' },
  Leerenpanzer: { rows: ['.RAAAAR.', '..AppA..', '..ABBA..'], A: '#5b3a8a', B: '#2a1a40' },
};

const HELM_LAYERS: Record<string, string[]> = {
  Lederkappe: ['..NNNN..', '.NnnnnN.'],
  Eisenhelm: ['..bbbb..', '.bBbbBb.', '.b....b.'],
  Hörnerhelm: ['w.bbbb.w', 'wbBbbBbw', '.b....b.'],
  Glutkrone: ['.y.yy.y.', '.yoyyoy.'],
  Kapuze: ['..gggg..', '.gGGGGg.', '.g....g.'],
  Schädelmaske: ['..wwww..', '.wwwwww.', '.wkwwkw.'],
  Leerenhaube: ['..pppp..', '.pPppPp.', '.p....p.'],
};
const MAGE_HAT = ['...CC...', '.CCCCCC.'];

const WEAPON_LAYERS: Record<string, string[]> = {
  Kurzschwert: ['........', '.......w', '.......w', '.......w', '......bb', '.......n'],
  Glutsäbel: ['........', '......y.', '.......o', '.......o', '......bb', '.......n'],
  Streitkolben: ['......BB', '......BB', '.......n', '.......n', '.......n', '.......n'],
  Aschenklinge: ['.......r', '......kr', '......kr', '......kr', '.....bbb', '.......n'],
  Dolch: ['........', '........', '........', '.......w', '......bb', '.......n'],
  Handbeil: ['........', '......bb', '......bn', '.......n', '.......n', '.......n'],
  Speer: ['.......b', '.......w', '.......n', '.......n', '.......n', '.......n'],
  Kriegshammer: ['.....BBB', '.....BbB', '.......n', '.......n', '.......n', '.......n'],
  Moorsense: ['....eeen', '.......n', '.......n', '.......n', '.......n', '.......n'],
  Glutzweihänder: ['......yo', '......oo', '......oo', '......oo', '.....bbb', '.......n'],
  Leerenklinge: ['.......p', '......Pp', '......Pp', '......Pp', '.....bbb', '.......n'],
};

const GLOVE_COLORS: Record<string, string> = {
  Lederhandschuhe: '#8e5a3c', Fingerlinge: '#b8a27a', Kettenhandschuhe: '#9aa4b0',
  Panzerfäuste: '#3d4a5c', Glutgriffe: '#e67e22', Leerengriffe: '#8e44ad',
};
const BOOT_COLORS: Record<string, { c: string; tall: boolean }> = {
  Sandalen: { c: '#8e5a3c', tall: false }, Lederstiefel: { c: '#5a3825', tall: true },
  Wanderstiefel: { c: '#6b4a2f', tall: true }, Eisenstiefel: { c: '#9aa4b0', tall: true },
  Schattenschritte: { c: '#2a2236', tall: false }, Glutsohlen: { c: '#e67e22', tall: true },
};

const AMULET_COLORS: Record<string, string> = {
  Knochenamulett: '#ece6d6', Glutanhänger: '#e67e22', Moortalisman: '#5fae4e', Schädelkette: '#ece6d6', Leerenauge: '#8e44ad',
};

const lookCache = new Map<string, HTMLCanvasElement>();

export function composePlayer(look: PlayerLook): HTMLCanvasElement {
  const key = JSON.stringify(look);
  const hit = lookCache.get(key);
  if (hit) return hit;

  const grid: (string | null)[][] = Array.from({ length: PX }, () => Array(PX).fill(null));
  const put = (rows: string[], extra: Record<string, string> = {}, yOff = 0) => {
    rows.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch === '.') return;
        const col = extra[ch] ?? PALETTE[ch];
        if (col) grid[y + yOff][x] = col;
      }),
    );
  };

  const cc = CLASS_COLORS[look.classId] ?? CLASS_COLORS.glutklinge;
  put(BODY, cc);
  const armor = look.armor ? ARMOR_LAYERS[look.armor] : undefined;
  if (armor) {
    const trim = RARITY_TRIM[look.armorRarity ?? 0] || armor.A;
    put(armor.rows, { A: armor.A, B: armor.B, R: trim }, 4);
  }
  if (look.boots && BOOT_COLORS[look.boots]) {
    const b = BOOT_COLORS[look.boots];
    grid[7][2] = grid[7][5] = b.c;
    if (b.tall) grid[6][2] = grid[6][5] = b.c;
  }
  if (look.gloves && GLOVE_COLORS[look.gloves]) grid[5][0] = grid[5][7] = GLOVE_COLORS[look.gloves];
  if (look.helm && HELM_LAYERS[look.helm]) put(HELM_LAYERS[look.helm]);
  else if (look.classId === 'funkenweber') put(MAGE_HAT);
  if (look.weapon && WEAPON_LAYERS[look.weapon]) put(WEAPON_LAYERS[look.weapon]);
  if (look.amulet) {
    grid[4][3] = AMULET_COLORS[look.amulet] ?? '#ece6d6';
    grid[4][4] = RARITY_TRIM[look.amuletRarity ?? 0] || '#f6d55c';
  }

  const c = document.createElement('canvas');
  c.width = PX;
  c.height = PX;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  grid.forEach((row, y) =>
    row.forEach((col, x) => {
      if (!col) return;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }),
  );
  lookCache.set(key, c);
  return c;
}

// Floor sprite for helmets.
const HELM_ICON = ['........', '........', '..bbbb..', '.bBbbBb.', '.bbbbbb.', '.b....b.', '.b....b.', '........'];
buildBaseSprites();

/** Throw away and redraw every cached sprite (after the page was in the background). */
export function rebuildSprites() {
  buildBaseSprites();
  lookCache.clear();
  for (const k of Object.keys(tileCache)) delete tileCache[k];
}

// ---------- biome tiles ----------
interface BiomePalette {
  floor: string;
  specks: [string, string];
  wall: { G: string; g: string; d: string };
}

const BIOME_PALETTES: Record<string, BiomePalette> = {
  keller: { floor: '#302a39', specks: ['#3d3548', '#241f2b'], wall: { G: '#6b6580', g: '#4a4458', d: '#2b2533' } },
  moor: { floor: '#232f29', specks: ['#2f4037', '#18221d'], wall: { G: '#5a7362', g: '#3d5446', d: '#1f2c24' } },
  schmiede: { floor: '#34231f', specks: ['#47322b', '#231612'], wall: { G: '#7d5c4f', g: '#553c33', d: '#2c1c18' } },
  leere: { floor: '#201b2f', specks: ['#2d2543', '#141022'], wall: { G: '#5e5280', g: '#3e3557', d: '#211b33' } },
};

function makeTile(base: string, specks: [string, string], seed: number, count = 6) {
  const c = document.createElement('canvas');
  c.width = PX;
  c.height = PX;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, PX, PX);
  let s = seed * 9301 + 49297;
  const rnd = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = rnd() < 0.5 ? specks[0] : specks[1];
    ctx.fillRect(Math.floor(rnd() * PX), Math.floor(rnd() * PX), 1, 1);
  }
  return c;
}

function recolor(rows: string[], map: Record<string, string>) {
  const c = document.createElement('canvas');
  c.width = PX;
  c.height = PX;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const col = map[ch] ?? PALETTE[ch];
      if (!col || ch === '.') return;
      ctx.fillStyle = col;
      ctx.fillRect(x, y, 1, 1);
    }),
  );
  return c;
}

export interface BiomeTiles {
  wall: HTMLCanvasElement;
  floors: HTMLCanvasElement[];
  swamp: HTMLCanvasElement[];
  lava: HTMLCanvasElement[];
}

const tileCache: Record<string, BiomeTiles> = {};

export function biomeTiles(id: string): BiomeTiles {
  if (tileCache[id]) return tileCache[id];
  const pal = BIOME_PALETTES[id] ?? BIOME_PALETTES.keller;
  const t: BiomeTiles = {
    wall: recolor(ART.wall, pal.wall),
    floors: [0, 1, 2, 3].map((i) => makeTile(pal.floor, pal.specks, i + id.length * 7)),
    swamp: [0, 1].map((i) => makeTile('#2c4a26', ['#4f8a3a', '#1c3318'], 40 + i * 13, 9)),
    lava: [0, 1, 2].map((i) => makeTile('#b0301f', ['#f39c12', '#f6d55c'], 70 + i * 11, 12)),
  };
  tileCache[id] = t;
  return t;
}
