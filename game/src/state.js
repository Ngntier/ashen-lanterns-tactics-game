// state.js — builds a fresh battle from a map table and owns initiative order.
// The whole game state is one plain object so render/ui/input can share it without a framework.

import { COLS, ROWS, TILE, HERO_CLASSES, WRAITH_CLASSES, HERO_NAMES, MAPS, DIFFICULTIES } from './data.js';

let nextUnitId = 1;

// Small seeded RNG (mulberry32): battles feel random, but a seed in the URL (?seed=7)
// replays the same rolls, which makes bug reports and screenshot staging reproducible.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function tileCenter(x, y) {
  return { px: x * TILE + TILE / 2, py: y * TILE + TILE / 2 };
}

function spawnUnit(side, classId, x, y, difficulty) {
  const table = side === 'hero' ? HERO_CLASSES : WRAITH_CLASSES;
  const spec = table[classId];
  const hpScale = side === 'wraith' ? difficulty.hpScale : 1;
  const maxHp = Math.max(6, Math.round(spec.hp * hpScale));
  const center = tileCenter(x, y);
  return {
    id: nextUnitId++,
    side, classId, spec,
    name: side === 'hero' ? HERO_NAMES[classId] : spec.title,
    x, y, px: center.px, py: center.py,
    hp: maxHp, maxHp,
    atk: spec.atk + (side === 'wraith' ? difficulty.atkBonus : 0),
    def: spec.def, move: spec.move, range: spec.range,
    speed: spec.speed, crit: spec.crit,
    cooldown: 0, dashBonus: 0,
    statuses: { burn: 0, poison: 0, slow: 0, stun: 0 },
    hasMoved: false, hasActed: false, alive: true,
    facing: side === 'hero' ? 1 : -1,
    flash: 0, bobSeed: Math.random() * Math.PI * 2,
  };
}

export function findBell(map) {
  for (let y = 0; y < ROWS; y++) {
    const x = map.rows[y].indexOf('B');
    if (x >= 0) return { x, y };
  }
  return { x: 0, y: 4 };
}

// createBattle(mapIndex, difficultyId, seed) -> the full mutable battle state.
export function createBattle(mapIndex, difficultyId, seed) {
  const map = MAPS[mapIndex];
  const difficulty = DIFFICULTIES[difficultyId];
  const bellTile = findBell(map);
  const bellHp = map.bellHp + difficulty.bellBonus;
  const units = [
    ...map.heroes.map(([classId, x, y]) => spawnUnit('hero', classId, x, y, difficulty)),
    ...map.wraiths.map(([classId, x, y]) => spawnUnit('wraith', classId, x, y, difficulty)),
  ];
  const state = {
    map, mapIndex, difficulty, difficultyId,
    cols: COLS, rows: ROWS,
    bell: { x: bellTile.x, y: bellTile.y, hp: bellHp, maxHp: bellHp },
    units,
    round: 1,
    queue: [], turnIndex: 0,
    phase: 'player', // 'player' | 'anim' | 'over'
    mode: 'move', // 'move' | 'ability' | 'forecast'
    hover: null, cursor: { x: 4, y: 4 },
    inspectId: null, forecastTargetId: null, forecastAbility: false,
    moveTiles: new Map(), attackTiles: new Set(), abilityTiles: new Set(),
    hoverPath: [],
    undoSnapshot: null,
    log: [], effects: [], floaters: [], particles: [],
    stats: { kills: 0, damageDealt: 0, damageTaken: 0, heals: 0, misses: 0 },
    winner: null, endReason: '',
    banner: '', bannerKind: '', bannerUntil: 0,
    time: 0, shake: 0,
    rng: makeRng(seed || (Date.now() % 2147483647)),
  };
  beginRound(state);
  return state;
}

// Initiative: fastest first; ties go to heroes, then to whoever stands higher on the map.
// The queue is rebuilt every round so slow/stun effects visibly reorder the panel.
export function beginRound(state) {
  for (const unit of state.units) {
    unit.hasMoved = false;
    unit.hasActed = false;
    unit.dashBonus = 0;
    if (unit.cooldown > 0) unit.cooldown -= 1;
  }
  state.queue = state.units
    .filter((unit) => unit.alive)
    .sort((a, b) => (b.speed - a.speed)
      || ((a.side === 'hero' ? 0 : 1) - (b.side === 'hero' ? 0 : 1))
      || (a.y - b.y) || (a.id - b.id))
    .map((unit) => unit.id);
  state.turnIndex = 0;
}

export function unitById(state, id) {
  return state.units.find((unit) => unit.id === id) || null;
}

export function activeUnit(state) {
  if (state.turnIndex >= state.queue.length) return null;
  return unitById(state, state.queue[state.turnIndex]);
}

export function livingUnits(state, side) {
  return state.units.filter((unit) => unit.alive && (!side || unit.side === side));
}

export function pushLog(state, text, kind) {
  state.log.unshift({ text, kind: kind || '' });
  if (state.log.length > 60) state.log.length = 60;
}

export function showBanner(state, text, kind, seconds) {
  state.banner = text;
  state.bannerKind = kind || '';
  state.bannerUntil = state.time + (seconds || 1.15);
}
