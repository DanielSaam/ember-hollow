import './style.css';
import { Game, ATTRS } from './game';
import { audio } from './audio';
import { TILE, SPRITES, rebuildSprites } from './sprites';
import { BLESSINGS } from './content';
import { TALENTS, TREES, CLASS_TREES, TIER_LEVEL, ACTIVE_SLOTS, cooldownFor } from './talents';
import { siteById, buyPrice, sellPrice, potionPrice, restPrice, type Quest } from './world';
import { UPGRADES, CLASSES, rank, nextCost, buyUpgrade, chooseClass, resetMeta } from './meta';
import { RARITY, SLOT_LABEL, SLOT_ORDER, formatStats, diffStats, type Item } from './loot';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

const $ = (id: string) => document.getElementById(id)!;

// ---------- minimap ----------
const MINI_PX = 3; // canvas pixels per map tile; CSS decides the on-screen size
const minimap = document.getElementById('minimap') as HTMLCanvasElement;
const miniCtx = minimap.getContext('2d')!;
minimap.width = 60 * MINI_PX;
minimap.height = 40 * MINI_PX;
const MINI_KEY = 'ember-hollow-minimap-v1';
let miniShown = localStorage.getItem(MINI_KEY) !== 'off';
let miniBig = false;
function applyMinimap() {
  minimap.classList.toggle('hidden', !miniShown || game.state !== 'playing');
  minimap.classList.toggle('big', miniBig);
}
function toggleMiniBig() {
  miniBig = !miniBig;
  applyMinimap();
}
minimap.addEventListener('pointerdown', (e) => e.stopPropagation());
minimap.addEventListener('click', toggleMiniBig);
const overlay = $('overlay');
const game = new Game();

// ---------- responsive viewport ----------
const mobileQuery = window.matchMedia('(max-width: 760px)');
const odd = (n: number) => (n % 2 === 0 ? n - 1 : n);
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Pick how many tiles to show so that each tile is comfortably tappable on phones. */
function resize() {
  if (mobileQuery.matches) {
    const width = document.documentElement.clientWidth - 10;
    const cols = odd(clamp(Math.floor(width / 34), 9, 17));
    const tilePx = width / cols;
    // Space taken by everything around the map (header, log, HUD, gaps and padding).
    const header = document.querySelector('header')!.offsetHeight;
    const reserved = header + $('log').offsetHeight + ($('hud-bottom').offsetHeight || 200) + 24;
    const rows = clamp(Math.floor((window.innerHeight - reserved) / tilePx), 7, 21);
    game.viewW = cols;
    game.viewH = rows;
  } else {
    game.viewW = 25;
    game.viewH = 15;
  }
  canvas.width = game.viewW * TILE;
  canvas.height = game.viewH * TILE;
  if (!mobileQuery.matches) document.body.classList.remove('gear-open');
}
window.addEventListener('resize', resize);
// The HUD height changes once a run starts; re-fit the map whenever it does.
const hudObserver = new ResizeObserver(() => resize());
hudObserver.observe($('hud-bottom'));
hudObserver.observe($('log'));
mobileQuery.addEventListener('change', resize);

// ---------- HUD ----------
function bar(value: number, max: number, color: string, label: string) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return `<div class="bar"><div class="fill" style="width:${pct}%;background:${color}"></div><span>${label}</span></div>`;
}

function takenBlessings() {
  return game.blessingIds.map((id) => BLESSINGS.find((b) => b.id === id)).filter((b) => !!b);
}

/** One compact line in the HUD; tapping it opens the hero sheet with the details. */
function blessingRow() {
  const list = takenBlessings();
  if (!list.length) return '';
  const names = list.map((b) => b.name.replace(/^Segen (der|des) /, '')).join(', ');
  return `<button class="row blessings" id="hud-blessings" title="Aktive Segen anzeigen">✦ Segen: ${names}</button>`;
}

function renderHud() {
  const p = game.player;
  if (!p) return;
  const site = game.site;
  $('depth').textContent = site
    ? `${site.name}${site.floors > 1 ? ` ${game.zone!.floor}/${site.floors}` : ''} · Gefahr ${game.depth}`
    : `Glutsenke · Gefahr ${game.depth}`;
  $('stats').innerHTML = `
    ${bar(p.hp, p.maxHp, '#c0392b', `LP ${Math.max(0, p.hp)} / ${p.maxHp}`)}
    ${bar(p.xp, game.xpNext, '#b7862f', `Stufe ${game.level} · EP ${p.xp} / ${game.xpNext}`)}
    <div class="row"><span>Angriff ${p.atk}</span><span>Rüstung ${p.def}</span><span class="gold">${game.gold} Gold</span><span class="shards">◆ ${game.shards}</span></div>
    ${p.poison > 0 || p.burn > 0 ? `<div class="row status">${p.poison > 0 ? `<span class="poison">Vergiftet (${p.poison})</span>` : ''}${p.burn > 0 ? `<span class="burning">Brennt (${p.burn})</span>` : ''}</div>` : ''}
    <div class="row sub"><span>Krit ${p.crit} %</span><span>Raub ${p.leech} %</span><span>Brand ${p.ignite} %</span></div>
    ${blessingRow()}`;
  renderGear();
  if (!talentsEl.classList.contains('hidden')) {
    if (game.state === 'playing') renderTalents();
    else closeTalents();
  }

  const ab = $('abilities');
  ab.innerHTML = '';
  for (let i = 0; i < ACTIVE_SLOTS; i++) {
    if (game.slots[i]) continue;
    const e = document.createElement('button');
    e.className = 'ability empty-slot';
    e.style.order = String(i);
    e.innerHTML = `<kbd>${i + 1}</kbd><span class="name">frei</span><span class="cd">+</span>`;
    e.title = 'Freier Platz: Talente öffnen';
    e.onclick = openTalents;
    ab.appendChild(e);
  }
  game.abilities.forEach((a) => {
    const i = Number(a.key) - 1;
    const b = document.createElement('button');
    b.style.order = String(i);
    b.className = 'ability' + (a.remaining > 0 ? ' cooling' : '');
    b.title = a.desc;
    b.innerHTML = `<kbd>${a.key}</kbd><span class="name">${a.name}</span>
      <span class="cd">${a.remaining > 0 ? a.remaining : 'bereit'}</span>
      ${a.remaining > 0 ? `<span class="cdbar" style="width:${(a.remaining / (a.cooldown + 1)) * 100}%"></span>` : ''}`;
    bindPress(b, () => useSlot(i), () => {
      game.msg(`${a.name}: ${a.desc} Abklingzeit ${a.cooldown} Runden.`, '#f6d55c');
      renderHud();
    });
    ab.appendChild(b);
  });

  const potion = $('btn-potion') as HTMLButtonElement;
  potion.textContent = `Heiltrank (${game.potions})`;
  potion.disabled = game.potions === 0;
  const stairs = $('btn-stairs') as HTMLButtonElement;
  stairs.disabled = !game.onStairs;
  stairs.textContent = game.onStairs ? game.stairsLabel : game.zone ? 'Hinabsteigen' : 'Betreten';
  renderTown();

  const log = $('log');
  log.innerHTML = game.log
    .slice(-6)
    .map((l) => `<li style="color:${l.color}">${l.text}</li>`)
    .join('');

  renderOverlay();
}

// ---------- town of Varn ----------
const townEl = $('town');
let townTab: 'shop' | 'inn' | 'quests' = 'shop';

function questLine(q: Quest) {
  const site = siteById(q.site);
  const prog = q.goal > 1 ? ` (${q.progress}/${q.goal})` : q.progress >= q.goal ? ' (erledigt)' : '';
  return `<b>${q.text}</b><small>${site ? site.name + ' · ' : ''}Belohnung ${q.gold} Gold, ${q.shards} ◆${prog}</small>`;
}

function questList() {
  const active = game.quests.filter((q) => q.state === 'active');
  if (!active.length) return '';
  return `<h3>Aufträge</h3>${active.map((q) => `<div class="quest ${q.progress >= q.goal ? 'ready' : ''}">${questLine(q)}${q.progress >= q.goal ? '<small class="ready-note">In Varn abholen</small>' : ''}</div>`).join('')}`;
}

function renderTown() {
  if (!game.townOpen || game.state !== 'playing') {
    townEl.classList.add('hidden');
    return;
  }
  const d = game.baseDanger();
  const tabs = [['shop', 'Händler'], ['inn', 'Gasthaus'], ['quests', 'Aufträge']] as const;
  let body = '';
  if (townTab === 'shop') {
    const stock = game.shop.map((it, i) => {
      const diff = diffStats(it, game.equipment[game.slotFor(it)]);
      return `<button class="trow" data-buy="${i}" ${game.gold < buyPrice(it) ? 'disabled' : ''}>
        <span class="tleft">${itemLabel(it)}<span class="idiff">${formatStats(diff).map((t) => `<b class="${t.startsWith('+') ? 'up' : 'down'}">${t}</b>`).join(' ')}</span></span>
        <span class="price">${buyPrice(it)} G</span></button>`;
    }).join('') || '<p class="empty">Ausverkauft. Neue Ware gibt es, wenn du von einem Abenteuer zurückkehrst.</p>';
    const sell = game.bag.map((it, i) => `<button class="trow" data-sell="${i}">
        <span class="tleft">${itemLabel(it)}</span><span class="price">+${sellPrice(it)} G</span></button>`).join('') || '<p class="empty">Dein Rucksack ist leer.</p>';
    body = `<h3>Kaufen</h3>
      <button class="trow" data-potion ${game.gold < potionPrice(d) ? 'disabled' : ''}><span class="tleft"><span class="iname">Heiltrank</span><span class="istats">Heilt 50 % deiner LP · du hast ${game.potions}</span></span><span class="price">${potionPrice(d)} G</span></button>
      ${stock}
      <h3>Verkaufen</h3>${sell}`;
  } else if (townTab === 'inn') {
    const p = game.player;
    body = `<h3>Gasthaus „Zur letzten Glut“</h3>
      <p class="camp-intro">Ein warmes Bett und eine Schale Eintopf: volle Lebenspunkte, Gift und Feuer geheilt, alle Abklingzeiten zurückgesetzt.</p>
      <p>LP ${p.hp} / ${p.maxHp}</p>
      <button class="primary wide" data-rest ${game.gold < restPrice(d) ? 'disabled' : ''}>Rasten · ${restPrice(d)} Gold</button>`;
  } else {
    const offered = game.quests.filter((q) => q.state === 'offered');
    const active = game.quests.filter((q) => q.state === 'active');
    body = `<h3>Deine Aufträge</h3>${active.map((q) => `<div class="quest ${q.progress >= q.goal ? 'ready' : ''}">${questLine(q)}${q.progress >= q.goal ? `<button data-claim="${q.id}" class="primary">Belohnung abholen</button>` : ''}</div>`).join('') || '<p class="empty">Noch keine. Nimm einen Auftrag von der Tafel an.</p>'}
      <h3>Auftragstafel</h3>${offered.map((q) => `<div class="quest">${questLine(q)}<button data-accept="${q.id}">Annehmen</button></div>`).join('') || '<p class="empty">Die Tafel ist leer.</p>'}`;
  }
  townEl.innerHTML = `<div class="talents-inner town-inner">
    <div class="camp-head"><h2>Varn</h2><span class="wallet">${game.gold} Gold</span></div>
    <div class="tabs">${tabs.map(([id, label]) => `<button data-tab="${id}" class="${townTab === id ? 'on' : ''}">${label}${id === 'quests' && game.quests.some((q) => q.state === 'active' && q.progress >= q.goal) ? ' ●' : ''}</button>`).join('')}</div>
    ${body}
    <div class="camp-foot"><button id="town-close" class="primary">Varn verlassen</button></div>
  </div>`;
  townEl.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => (b.onclick = () => { townTab = b.dataset.tab as typeof townTab; renderTown(); }));
  townEl.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((b) => (b.onclick = () => game.buyItem(Number(b.dataset.buy))));
  townEl.querySelectorAll<HTMLButtonElement>('[data-sell]').forEach((b) => (b.onclick = () => game.sellItem(Number(b.dataset.sell))));
  townEl.querySelectorAll<HTMLButtonElement>('[data-accept]').forEach((b) => (b.onclick = () => game.acceptQuest(Number(b.dataset.accept))));
  townEl.querySelectorAll<HTMLButtonElement>('[data-claim]').forEach((b) => (b.onclick = () => game.claimQuest(Number(b.dataset.claim))));
  townEl.querySelector<HTMLButtonElement>('[data-potion]')!?.addEventListener('click', () => game.buyPotion());
  townEl.querySelector<HTMLButtonElement>('[data-rest]')?.addEventListener('click', () => game.rest());
  $('town-close').onclick = () => game.closeTown();
  if (townEl.classList.contains('hidden')) {
    townEl.classList.remove('hidden');
    townEl.scrollTop = 0;
  }
}

/** Use the ability in bar slot `slot` (0-based). */
function useSlot(slot: number) {
  const i = game.abilities.findIndex((a) => Number(a.key) - 1 === slot);
  if (i >= 0) game.useAbility(i);
  else if (game.state === 'playing') openTalents();
}

// ---------- talents ----------
const talentsEl = $('talents');
function openTalents() {
  if (game.state !== 'playing') return;
  game.travel = null;
  renderTalents();
  talentsEl.classList.remove('hidden');
  talentsEl.scrollTop = 0;
}
function closeTalents() {
  talentsEl.classList.add('hidden');
}

function renderTalents() {
  const pts = game.talentPoints;
  const bar = Array.from({ length: ACTIVE_SLOTS }, (_, i) => {
    const id = game.slots[i];
    const t = id ? TALENTS[id] : null;
    return `<button class="tslot ${t ? '' : 'free'}" ${t ? `data-slot="${id}"` : 'disabled'}>
      <kbd>${i + 1}</kbd><span>${t ? t.name : 'frei'}</span>${t ? '<small>herausnehmen</small>' : ''}</button>`;
  }).join('');
  const trees = (CLASS_TREES[game.classDef.id] ?? CLASS_TREES.glutklinge).map((treeId) => {
    const tree = TREES[treeId];
    const cards = tree.talents.map((id) => {
      const t = TALENTS[id];
      const r = game.rank(id);
      const need = TIER_LEVEL[t.tier];
      const locked = game.level < need;
      const maxed = r >= t.maxRank;
      const canLearn = !locked && !maxed && pts > 0;
      const pips = Array.from({ length: t.maxRank }, (_, i) => `<i class="${i < r ? 'on' : ''}"></i>`).join('');
      const cd = t.kind === 'active' ? ` · Abklingzeit ${cooldownFor(t, Math.max(1, r))}` : '';
      const now = r ? t.desc(r) : t.desc(1);
      const next = r && !maxed ? `<p class="tnext">Rang ${r + 1}: ${t.desc(r + 1)}</p>` : '';
      const inBar = game.slots.includes(id);
      const slotBtn = t.kind === 'active' && r
        ? `<button class="tbar ${inBar ? 'on' : ''}" data-toggle="${id}">${inBar ? 'In der Leiste' : 'In die Leiste'}</button>`
        : '';
      return `<div class="talent ${r ? 'learned' : ''} ${locked ? 'locked' : ''}">
        <div class="thead"><b>${t.name}</b><span class="tkind ${t.kind}">${t.kind === 'active' ? 'Aktiv' : 'Passiv'}${cd}</span></div>
        <div class="pips">${pips}</div>
        <p class="tdesc">${now}</p>${next}
        <div class="tbtns">${slotBtn}${locked
          ? `<span class="treq">ab Stufe ${need}</span>`
          : `<button class="tlearn" data-learn="${id}" ${canLearn ? '' : 'disabled'}>${maxed ? 'Maximal' : r ? `Rang ${r + 1} lernen` : 'Lernen'}</button>`}</div>
      </div>`;
    }).join('');
    return `<section class="tree"><h3 style="color:${tree.color}">${tree.name}</h3>${cards}</section>`;
  }).join('');
  talentsEl.innerHTML = `<div class="talents-inner">
    <div class="camp-head">
      <h2>Talente</h2>
      <span class="wallet ${pts ? 'has' : ''}">${pts} ${pts === 1 ? 'Punkt' : 'Punkte'} frei</span>
    </div>
    <p class="camp-intro">${game.classDef.name} · Stufe ${game.level}. Jeder Stufenaufstieg bringt einen Talentpunkt. Gelernte aktive Talente legst du in deine Leiste mit ${ACTIVE_SLOTS} Plätzen.</p>
    <h3>Leiste</h3>
    <div class="tslots">${bar}</div>
    <div class="trees">${trees}</div>
    <div class="camp-foot"><button id="talents-close" class="primary">Zurück zum Spiel</button></div>
  </div>`;
  talentsEl.querySelectorAll<HTMLButtonElement>('[data-learn]').forEach((b) => (b.onclick = () => game.learnTalent(b.dataset.learn!)));
  talentsEl.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach((b) => (b.onclick = () => game.toggleSlot(b.dataset.toggle!)));
  talentsEl.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach((b) => (b.onclick = () => game.toggleSlot(b.dataset.slot!)));
  $('talents-close').onclick = closeTalents;
}

function itemLabel(it: Item) {
  return `<span class="iname" style="color:${RARITY[it.rarity].color}">${it.name}</span>
    <span class="istats">${formatStats(it.stats).join(' · ') || 'keine Werte'}</span>`;
}

/** Tap runs `onTap`; holding for half a second runs `onHold` instead (used for ability info on phones). */
function bindPress(el: HTMLElement, onTap: () => void, onHold: () => void) {
  let timer = 0;
  let held = false;
  el.addEventListener('pointerdown', () => {
    held = false;
    timer = window.setTimeout(() => {
      held = true;
      onHold();
    }, 500);
  });
  const cancel = () => clearTimeout(timer);
  el.addEventListener('pointerup', cancel);
  el.addEventListener('pointerleave', cancel);
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('click', () => {
    if (!held) onTap();
    held = false;
  });
}

function renderGear() {
  const gear = $('gear');
  const p = game.player;
  const free = game.freePoints;
  const attrRows = ATTRS.map(
    (a) => `<div class="attr">
      <div class="attr-info"><b>${a.name}</b> <span class="attr-val">${game.attrs[a.id]}</span><small>${a.desc}</small></div>
      <button data-attr="${a.id}" ${free > 0 ? '' : 'disabled'} aria-label="${a.name} erhöhen">+</button>
    </div>`,
  ).join('');
  gear.innerHTML = `<div class="gear-head"><h3>Held · ${game.classDef.name} · Stufe ${game.level}</h3><button id="gear-close" aria-label="Zurück zum Spiel">Zurück</button></div>
    <button id="open-talents" class="talents-btn ${game.talentPoints ? 'alert' : ''}">Talente${game.talentPoints ? ` · ${game.talentPoints} ${game.talentPoints === 1 ? 'Punkt' : 'Punkte'} frei` : ''}</button>
    <div class="hero">
      <div class="doll"><img src="${game.playerSprite().toDataURL()}" alt="Deine Figur" /></div>
      <div class="hero-stats">
        <span>LP</span><b>${Math.max(0, p.hp)} / ${p.maxHp}</b>
        <span>Angriff</span><b>${p.atk}</b>
        <span>Rüstung</span><b>${p.def}</b>
        <span>Krit</span><b>${p.crit} %</b>
        <span>Lebensraub</span><b>${p.leech} %</b>
        <span>Entzündung</span><b>${p.ignite} %</b>
        ${game.dodge ? `<span>Ausweichen</span><b>${game.dodge} %</b>` : ""}${game.regen ? `<span>Regeneration</span><b>${game.regen} / 3 Züge</b>` : ""}${game.thorns ? `<span>Dornen</span><b>${game.thorns}</b>` : ""}
        <span>Fähigkeiten</span><b>+${Math.round((game.willMult() - 1) * 100)} %</b>
      </div>
    </div>
    <h3 class="${free ? 'points' : ''}">Attribute${free ? ` · ${free} ${free === 1 ? 'Punkt' : 'Punkte'} frei` : ''}</h3>
    ${attrRows}
    ${free ? '' : '<div class="empty">Mit jedem Stufenaufstieg bekommst du 2 neue Punkte.</div>'}
    ${questList()}
    ${takenBlessings().length ? `<h3>Segen · bis zum Ende des Laufs</h3>${takenBlessings().map((b) => `<div class="blessing"><b>✦ ${b.name}</b><small>${b.desc}</small></div>`).join('')}` : ''}
    <h3>Ausrüstung</h3>`;
  gear.querySelectorAll<HTMLButtonElement>('[data-attr]').forEach((b) => {
    b.onclick = () => game.raiseAttr(b.dataset.attr as (typeof ATTRS)[number]['id']);
  });
  $('gear-close').onclick = () => document.body.classList.remove('gear-open');
  $('open-talents').onclick = openTalents;
  const bagBtn = $('btn-bag');
  const unspent = free + game.talentPoints;
  bagBtn.textContent = unspent ? `Held ● ${unspent}` : `Held ${game.bag.length}/${game.bagSize}`;
  bagBtn.classList.toggle('alert', unspent > 0);
  for (const slot of SLOT_ORDER) {
    const it = game.equipment[slot];
    const row = document.createElement('div');
    row.className = 'slot';
    row.innerHTML = `<span class="slabel">${SLOT_LABEL[slot]}</span><div>${it ? itemLabel(it) : '<span class="empty">leer</span>'}</div>`;
    if (it) row.title = `${it.name} (${RARITY[it.rarity].name})\n${formatStats(it.stats, true).join('\n')}`;
    gear.appendChild(row);
  }
  const h = document.createElement('h3');
  h.textContent = `Rucksack ${game.bag.length}/${game.bagSize}`;
  gear.appendChild(h);
  if (!game.bag.length) {
    const e = document.createElement('div');
    e.className = 'empty';
    e.textContent = 'Leer. Besiege Gegner, um Beute zu finden.';
    gear.appendChild(e);
  }
  game.bag.forEach((it, i) => {
    const row = document.createElement('div');
    row.className = 'bagrow';
    const diff = diffStats(it, game.equipment[game.slotFor(it)]);
    const diffText = formatStats(diff, true).join('\n') || 'keine Änderung';
    const equip = document.createElement('button');
    equip.className = 'bagitem';
    equip.innerHTML = `${itemLabel(it)}<span class="idiff">${formatStats(diff)
      .map((t) => `<b class="${t.startsWith('+') ? 'up' : 'down'}">${t}</b>`)
      .join(' ')}</span><span class="tap">Antippen zum Anlegen</span>`;
    equip.title = `${SLOT_LABEL[it.slot]} · ${RARITY[it.rarity].name}\nAnlegen, im Vergleich zur aktuellen Ausrüstung:\n${diffText}`;
    equip.onclick = () => game.equip(i);
    const drop = document.createElement('button');
    drop.className = 'drop';
    drop.textContent = '×';
    drop.title = 'Wegwerfen';
    drop.onclick = () => game.discard(i);
    row.append(equip, drop);
    gear.appendChild(row);
  });
}

function renderShrine() {
  const el = $('shrine');
  const choice = game.shrineChoice;
  if (!choice || game.state !== 'playing') {
    el.classList.add('hidden');
    return;
  }
  el.innerHTML = `<div class="menu-box">
    <h2>Schrein</h2>
    <p class="menu-note">Ein uralter Schrein glimmt in der Dunkelheit. Er gewährt dir einen Segen für diesen Lauf.</p>
    ${choice.map((b, i) => `<button data-bless="${i}"><b>${b.name}</b><small>${b.desc}</small></button>`).join('')}
    <button data-bless="-1" class="danger">Unberührt lassen</button>
  </div>`;
  el.querySelectorAll<HTMLButtonElement>('[data-bless]').forEach((b) => {
    b.onclick = () => game.chooseBlessing(Number(b.dataset.bless));
  });
  el.classList.remove('hidden');
}

function renderOverlay() {
  applyMinimap();
  renderShrine();
  const m = game.meta;
  const metaLine = `<p class="meta">Läufe ${m.runs} · Siege ${m.wins ?? 0} · Größte Gefahr ${m.bestDepth} · Höchste Stufe ${m.bestLevel} · Gegner besiegt ${m.totalKills}</p>`;
  const saved = game.savedRunInfo();
  if (game.state === 'title' && saved) {
    overlay.innerHTML = `
      <h2>Ember Hollow</h2>
      <p>Dein Lauf wartet auf dich: <b>${saved}</b>.</p>
      <div class="overlay-buttons">
        <button id="resume">Lauf fortsetzen</button>
        <button id="open-camp">Lager · ◆ ${m.shards}</button>
        <button id="start" class="danger">Aufgeben und neu starten</button>
      </div>
      ${metaLine}`;
  } else if (game.state === 'title') {
    overlay.innerHTML = `
      <h2>Ember Hollow</h2>
      <p>Rund um die erloschene Stadt Varn glimmt die Glutsenke. Erkunde die Oberwelt, nimm Aufträge an und befreie die Dungeons in der Reihenfolge, die du wählst.
      Der Tod ist endgültig, doch jeder Lauf bringt dich weiter.</p>
      <p class="controls">${mobileQuery.matches
        ? 'Tippen: hinlaufen oder angreifen · Wischen: ein Schritt · Auf dich tippen: warten · Fähigkeit gedrückt halten: Info'
        : 'Bewegen: Pfeiltasten/WASD/Numpad oder Klick · Fähigkeiten: 1–5 · Trank: H · Talente: T · Warten: Leertaste'}</p>
      <div class="overlay-buttons">
        <button id="start">Neuer Lauf als ${selectedClassName()}</button>
        <button id="open-camp">Lager · ◆ ${m.shards}</button>
      </div>
      ${metaLine}`;
  } else if (game.state === 'won') {
    overlay.innerHTML = `
      <h2>Sieg!</h2>
      <p>Der Leerenwächter ist gefallen und die Glutsenke ist frei. ${game.classDef.name}, Stufe ${game.level}, nach ${game.turn} Runden und ${game.kills} besiegten Gegnern.</p>
      <p class="gain">Du bringst <b>${game.shards} ◆ Glutsplitter</b> mit nach Hause.</p>
      <div class="overlay-buttons">
        <button id="open-camp">Ins Lager · ◆ ${m.shards}</button>
        <button id="start">Neuer Lauf [R]</button>
      </div>
      ${metaLine}`;
  } else if (game.state === 'dead') {
    overlay.innerHTML = `
      <h2>${game.abandoned ? 'Aufgegeben' : 'Gefallen'}</h2>
      <p>${game.abandoned ? 'Lauf aufgegeben' : `Getötet von <b>${game.deathCause}</b>`} ${game.site ? `in ${game.site.name}` : 'in der Oberwelt'} (Gefahr ${game.depth}), Stufe ${game.level}, nach ${game.turn} Runden und ${game.kills} besiegten Gegnern.</p>
      <p class="gain">Du behältst <b>${game.shards} ◆ Glutsplitter</b>. Gib sie im Lager für dauerhafte Verbesserungen aus.</p>
      <div class="overlay-buttons">
        <button id="open-camp">Ins Lager · ◆ ${m.shards}</button>
        <button id="start">Neuer Lauf [R]</button>
      </div>
      ${metaLine}`;
  } else {
    overlay.classList.add('hidden');
    return;
  }
  overlay.classList.remove('hidden');
  $('start').onclick = () => game.newRun();
  $('open-camp').onclick = openCamp;
  document.getElementById('resume')?.addEventListener('click', () => game.loadRun());
}

const selectedClassName = () => CLASSES.find((c) => c.id === game.meta.selectedClass)?.name ?? 'Glutklinge';

// ---------- camp (meta progression) ----------
const camp = $('camp');
const spriteUrls: Record<string, string> = {};
const spriteUrl = (key: string) => (spriteUrls[key] ??= SPRITES[key].toDataURL());

function openCamp() {
  renderCamp();
  camp.classList.remove('hidden');
  camp.scrollTop = 0;
}
function closeCamp() {
  camp.classList.add('hidden');
  renderOverlay();
}

function renderCamp() {
  const m = game.meta;
  const classes = CLASSES.map((c) => {
    const owned = m.unlocked.includes(c.id);
    const selected = m.selectedClass === c.id;
    const label = selected ? 'Ausgewählt' : owned ? 'Auswählen' : `Freischalten · ◆ ${c.cost}`;
    const disabled = selected || (!owned && m.shards < c.cost);
    return `<div class="card ${selected ? 'selected' : ''} ${owned ? '' : 'locked'}">
      <img src="${spriteUrl(c.sprite)}" alt="" />
      <div class="card-body">
        <h4>${c.name}</h4>
        <p>${c.desc}</p>
        <p class="small">LP ${c.hp} · Angriff ${c.atk + 2} · Rüstung ${c.def}<br />${c.abilities}</p>
        <button data-class="${c.id}" ${disabled ? 'disabled' : ''}>${label}</button>
      </div>
    </div>`;
  }).join('');
  const upgrades = UPGRADES.map((u) => {
    const r = rank(m, u.id);
    const cost = nextCost(m, u);
    const pips = u.costs.map((_, i) => `<i class="${i < r ? 'on' : ''}"></i>`).join('');
    const label = cost === null ? 'Maximal' : `◆ ${cost}`;
    const disabled = cost === null || m.shards < cost;
    return `<div class="upgrade">
      <div class="up-info"><h4>${u.name}</h4><p>${u.desc}</p><div class="pips">${pips}</div></div>
      <button data-upgrade="${u.id}" ${disabled ? 'disabled' : ''}>${label}</button>
    </div>`;
  }).join('');
  camp.innerHTML = `
    <div class="camp-inner">
      <div class="camp-head">
        <h2>Lager</h2>
        <span class="wallet">◆ ${m.shards} Glutsplitter</span>
      </div>
      <p class="camp-intro">Am Rand der Glutsenke ruhst du dich aus. Glutsplitter aus deinen Läufen machen dich hier dauerhaft stärker.
      ${game.hasSavedRun() ? '<br /><b>Hinweis:</b> Dein laufender Lauf ist gespeichert. Neue Verbesserungen und Klassen gelten ab dem nächsten Lauf; Splitter aus dem aktuellen Lauf bekommst du an seinem Ende.' : ''}</p>
      <h3>Klassen</h3>
      <div class="cards">${classes}</div>
      <h3>Verbesserungen</h3>
      <div class="upgrades">${upgrades}</div>
      <button id="camp-reset" class="danger reset">Fortschritt zurücksetzen</button>
      <div class="camp-foot">
        <button id="camp-back">Zurück</button>
        <button id="camp-start" class="primary">${game.hasSavedRun() ? 'Lauf fortsetzen' : `Lauf starten als ${selectedClassName()}`}</button>
      </div>
    </div>`;
  camp.querySelectorAll<HTMLButtonElement>('[data-class]').forEach((b) => {
    b.onclick = () => {
      if (chooseClass(m, b.dataset.class!)) {
        audio.play('buy');
        renderCamp();
      }
    };
  });
  camp.querySelectorAll<HTMLButtonElement>('[data-upgrade]').forEach((b) => {
    b.onclick = () => {
      if (buyUpgrade(m, b.dataset.upgrade!)) {
        audio.play('buy');
        renderCamp();
      }
    };
  });
  $('camp-back').onclick = closeCamp;
  // Two taps: the first arms the button, the second wipes all camp progress.
  const reset = $('camp-reset');
  reset.onclick = () => {
    if (!reset.classList.contains('armed')) {
      reset.classList.add('armed');
      reset.textContent = 'Wirklich alles löschen? Nochmal tippen';
      return;
    }
    game.clearSavedRun();
    resetMeta(game.meta);
    renderOverlay();
    renderCamp();
  };
  $('camp-start').onclick = () => {
    camp.classList.add('hidden');
    if (!(game.hasSavedRun() && game.loadRun())) game.newRun();
  };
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
  if (!camp.classList.contains('hidden')) {
    if (key === 'Escape') closeCamp();
    return;
  }
  if (game.townOpen) {
    if (key === 'Escape') game.closeTown();
    return;
  }
  if (!talentsEl.classList.contains('hidden')) {
    if (key === 'Escape' || key === 't') closeTalents();
    return;
  }
  if (key === 'Escape') {
    if (menu.classList.contains('hidden')) openMenu();
    else closeMenu();
    return;
  }
  if (!menu.classList.contains('hidden')) return;
  if (game.shrineChoice) {
    if (['1', '2', '3'].includes(key)) game.chooseBlessing(Number(key) - 1);
    return;
  }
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
  if (['1', '2', '3', '4', '5'].includes(key) && !ev.code.startsWith('Numpad')) {
    useSlot(Number(key) - 1);
  } else if (key === 'h' || key === '6') {
    game.drinkPotion();
  } else if (key === 't') {
    openTalents();
  } else if (key === ' ' || key === '.' || ev.code === 'Numpad5') {
    ev.preventDefault();
    game.wait();
  } else if (key === 'm') {
    toggleMiniBig();
  } else if (key === 'Enter' || key === '>') {
    ev.preventDefault();
    game.descend();
  }
});

// Tap = walk to / attack the tile, swipe = one step in that direction (8 directions).
let pointerStart: { x: number; y: number; id: number } | null = null;
canvas.addEventListener('pointerdown', (ev) => {
  pointerStart = { x: ev.clientX, y: ev.clientY, id: ev.pointerId };
});
canvas.addEventListener('pointercancel', () => (pointerStart = null));
canvas.addEventListener('pointerup', (ev) => {
  if (!pointerStart || pointerStart.id !== ev.pointerId) return;
  const dx = ev.clientX - pointerStart.x;
  const dy = ev.clientY - pointerStart.y;
  pointerStart = null;
  if (Math.hypot(dx, dy) > 30) {
    const sector = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
    const dirs: [number, number][] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
    const [mx, my] = dirs[(sector + 8) % 8];
    game.move(mx, my);
    return;
  }
  const rect = canvas.getBoundingClientRect();
  const sx = ((ev.clientX - rect.left) / rect.width) * canvas.width;
  const sy = ((ev.clientY - rect.top) / rect.height) * canvas.height;
  const { cx, cy } = game.camera();
  game.clickTile(cx + Math.floor(sx / TILE), cy + Math.floor(sy / TILE));
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

$('btn-potion').onclick = () => game.drinkPotion();
$('btn-wait').onclick = () => game.wait();
$('btn-stairs').onclick = () => game.descend();
$('btn-bag').onclick = () => document.body.classList.add('gear-open');
$('stats').addEventListener('click', (e) => {
  if (!(e.target as HTMLElement).closest('#hud-blessings')) return;
  document.body.classList.add('gear-open');
  requestAnimationFrame(() => document.querySelector('#gear .blessing')?.scrollIntoView({ block: 'center' }));
});

// ---------- audio ----------
game.sfx = (name) => audio.play(name);
// Browsers (especially on phones) only allow audio after a user gesture.
const unlockAudio = () => audio.unlock();
window.addEventListener('pointerdown', unlockAudio, { capture: true });
window.addEventListener('keydown', unlockAudio, { capture: true });

// ---------- menu (pause) ----------
const menu = $('menu');
let confirmAbandon = false;

function openMenu() {
  confirmAbandon = false;
  game.travel = null;
  renderMenu();
  menu.classList.remove('hidden');
}
function closeMenu() {
  menu.classList.add('hidden');
}

function renderMenu() {
  const playing = game.state === 'playing';
  $('menu-box').innerHTML = `
    <h2>Menü</h2>
    ${playing ? `<button id="m-resume" class="primary">Weiter</button>
      <button id="m-camp">Ins Lager <small>Lauf wird gespeichert</small></button>
      <button id="m-abandon" class="danger">${confirmAbandon ? 'Wirklich aufgeben? Nochmal tippen' : 'Lauf aufgeben'} <small>Splitter bleiben erhalten</small></button>` : ''}
    <div class="menu-toggles">
      <button id="m-music" aria-pressed="${audio.musicOn}">♫ Musik ${audio.musicOn ? 'an' : 'aus'}</button>
      <button id="m-sfx" aria-pressed="${audio.sfxOn}">♪ Ton ${audio.sfxOn ? 'an' : 'aus'}</button>
      <button id="m-map" aria-pressed="${miniShown}">▦ Karte ${miniShown ? 'an' : 'aus'}</button>
    </div>
    ${playing ? '<p class="menu-note">Dein Lauf wird nach jedem Zug automatisch gespeichert. Du kannst die App jederzeit schließen.</p>' : '<button id="m-close">Schließen</button>'}`;
  document.getElementById('m-resume')?.addEventListener('click', closeMenu);
  document.getElementById('m-close')?.addEventListener('click', closeMenu);
  document.getElementById('m-camp')?.addEventListener('click', () => {
    closeMenu();
    game.suspendRun();
    openCamp();
  });
  document.getElementById('m-abandon')?.addEventListener('click', () => {
    if (!confirmAbandon) {
      confirmAbandon = true;
      renderMenu();
      return;
    }
    closeMenu();
    game.abandonRun();
  });
  $('m-music').onclick = () => {
    audio.setMusic(!audio.musicOn);
    renderMenu();
  };
  $('m-map').onclick = () => {
    miniShown = !miniShown;
    localStorage.setItem(MINI_KEY, miniShown ? 'on' : 'off');
    applyMinimap();
    renderMenu();
  };
  $('m-sfx').onclick = () => {
    audio.setSfx(!audio.sfxOn);
    renderMenu();
  };
}
$('btn-menu').onclick = openMenu;
menu.addEventListener('click', (e) => {
  if (e.target === menu) closeMenu();
});

// ---------- render loop ----------
let last = performance.now();
let travelClock = 0;
let miniClock = 1;
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  // Auto-walk advances one tile every ~90 ms so the movement stays readable.
  if (game.travel) {
    travelClock += dt;
    if (travelClock >= 0.09) {
      travelClock = 0;
      game.stepTravel();
    }
  } else travelClock = 0;
  game.draw(ctx, dt);
  miniClock += dt;
  if (miniShown && game.state === 'playing' && miniClock > 0.12) {
    miniClock = 0;
    game.drawMinimap(miniCtx, MINI_PX, Math.floor(now / 400) % 2 === 0);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
resize();
// Resume a saved run straight away if there is one? Show the title with a "continue" button instead.
renderOverlay();
window.addEventListener('pagehide', () => game.saveRun());

// Android may discard canvas memory while the app is in the background. When we come
// back, redraw all sprites and re-create the view canvases so the map is not black.
function restoreGraphics() {
  rebuildSprites();
  resize();
  miniClock = 1;
  applyMinimap();
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') restoreGraphics();
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) restoreGraphics();
});
canvas.addEventListener('contextrestored', restoreGraphics);
minimap.addEventListener('contextrestored', restoreGraphics);

// Offline support and installability (only in the production build).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

// Handy for debugging in the browser console during development.
if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game;
