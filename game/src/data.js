// data.js — every static table for Ashen Lanterns: terrain, unit classes, maps, difficulty.
// Nothing here knows about the DOM or the canvas; rules.js reads these tables to resolve a battle.

export const COLS = 12;
export const ROWS = 9;
export const TILE = 72;

// Terrain: cost = movement points to enter (Infinity = impassable), cover = hit-chance penalty
// for shots landing on the tile, height feeds the high-ground bonus in rules.forecastStrike.
export const TERRAIN = {
  '.': { name: 'Causeway stone', cost: 1, cover: 0, height: 0 },
  'b': { name: 'Timber bridge', cost: 1, cover: 0, height: 0 },
  'f': { name: 'Drowned pines', cost: 2, cover: 25, height: 0 },
  'r': { name: 'Broken ruins', cost: 2, cover: 20, height: 0 },
  'h': { name: 'Bell mound', cost: 2, cover: 10, height: 1 },
  'w': { name: 'Black water', cost: Infinity, cover: 0, height: 0 },
  'B': { name: 'The Drowned Bell', cost: Infinity, cover: 0, height: 1 },
};

// Five lantern-keepers. range is [min, max] in Manhattan tiles; speed sets initiative order;
// ability names its cooldown in rounds and the targeting shape rules.js understands.
export const HERO_CLASSES = {
  warden: {
    title: 'Warden', glyph: 'W', color: '#e8b34b', dark: '#8a5a14',
    hp: 37, atk: 11, def: 5, move: 4, range: [1, 1], speed: 5, crit: 8,
    weapon: 'bell-maul',
    ability: { id: 'shieldBash', name: 'Shield Bash', cooldown: 3, range: [1, 1], shape: 'single',
      text: 'Slam an adjacent wraith for weapon damage and stun it for its next activation.' },
    blurb: 'Armoured keeper of the bell rope. Allies beside her gain +2 defence (Bulwark).',
  },
  archer: {
    title: 'Lantern Archer', glyph: 'A', color: '#7fc96b', dark: '#3d6b2f',
    hp: 24, atk: 10, def: 2, move: 5, range: [2, 3], speed: 7, crit: 18,
    weapon: 'glassbow',
    ability: { id: 'piercingShot', name: 'Piercing Shot', cooldown: 3, range: [2, 4], shape: 'single',
      text: 'A lantern-glass arrow at range 2–4 that ignores cover and cannot be countered.' },
    blurb: 'Picks wraiths out of the pines. Deadly from a mound, helpless up close.',
  },
  tidecaller: {
    title: 'Tidecaller', glyph: 'T', color: '#5fb8c9', dark: '#27606e',
    hp: 26, atk: 8, def: 3, move: 5, range: [1, 2], speed: 6, crit: 6,
    weapon: 'tide-spear', wades: true,
    ability: { id: 'mend', name: 'Mend', cooldown: 2, range: [0, 3], shape: 'ally',
      text: 'Restore 9 HP to an ally within 3 tiles and wash away burn and slow.' },
    blurb: 'Walks the black water as if it were stone. Keeps the lanterns lit and the crew alive.',
  },
  alchemist: {
    title: 'Ember Alchemist', glyph: 'E', color: '#e07a3e', dark: '#8a3d14',
    hp: 23, atk: 9, def: 2, move: 4, range: [2, 3], speed: 5, crit: 10,
    weapon: 'ember flasks',
    ability: { id: 'emberBomb', name: 'Ember Bomb', cooldown: 3, range: [2, 3], shape: 'blast',
      text: 'Lob a flask: every wraith in the 3×3 blast takes 7 damage and burns for 2 rounds.' },
    blurb: 'Turns clustered wraiths into a bonfire. Mind the minimum range.',
  },
  scout: {
    title: 'Gale Scout', glyph: 'S', color: '#c9a0e8', dark: '#64408a',
    hp: 27, atk: 9, def: 3, move: 6, range: [1, 1], speed: 9, crit: 22,
    weapon: 'gale knives',
    ability: { id: 'galeDash', name: 'Gale Dash', cooldown: 2, range: [0, 0], shape: 'self',
      text: 'The wind takes you: +4 movement this activation, usable before or after moving.' },
    blurb: 'First to act, last to be caught. Finishes wounded wraiths and grabs high ground.',
  },
};

// The mire wraiths that answer the bell. Same stat shape as heroes so rules stay symmetric.
export const WRAITH_CLASSES = {
  husk: {
    title: 'Mire Husk', glyph: 'H', color: '#9aa78e', dark: '#4c5744',
    hp: 20, atk: 9, def: 2, move: 4, range: [1, 1], speed: 4, crit: 6,
    weapon: 'silt claws',
    ability: { id: 'none', name: '—', cooldown: 99, range: [1, 1], shape: 'single', text: '' },
    blurb: 'A drowned pilgrim still walking the causeway.',
  },
  spitter: {
    title: 'Venom Spitter', glyph: 'V', color: '#b5c94e', dark: '#5f6e1e',
    hp: 16, atk: 8, def: 1, move: 4, range: [2, 3], speed: 6, crit: 8,
    weapon: 'venom sac',
    ability: { id: 'venom', name: 'Venom Glob', cooldown: 3, range: [2, 3], shape: 'single',
      text: 'Poisons the target: 3 damage at the start of its next two activations.' },
    blurb: 'Lobs burning mire-water from the treeline.',
  },
  shadecaster: {
    title: 'Shadecaster', glyph: 'C', color: '#7a6fd0', dark: '#3a3270',
    hp: 17, atk: 9, def: 1, move: 4, range: [2, 3], speed: 7, crit: 10,
    weapon: 'shade bolt',
    ability: { id: 'chill', name: 'Grave Chill', cooldown: 3, range: [2, 3], shape: 'single',
      text: 'Slows the target: −3 movement for two rounds.' },
    blurb: 'Its cold gets into your boots and stays there.',
  },
  brute: {
    title: 'Silt Brute', glyph: 'B', color: '#c65b45', dark: '#6e2a1c',
    hp: 38, atk: 13, def: 4, move: 3, range: [1, 1], speed: 3, crit: 10,
    weapon: 'anchor fists',
    ability: { id: 'slam', name: 'Anchor Slam', cooldown: 3, range: [1, 1], shape: 'blastSelf',
      text: 'Every adjacent keeper takes 6 damage.' },
    blurb: 'It drags a ship’s anchor the way other things drag a shadow.',
  },
  bellwraith: {
    title: 'The Bellwraith', glyph: 'Ω', color: '#e8e3f2', dark: '#4a4360',
    hp: 52, atk: 14, def: 4, move: 4, range: [1, 2], speed: 6, crit: 12,
    weapon: 'tolling hands',
    ability: { id: 'toll', name: 'Drowned Toll', cooldown: 3, range: [0, 2], shape: 'blastSelf',
      text: 'The bell that is not there rings: keepers within 2 tiles take 6 and may be stunned.' },
    blurb: 'It was the first keeper. The water kept the rest of the story.',
  },
};

export const HERO_NAMES = {
  warden: 'Maren', archer: 'Ivo', tidecaller: 'Sella', alchemist: 'Piotr', scout: 'Wren',
};

// Two hand-built maps. Rows are strings of terrain glyphs; spawns are [classId, x, y].
export const MAPS = [
  {
    id: 'causeway',
    name: 'Map I — The Flooded Causeway',
    objective: 'Defeat every wraith',
    objectiveKind: 'rout',
    bellHp: 30,
    story: 'Dawn has not come for nine days. The wraiths walk the causeway toward the bell, ' +
      'and five lantern-keepers are all that stands on the stones. Hold the bell. Break the siege.',
    rows: [
      '..ff..ww.ff.',
      '.f...hww..f.',
      '....r.bb.r..',
      '..h....bb.f.',
      'B....f.bb...',
      '..h...r.bb..',
      '....f.bb.h..',
      '.r...hww..r.',
      '..ff..ww.ff.',
    ],
    heroes: [['warden', 2, 4], ['archer', 1, 2], ['tidecaller', 1, 6], ['alchemist', 2, 7], ['scout', 4, 4]],
    wraiths: [['husk', 8, 3], ['husk', 8, 5], ['husk', 8, 1], ['spitter', 10, 2],
      ['shadecaster', 10, 6], ['brute', 9, 4], ['husk', 9, 7]],
  },
  {
    id: 'nave',
    name: 'Map II — The Sunken Nave',
    objective: 'Destroy the Bellwraith',
    objectiveKind: 'boss',
    bellHp: 36,
    story: 'Below the causeway the old nave still holds its pews under black water, and something ' +
      'that was once a keeper is ringing a bell that is not there. Silence it, whatever else survives.',
    rows: [
      '.ff.w..w.ff.',
      '.f..wrrw..f.',
      '....w..w.h..',
      '..r.bbb..r..',
      '..B.b...b...',
      '..r.bbb..r..',
      '....w..w.h..',
      '.f..wrrw..f.',
      '.ff.w..w.ff.',
    ],
    heroes: [['warden', 3, 4], ['archer', 1, 2], ['tidecaller', 4, 5], ['alchemist', 1, 6], ['scout', 4, 3]],
    wraiths: [['bellwraith', 9, 4], ['husk', 8, 2], ['husk', 8, 6], ['spitter', 10, 1],
      ['spitter', 10, 7], ['shadecaster', 10, 4], ['brute', 8, 4], ['husk', 6, 8], ['husk', 6, 0]],
  },
];

export const DIFFICULTIES = {
  story: { name: 'Story', hpScale: 0.7, atkBonus: -3, bellBonus: 10,
    text: 'Wraiths are frailer and hit softer. Learn the ropes, keep everyone alive.' },
  normal: { name: 'Normal', hpScale: 1, atkBonus: 0, bellBonus: 0,
    text: 'The siege as the keepers remember it. Positioning decides who walks home.' },
  hard: { name: 'Hard', hpScale: 1.25, atkBonus: 2, bellBonus: -6,
    text: 'Thicker silt, heavier anchors. For keepers who count every tile.' },
};
