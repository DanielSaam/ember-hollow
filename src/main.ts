import './style.css';
import { Game, VIEW_W, VIEW_H } from './game';
import { TILE } from './sprites';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
canvas.width = VIEW_W * TILE;
canvas.height = VIEW_H * TILE;

const $ = (id: string) => document.getElementById(id)!;
const overlay = $('overlay');
const game = new Game();

// ---------- HUD ----------
function bar(value: number, max: number, color: string, label: string) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return `<div class="bar"><div class="fill" style="width:${pct}%;background:${color}"></div><span>${label}</span></div>`;
}

function renderHud() {
  const p = game.player;
  if (!p) return;
  $('depth').textContent = `Tiefe ${game.depth}`;
  $('stats').innerHTML = `
    ${bar(p.hp, p.maxHp, '#c0392b', `LP ${Math.max(0, p.hp)} / ${p.maxHp}`)}
    ${bar(p.xp, game.xpNext, '#b7862f', `Stufe ${game.level} · EP ${p.xp} / ${game.xpNext}`)}
    <div class="row"><span>Angriff ${p.atk}</span><span>Rüstung ${p.def}</span><span>Kills ${game.kills}</span></div>`;

  const ab = $('abilities');
  ab.innerHTML = '';
  game.abilities.forEach((a, i) => {
    const b = document.createElement('button');
    b.className = 'ability' + (a.remaining > 0 ? ' cooling' : '');
    b.title = a.desc;
    b.innerHTML = `<kbd>${a.key}</kbd><span class="name">${a.name}</span>
      <span class="cd">${a.remaining > 0 ? a.remaining : 'bereit'}</span>
      ${a.remaining > 0 ? `<span class="cdbar" style="width:${(a.remaining / (a.cooldown + 1)) * 100}%"></span>` : ''}`;
    b.onclick = () => game.useAbility(i);
    ab.appendChild(b);
  });

  const potion = $('btn-potion') as HTMLButtonElement;
  potion.textContent = `Heiltrank (${game.potions})`;
  potion.disabled = game.potions === 0;
  ($('btn-stairs') as HTMLButtonElement).disabled = !game.onStairs;

  const log = $('log');
  log.innerHTML = game.log
    .slice(-6)
    .map((l) => `<li style="color:${l.color}">${l.text}</li>`)
    .join('');

  renderOverlay();
}

function renderOverlay() {
  const m = game.meta;
  const metaLine = `<p class="meta">Läufe ${m.runs} · Größte Tiefe ${m.bestDepth} · Höchste Stufe ${m.bestLevel} · Gegner besiegt ${m.totalKills}</p>`;
  if (game.state === 'title') {
    overlay.innerHTML = `
      <h2>Ember Hollow</h2>
      <p>Unter der erloschenen Stadt Varn glimmt die Glutsenke. Als Glutklinge steigst du hinab, so tief du kannst.
      Der Tod ist endgültig, doch jeder Lauf bringt dich weiter.</p>
      <button id="start">Neuer Lauf</button>
      ${metaLine}`;
  } else if (game.state === 'dead') {
    overlay.innerHTML = `
      <h2>Gefallen</h2>
      <p>Getötet von <b>${game.deathCause}</b> auf Tiefe ${game.depth}, Stufe ${game.level}, nach ${game.turn} Runden und ${game.kills} besiegten Gegnern.</p>
      <button id="start">Neuer Lauf [R]</button>
      ${metaLine}`;
  } else {
    overlay.classList.add('hidden');
    return;
  }
  overlay.classList.remove('hidden');
  $('start').onclick = () => game.newRun();
}

game.onChange = renderHud;

// ---------- input ----------
const MOVES: Record<string, [number, number]> = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  w: [0, -1], s: [0, 1], a: [-1, 0], d: [1, 0],
  q: [-1, -1], e: [1, -1], z: [-1, 1], y: [-1, 1], c: [1, 1],
  Numpad8: [0, -1], Numpad2: [0, 1], Numpad4: [-1, 0], Numpad6: [1, 0],
  Numpad7: [-1, -1], Numpad9: [1, -1], Numpad1: [-1, 1], Numpad3: [1, 1],
};

window.addEventListener('keydown', (ev) => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const key = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
  if (game.state !== 'playing') {
    if (key === 'Enter' || key === 'r' || key === ' ') {
      ev.preventDefault();
      game.newRun();
    }
    return;
  }
  // Prefer the physical numpad code so numlock state does not matter.
  const mv = MOVES[ev.code] ?? MOVES[key];
  if (mv) {
    ev.preventDefault();
    game.move(mv[0], mv[1]);
    return;
  }
  if (['1', '2', '3', '4'].includes(key) && !ev.code.startsWith('Numpad')) {
    game.useAbility(Number(key) - 1);
  } else if (key === '5' && !ev.code.startsWith('Numpad')) {
    game.drinkPotion();
  } else if (key === ' ' || key === '.' || ev.code === 'Numpad5') {
    ev.preventDefault();
    game.wait();
  } else if (key === 'Enter' || key === '>') {
    ev.preventDefault();
    game.descend();
  }
});

canvas.addEventListener('click', (ev) => {
  const rect = canvas.getBoundingClientRect();
  const sx = ((ev.clientX - rect.left) / rect.width) * canvas.width;
  const sy = ((ev.clientY - rect.top) / rect.height) * canvas.height;
  const { cx, cy } = game.camera();
  game.clickTile(cx + Math.floor(sx / TILE), cy + Math.floor(sy / TILE));
});

$('btn-potion').onclick = () => game.drinkPotion();
$('btn-wait').onclick = () => game.wait();
$('btn-stairs').onclick = () => game.descend();

// ---------- render loop ----------
let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  game.draw(ctx, dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
renderOverlay();

// Handy for debugging in the browser console during development.
if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game;
