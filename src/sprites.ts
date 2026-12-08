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
