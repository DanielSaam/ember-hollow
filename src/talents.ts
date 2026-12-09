// Talent trees: every class has three trees with active and passive talents.
// Talent points come with each level-up; ranks make talents stronger.

export type TalentKind = 'active' | 'passive';

export interface TalentDef {
  id: string;
  name: string;
  kind: TalentKind;
  /** 0–2: tier 1 needs level 1, tier 2 level 3, tier 3 level 6. */
  tier: number;
  maxRank: number;
  /** Base cooldown of an active talent; every second rank takes one turn off. */
  cooldown?: number;
  /** Which effect code runs it (several talents can share one). */
  impl?: string;
  desc: (rank: number) => string;
}

export interface TreeDef {
  id: string;
  name: string;
  color: string;
  talents: string[];
}

export const TIER_LEVEL = [1, 3, 6];
export const ACTIVE_SLOTS = 5;
export const TALENT_POINTS_START = 1;
export const TALENT_POINTS_PER_LEVEL = 1;

const pct = (v: number) => `${Math.round(v * 100)} %`;

/** Numbers behind each talent, shared by the descriptions and the game code. */
export const TV = {
  ansturm: (r: number) => 1.45 + 0.15 * r,
  klingensturm: (r: number) => 0.8 + 0.15 * r,
  waffenAtk: (r: number) => r,
  waffenCrit: (r: number) => 2 * r,
  hinrichten: (r: number) => 1.5 + 0.2 * r,
  glutbolzen: (r: number) => 0.95 + 0.15 * r,
  flammenwirbel: (r: number) => 0.85 + 0.1 * r,
  flammenBurn: (r: number) => 2 + Math.ceil(r / 2),
  glutherz: (r: number) => 6 * r,
  glutherzBurn: (r: number) => r,
  feuersbrunst: (r: number) => 0.08 * r,
  zweiterAtem: (r: number) => 0.2 + 0.05 * r,
  zaehigkeit: (r: number) => 0.05 * r,
  ausweichen: (r: number) => 3 * r,
  erholung: (r: number) => r,
  funkenbolzen: (r: number) => 1.2 + 0.15 * r,
  feuerring: (r: number) => 0.8 + 0.12 * r,
  meteor: (r: number) => 1.4 + 0.2 * r,
  brandmeister: (r: number) => 6 * r,
  blinzelnRange: (r: number) => 5 + Math.floor(r / 2),
  kettenblitz: (r: number) => 0.7 + 0.12 * r,
  kettenblitzTargets: (r: number) => 2 + Math.floor(r / 2),
  zeitdehnung: (r: number) => r,
  funkenfokus: (r: number) => 0.06 * r,
  schildstoss: (r: number) => 1.0 + 0.15 * r,
  schildstossStun: (r: number) => 2 + Math.floor(r / 4),
  bollwerk: (r: number) => 0.2 + 0.04 * r,
  schildwall: (r: number) => r,
  vergeltung: (r: number) => 2 * r,
  erdstampfer: (r: number) => 0.7 + 0.1 * r,
  felsenhaut: (r: number) => 0.04 * r,
  erdbeben: (r: number) => 0.9 + 0.15 * r,
};

export const TALENTS: Record<string, TalentDef> = {
  // ---- Klingenkunst ----
  ansturm: {
    id: 'ansturm', name: 'Ansturm', kind: 'active', tier: 0, maxRank: 5, cooldown: 6,
    desc: (r) => `Stürmt bis zu 4 Felder auf den nächsten Gegner zu und trifft mit ${pct(TV.ansturm(r))} Schaden.`,
  },
  waffenmeister: {
    id: 'waffenmeister', name: 'Waffenmeister', kind: 'passive', tier: 0, maxRank: 5,
    desc: (r) => `+${TV.waffenAtk(r)} Angriff und +${TV.waffenCrit(r)} % Krit-Chance.`,
  },
  klingensturm: {
    id: 'klingensturm', name: 'Klingensturm', kind: 'active', tier: 1, maxRank: 5, cooldown: 7,
    desc: (r) => `Ein Rundumschlag trifft alle angrenzenden Gegner mit ${pct(TV.klingensturm(r))} Schaden.`,
  },
  hinrichten: {
    id: 'hinrichten', name: 'Hinrichten', kind: 'active', tier: 2, maxRank: 5, cooldown: 10,
    desc: (r) => `Ein wuchtiger Schlag gegen einen angrenzenden Gegner: ${pct(TV.hinrichten(r))} Schaden, doppelt gegen Gegner unter 35 % LP.`,
  },
  // ---- Glut ----
  glutbolzen: {
    id: 'glutbolzen', name: 'Glutbolzen', kind: 'active', tier: 0, maxRank: 5, cooldown: 4,
    desc: (r) => `Schleudert einen Glutbolzen auf den nächsten sichtbaren Gegner (Reichweite 7, ${pct(TV.glutbolzen(r))} Schaden).`,
  },
  glutherz: {
    id: 'glutherz', name: 'Glutherz', kind: 'passive', tier: 0, maxRank: 5,
    desc: (r) => `+${TV.glutherz(r)} % Entzündungschance, Brand verursacht +${TV.glutherzBurn(r)} Schaden pro Runde.`,
  },
  flammenwirbel: {
    id: 'flammenwirbel', name: 'Flammenwirbel', kind: 'active', tier: 1, maxRank: 5, cooldown: 8,
    desc: (r) => `Trifft alle angrenzenden Gegner mit ${pct(TV.flammenwirbel(r))} Schaden und setzt sie ${TV.flammenBurn(r)} Runden in Brand.`,
  },
  feuersbrunst: {
    id: 'feuersbrunst', name: 'Feuersbrunst', kind: 'passive', tier: 2, maxRank: 5,
    desc: (r) => `+${pct(TV.feuersbrunst(r))} Schaden gegen brennende Gegner.`,
  },
  // ---- Überleben (alle Klassen) ----
  zweiterAtem: {
    id: 'zweiterAtem', name: 'Zweiter Atem', kind: 'active', tier: 0, maxRank: 5, cooldown: 16,
    desc: (r) => `Heilt ${pct(TV.zweiterAtem(r))} deiner maximalen Lebenspunkte.`,
  },
  zaehigkeit: {
    id: 'zaehigkeit', name: 'Zähigkeit', kind: 'passive', tier: 0, maxRank: 5,
    desc: (r) => `+${pct(TV.zaehigkeit(r))} maximale Lebenspunkte.`,
  },
  ausweichschritt: {
    id: 'ausweichschritt', name: 'Ausweichschritt', kind: 'passive', tier: 1, maxRank: 5,
    desc: (r) => `+${TV.ausweichen(r)} % Chance, Angriffen auszuweichen.`,
  },
  erholung: {
    id: 'erholung', name: 'Erholung', kind: 'passive', tier: 2, maxRank: 5,
    desc: (r) => `Regeneriert ${TV.erholung(r)} LP alle 3 Züge.`,
  },
  // ---- Pyromantie ----
  funkenbolzen: {
    id: 'funkenbolzen', name: 'Funkenbolzen', kind: 'active', tier: 0, maxRank: 5, cooldown: 2,
    desc: (r) => `Ein starker Bolzen auf den nächsten sichtbaren Gegner (Reichweite 7, ${pct(TV.funkenbolzen(r))} Schaden).`,
  },
  brandmeister: {
    id: 'brandmeister', name: 'Brandmeister', kind: 'passive', tier: 0, maxRank: 5,
    desc: (r) => `+${TV.brandmeister(r)} % Entzündungschance, Brand verursacht +${TV.glutherzBurn(r)} Schaden pro Runde.`,
  },
  feuerring: {
    id: 'feuerring', name: 'Feuerring', kind: 'active', tier: 1, maxRank: 5, cooldown: 7,
    desc: (r) => `Ein Flammenring trifft alle Gegner im Umkreis von 2 Feldern mit ${pct(TV.feuerring(r))} Schaden und setzt sie in Brand.`,
  },
  meteor: {
    id: 'meteor', name: 'Meteor', kind: 'active', tier: 2, maxRank: 5, cooldown: 12,
    desc: (r) => `Lässt einen Meteor auf den nächsten Gegner stürzen: ${pct(TV.meteor(r))} Schaden an ihm und allen Gegnern daneben.`,
  },
  // ---- Arkanes ----
  blinzeln: {
    id: 'blinzeln', name: 'Blinzeln', kind: 'active', tier: 0, maxRank: 5, cooldown: 9,
    desc: (r) => `Teleportiert dich bis zu ${TV.blinzelnRange(r)} Felder weit an die sicherste sichtbare Stelle.`,
  },
  funkenfokus: {
    id: 'funkenfokus', name: 'Funkenfokus', kind: 'passive', tier: 0, maxRank: 5,
    desc: (r) => `+${pct(TV.funkenfokus(r))} Schaden und Heilung aller Fähigkeiten.`,
  },
  kettenblitz: {
    id: 'kettenblitz', name: 'Kettenblitz', kind: 'active', tier: 1, maxRank: 5, cooldown: 6,
    desc: (r) => `Ein Blitz springt zwischen bis zu ${TV.kettenblitzTargets(r)} sichtbaren Gegnern (${pct(TV.kettenblitz(r))} Schaden).`,
  },
  zeitdehnung: {
    id: 'zeitdehnung', name: 'Zeitdehnung', kind: 'passive', tier: 2, maxRank: 3,
    desc: (r) => `Alle Abklingzeiten −${TV.zeitdehnung(r)} ${TV.zeitdehnung(r) === 1 ? 'Runde' : 'Runden'}.`,
  },
  // ---- Schildkunst ----
  schildstoss: {
    id: 'schildstoss', name: 'Schildstoß', kind: 'active', tier: 0, maxRank: 5, cooldown: 5,
    desc: (r) => `Rammt einen angrenzenden Gegner (${pct(TV.schildstoss(r))} Schaden) und betäubt ihn ${TV.schildstossStun(r)} Runden.`,
  },
  schildwall: {
    id: 'schildwall', name: 'Schildwall', kind: 'passive', tier: 0, maxRank: 5,
    desc: (r) => `+${TV.schildwall(r)} Rüstung.`,
  },
  bollwerk: {
    id: 'bollwerk', name: 'Bollwerk', kind: 'active', tier: 1, maxRank: 5, cooldown: 12,
    desc: (r) => `Heilt ${pct(TV.bollwerk(r))} deiner maximalen Lebenspunkte.`,
  },
  vergeltung: {
    id: 'vergeltung', name: 'Vergeltung', kind: 'passive', tier: 2, maxRank: 5,
    desc: (r) => `Nahkampf-Angreifer erleiden ${TV.vergeltung(r)} Schaden (Dornen).`,
  },
  // ---- Erdkraft ----
  erdstampfer: {
    id: 'erdstampfer', name: 'Erdstampfer', kind: 'active', tier: 0, maxRank: 5, cooldown: 9,
    desc: (r) => `Trifft alle angrenzenden Gegner (${pct(TV.erdstampfer(r))} Schaden) und betäubt sie 1 Runde.`,
  },
  felsenhaut: {
    id: 'felsenhaut', name: 'Felsenhaut', kind: 'passive', tier: 0, maxRank: 5,
    desc: (r) => `Du erleidest ${pct(TV.felsenhaut(r))} weniger Schaden.`,
  },
  sturmangriff: {
    id: 'sturmangriff', name: 'Sturmangriff', kind: 'active', tier: 1, maxRank: 5, cooldown: 6, impl: 'ansturm',
    desc: (r) => `Stürmt bis zu 4 Felder auf den nächsten Gegner zu und trifft mit ${pct(TV.ansturm(r))} Schaden.`,
  },
  erdbeben: {
    id: 'erdbeben', name: 'Erdbeben', kind: 'active', tier: 2, maxRank: 5, cooldown: 14,
    desc: (r) => `Die Erde bebt: alle Gegner im Umkreis von 2 Feldern erleiden ${pct(TV.erdbeben(r))} Schaden und sind 1 Runde betäubt.`,
  },
};

export const TREES: Record<string, TreeDef> = {
  klinge: { id: 'klinge', name: 'Klingenkunst', color: '#cfd6e0', talents: ['ansturm', 'waffenmeister', 'klingensturm', 'hinrichten'] },
  glut: { id: 'glut', name: 'Glut', color: '#e67e22', talents: ['glutbolzen', 'glutherz', 'flammenwirbel', 'feuersbrunst'] },
  ueberleben: { id: 'ueberleben', name: 'Überleben', color: '#5fae4e', talents: ['zweiterAtem', 'zaehigkeit', 'ausweichschritt', 'erholung'] },
  pyro: { id: 'pyro', name: 'Pyromantie', color: '#ff8a4a', talents: ['funkenbolzen', 'brandmeister', 'feuerring', 'meteor'] },
  arkan: { id: 'arkan', name: 'Arkanes', color: '#5dade2', talents: ['blinzeln', 'funkenfokus', 'kettenblitz', 'zeitdehnung'] },
  schild: { id: 'schild', name: 'Schildkunst', color: '#9aa4b0', talents: ['schildstoss', 'schildwall', 'bollwerk', 'vergeltung'] },
  erde: { id: 'erde', name: 'Erdkraft', color: '#b08a5a', talents: ['erdstampfer', 'felsenhaut', 'sturmangriff', 'erdbeben'] },
};

export const CLASS_TREES: Record<string, string[]> = {
  glutklinge: ['klinge', 'glut', 'ueberleben'],
  funkenweber: ['pyro', 'arkan', 'ueberleben'],
  aschenwaechter: ['schild', 'erde', 'ueberleben'],
};

/** Talents every run of a class starts with (rank 1, free). */
export const CLASS_STARTERS: Record<string, string[]> = {
  glutklinge: ['ansturm', 'glutbolzen'],
  funkenweber: ['funkenbolzen', 'blinzeln'],
  aschenwaechter: ['schildstoss', 'erdstampfer'],
};

export function cooldownFor(t: TalentDef, rank: number) {
  return Math.max(1, (t.cooldown ?? 1) - Math.floor((rank - 1) / 2));
}
