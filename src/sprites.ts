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
  const ctx = c.getContext('2d')!;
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
  const ctx = c.getContext('2d')!;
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

export const SPRITES: Record<string, HTMLCanvasElement> = {};
for (const [k, v] of Object.entries(ART)) SPRITES[k] = fromArt(v);
export const FLOORS = [0, 1, 2, 3].map(makeFloor);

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
};

const HELM_LAYERS: Record<string, string[]> = {
  Lederkappe: ['..NNNN..', '.NnnnnN.'],
  Eisenhelm: ['..bbbb..', '.bBbbBb.', '.b....b.'],
  Hörnerhelm: ['w.bbbb.w', 'wbBbbBbw', '.b....b.'],
  Glutkrone: ['.y.yy.y.', '.yoyyoy.'],
};
const MAGE_HAT = ['...CC...', '.CCCCCC.'];

const WEAPON_LAYERS: Record<string, string[]> = {
  Kurzschwert: ['........', '.......w', '.......w', '.......w', '......bb', '.......n'],
  Glutsäbel: ['........', '......y.', '.......o', '.......o', '......bb', '.......n'],
  Streitkolben: ['......BB', '......BB', '.......n', '.......n', '.......n', '.......n'],
  Aschenklinge: ['.......r', '......kr', '......kr', '......kr', '.....bbb', '.......n'],
};

const AMULET_COLORS: Record<string, string> = { Knochenamulett: '#ece6d6', Glutanhänger: '#e67e22' };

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
  const ctx = c.getContext('2d')!;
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
SPRITES.helm = fromArt(['........', '........', '..bbbb..', '.bBbbBb.', '.bbbbbb.', '.b....b.', '.b....b.', '........']);
