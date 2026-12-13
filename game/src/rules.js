// rules.js — the tactics engine: movement flood-fill, line of sight, strike forecasts,
// damage resolution, status ticks and win/lose checks. Pure logic over the state object;
// animation and DOM live elsewhere, so the AI and the player share exactly these rules.

import { COLS, ROWS, TERRAIN } from './data.js';
import { livingUnits, pushLog } from './state.js';

export const key = (x, y) => x + ',' + y;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);

export function terrainAt(state, x, y) {
  return TERRAIN[state.map.rows[y][x]];
}
export function terrainGlyph(state, x, y) {
  return state.map.rows[y][x];
}
export function unitAt(state, x, y) {
  return state.units.find((unit) => unit.alive && unit.x === x && unit.y === y) || null;
}

export function effectiveMove(unit) {
  const slowPenalty = unit.statuses.slow > 0 ? 3 : 0;
  return Math.max(1, unit.move + unit.dashBonus - slowPenalty);
}

// Cost for one unit to step onto a tile; Infinity when the tile refuses it.
export function stepCost(state, unit, x, y) {
  const glyph = terrainGlyph(state, x, y);
  if (glyph === 'B') return Infinity;
  if (glyph === 'w') return unit.spec.wades ? 2 : Infinity;
  return TERRAIN[glyph].cost;
}

// Dijkstra flood-fill of every tile the unit can reach this activation.
// Enemies block passage entirely; allies may be passed through but not stopped upon.
// Returns a Map of "x,y" -> { x, y, cost, path:[{x,y}...] } including the start tile.
export function reachableTiles(state, unit, budgetOverride) {
  const budget = budgetOverride !== undefined ? budgetOverride : effectiveMove(unit);
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, path: [{ x: unit.x, y: unit.y }] };
  best.set(key(unit.x, unit.y), start);
  const frontier = [start];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const node = frontier.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = node.x + dx;
      const ny = node.y + dy;
      if (!inBounds(nx, ny)) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const step = stepCost(state, unit, nx, ny);
      if (!isFinite(step)) continue;
      const cost = node.cost + step;
      if (cost > budget) continue;
      const existing = best.get(key(nx, ny));
      if (existing && existing.cost <= cost) continue;
      const entry = { x: nx, y: ny, cost, path: [...node.path, { x: nx, y: ny }] };
      best.set(key(nx, ny), entry);
      frontier.push(entry);
    }
  }
  // Cannot end the move standing on an ally.
  for (const [tileKey, entry] of [...best.entries()]) {
    const occupant = unitAt(state, entry.x, entry.y);
    if (occupant && occupant.id !== unit.id) best.delete(tileKey);
  }
  return best;
}

// Ranged shots are blocked by pines and ruins between shooter and target,
// unless the shooter stands on high ground and sees over them.
export function hasLineOfSight(state, fromX, fromY, toX, toY) {
  if (manhattan(fromX, fromY, toX, toY) <= 1) return true;
  if (terrainAt(state, fromX, fromY).height > 0) return true;
  let x = fromX;
  let y = fromY;
  const dx = Math.abs(toX - fromX);
  const dy = Math.abs(toY - fromY);
  const sx = fromX < toX ? 1 : -1;
  const sy = fromY < toY ? 1 : -1;
  let err = dx - dy;
  let guard = 0;
  while ((x !== toX || y !== toY) && guard++ < 40) {
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (x === toX && y === toY) break;
    const glyph = terrainGlyph(state, x, y);
    if (glyph === 'f' || glyph === 'r') return false;
  }
  return true;
}

// Every tile a unit could strike from a given square with a given range band.
export function strikeTilesFrom(state, unit, fromX, fromY, range) {
  const tiles = new Set();
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const dist = manhattan(fromX, fromY, x, y);
      if (dist < range[0] || dist > range[1]) continue;
      if (!hasLineOfSight(state, fromX, fromY, x, y)) continue;
      tiles.add(key(x, y));
    }
  }
  return tiles;
}

export function canStrike(state, attacker, defender, range) {
  const dist = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  const band = range || attacker.range;
  return dist >= band[0] && dist <= band[1]
    && hasLineOfSight(state, attacker.x, attacker.y, defender.x, defender.y);
}

// The Warden's Bulwark: heroes standing beside Maren are harder to hurt.
export function bulwarkBonus(state, defender) {
  if (defender.side !== 'hero' || defender.classId === 'warden') return 0;
  const warden = state.units.find((u) => u.alive && u.classId === 'warden');
  if (!warden) return 0;
  return manhattan(warden.x, warden.y, defender.x, defender.y) === 1 ? 2 : 0;
}

// Flanking: every other attacker-side unit adjacent to the defender opens the guard.
export function flankBonus(state, attacker, defender) {
  let allies = 0;
  for (const unit of state.units) {
    if (!unit.alive || unit.side !== attacker.side || unit.id === attacker.id) continue;
    if (manhattan(unit.x, unit.y, defender.x, defender.y) === 1) allies += 1;
  }
  return Math.min(2, allies) * 8;
}

// forecastStrike — the numbers the forecast panel shows before anyone commits.
// opts: { ignoreCover, noCounter, damageScale, hitBonus }
export function forecastStrike(state, attacker, defender, opts) {
  const options = opts || {};
  const dist = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  const cover = options.ignoreCover ? 0 : terrainAt(state, defender.x, defender.y).cover;
  const heightDiff = terrainAt(state, attacker.x, attacker.y).height
    - terrainAt(state, defender.x, defender.y).height;
  const flank = flankBonus(state, attacker, defender);
  let hit = 88 - cover - Math.max(0, dist - 2) * 4 + heightDiff * 12 + flank + (options.hitBonus || 0);
  hit = Math.max(35, Math.min(97, Math.round(hit)));
  const scale = options.damageScale || 1;
  const base = Math.max(1, attacker.atk - defender.def - bulwarkBonus(state, defender));
  const dmgMin = Math.max(1, Math.round((base - 1) * scale));
  const dmgMax = Math.max(dmgMin, Math.round((base + 2) * scale));
  const expected = (hit / 100) * ((dmgMin + dmgMax) / 2) * (1 + attacker.crit / 200);
  const notes = [];
  if (cover > 0) notes.push('Cover −' + cover + '% to hit');
  if (heightDiff > 0) notes.push('High ground +12% to hit');
  if (heightDiff < 0) notes.push('Shooting uphill −12% to hit');
  if (flank > 0) notes.push('Flanked +' + flank + '% to hit');
  if (bulwarkBonus(state, defender) > 0) notes.push('Bulwark: +2 defence from the Warden');
  if (dist > 2) notes.push('Long shot −' + (dist - 2) * 4 + '% to hit');
  let counter = null;
  if (!options.noCounter && canStrike(state, defender, attacker)) {
    counter = forecastStrike(state, defender, attacker, { noCounter: true, damageScale: 0.6, hitBonus: -10 });
  }
  return {
    attacker, defender, hit, dmgMin, dmgMax, crit: attacker.crit,
    expected, notes, counter,
    lethal: dmgMin >= defender.hp,
    counterLethal: Boolean(counter && counter.dmgMin >= attacker.hp),
  };
}

// Resolve one strike. Returns an event the caller animates/logs:
// { hit, crit, damage, killed, missReason }
export function resolveStrike(state, attacker, defender, opts) {
  const forecast = forecastStrike(state, attacker, defender, opts);
  const roll = state.rng() * 100;
  if (roll >= forecast.hit) {
    const cover = terrainAt(state, defender.x, defender.y).cover;
    return {
      hit: false, crit: false, damage: 0, killed: false, forecast,
      missReason: cover > 0 && !(opts && opts.ignoreCover)
        ? 'the ' + terrainAt(state, defender.x, defender.y).name.toLowerCase() + ' swallowed the shot'
        : 'the wraith slipped aside at the last breath',
    };
  }
  const crit = state.rng() * 100 < forecast.crit;
  let damage = forecast.dmgMin + Math.floor(state.rng() * (forecast.dmgMax - forecast.dmgMin + 1));
  if (crit) damage = Math.round(damage * 1.5);
  defender.hp = Math.max(0, defender.hp - damage);
  defender.flash = 1;
  const killed = defender.hp <= 0 && defender.alive;
  if (killed) defender.alive = false;
  if (attacker.side === 'hero') state.stats.damageDealt += damage;
  else state.stats.damageTaken += damage;
  if (killed && defender.side === 'wraith') state.stats.kills += 1;
  return { hit: true, crit, damage, killed, forecast, missReason: '' };
}

export function applyFlatDamage(state, target, amount, sourceSide) {
  target.hp = Math.max(0, target.hp - amount);
  target.flash = 1;
  const killed = target.hp <= 0 && target.alive;
  if (killed) target.alive = false;
  if (sourceSide === 'hero') state.stats.damageDealt += amount;
  else if (sourceSide === 'wraith') state.stats.damageTaken += amount;
  if (killed && target.side === 'wraith') state.stats.kills += 1;
  return killed;
}

export function healUnit(state, target, amount) {
  const healed = Math.min(amount, target.maxHp - target.hp);
  target.hp += healed;
  if (target.side === 'hero') state.stats.heals += healed;
  return healed;
}

// Start-of-activation status ticks. Returns { stunned, messages:[...] } for the log/banner.
export function tickStatuses(state, unit) {
  const messages = [];
  if (unit.statuses.burn > 0) {
    unit.statuses.burn -= 1;
    const killed = applyFlatDamage(state, unit, 2, unit.side === 'hero' ? 'wraith' : 'hero');
    messages.push(unit.name + ' burns for 2' + (killed ? ' and crumbles to ash!' : '.'));
  }
  if (unit.alive && unit.statuses.poison > 0) {
    unit.statuses.poison -= 1;
    const killed = applyFlatDamage(state, unit, 3, unit.side === 'hero' ? 'wraith' : 'hero');
    messages.push(unit.name + ' is poisoned for 3' + (killed ? ' and dissolves!' : '.'));
  }
  if (unit.statuses.slow > 0) unit.statuses.slow -= 1;
  const stunned = unit.alive && unit.statuses.stun > 0;
  if (stunned) {
    unit.statuses.stun -= 1;
    messages.push(unit.name + ' is stunned and loses the activation!');
  }
  return { stunned, messages };
}

export function statusSummary(unit) {
  const parts = [];
  if (unit.statuses.burn > 0) parts.push('🔥 Burning ' + unit.statuses.burn);
  if (unit.statuses.poison > 0) parts.push('☠ Poisoned ' + unit.statuses.poison);
  if (unit.statuses.slow > 0) parts.push('❄ Slowed ' + unit.statuses.slow);
  if (unit.statuses.stun > 0) parts.push('✦ Stunned');
  return parts.join(' · ');
}

// checkBattleEnd — sets state.winner when the map's objective resolves either way.
export function checkBattleEnd(state) {
  if (state.winner) return state.winner;
  const heroes = livingUnits(state, 'hero').length;
  const wraiths = livingUnits(state, 'wraith');
  if (state.bell.hp <= 0) {
    state.winner = 'wraith';
    state.endReason = 'The Drowned Bell cracked and went silent under the black water.';
  } else if (heroes === 0) {
    state.winner = 'wraith';
    state.endReason = 'Every lantern went out. The causeway belongs to the mire.';
  } else if (state.map.objectiveKind === 'boss'
    && !wraiths.some((unit) => unit.classId === 'bellwraith')) {
    state.winner = 'hero';
    state.endReason = 'The Bellwraith unravelled like wet thread. Somewhere, a real bell answered.';
  } else if (wraiths.length === 0) {
    state.winner = 'hero';
    state.endReason = 'The last wraith dissolved into silt. Dawn, at last, remembered the way.';
  }
  if (state.winner) {
    pushLog(state, state.endReason, state.winner === 'hero' ? 'good' : 'bad');
  }
  return state.winner;
}
