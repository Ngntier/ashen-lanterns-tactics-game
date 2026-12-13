// ai.js — wraith decision-making. Each activation the AI scores every reachable tile
// against every strike it could make from there, using the same forecast math the player
// sees, then picks the best trade: damage and kills, minus counterattack and exposure.

import { manhattan, reachableTiles, canStrike, forecastStrike, terrainAt } from './rules.js';
import { livingUnits } from './state.js';

// How dangerous a square is to stand on: adjacent keepers, and whether cover helps.
function exposureScore(state, unit, x, y) {
  let danger = 0;
  for (const hero of livingUnits(state, 'hero')) {
    const dist = manhattan(x, y, hero.x, hero.y);
    if (dist === 1) danger += 2.2;
    else if (dist <= 3 && hero.range[1] >= dist) danger += 1.1;
  }
  const terrain = terrainAt(state, x, y);
  return danger - terrain.cover / 25 - terrain.height * 0.8;
}

// Score one hypothetical strike by temporarily standing the wraith on the tile.
function scoreStrikeFrom(state, unit, tile, target, opts) {
  const homeX = unit.x;
  const homeY = unit.y;
  unit.x = tile.x;
  unit.y = tile.y;
  let score = -Infinity;
  if (canStrike(state, unit, target, opts && opts.range)) {
    const forecast = forecastStrike(state, unit, target, opts);
    score = forecast.expected * 2.1;
    if (forecast.dmgMax >= target.hp) score += 9; // a kill is worth chasing
    if (forecast.lethal) score += 7;
    score += (1 - target.hp / target.maxHp) * 4; // finish the wounded
    if (target.classId === 'tidecaller') score += 2.5; // kill the healer first
    if (target.classId === 'alchemist') score += 1.5;
    if (forecast.counter) score -= forecast.counter.expected * 1.25;
    if (forecast.counterLethal) score -= 8;
  }
  unit.x = homeX;
  unit.y = homeY;
  return score;
}

function countHeroesNear(state, x, y, radius) {
  return livingUnits(state, 'hero')
    .filter((hero) => manhattan(x, y, hero.x, hero.y) <= radius).length;
}

// planWraithActivation(state, unit) -> { path, action }
// action: { type:'attack'|'ability'|'bell'|'wait', targetId?, tile? }
export function planWraithActivation(state, unit) {
  const reachable = reachableTiles(state, unit);
  const heroes = livingUnits(state, 'hero');
  const ability = unit.spec.ability;
  const abilityReady = unit.cooldown <= 0 && ability.id !== 'none';
  let best = null;

  const consider = (score, tile, action) => {
    const adjusted = score - exposureScore(state, unit, tile.x, tile.y) - tile.cost * 0.04;
    if (!best || adjusted > best.score) best = { score: adjusted, tile, action };
  };

  for (const tile of reachable.values()) {
    // Ordinary strikes against every keeper.
    for (const hero of heroes) {
      const score = scoreStrikeFrom(state, unit, tile, hero, null);
      if (score > -Infinity) consider(score, tile, { type: 'attack', targetId: hero.id });
    }
    // Signature abilities, each with its own appetite.
    if (abilityReady) {
      if (ability.id === 'venom' || ability.id === 'chill') {
        for (const hero of heroes) {
          const already = ability.id === 'venom' ? hero.statuses.poison > 0 : hero.statuses.slow > 0;
          if (already) continue;
          const score = scoreStrikeFrom(state, unit, tile, hero, { range: ability.range, noCounter: true });
          if (score > -Infinity) consider(score + 4.5, tile, { type: 'ability', targetId: hero.id });
        }
      } else if (ability.id === 'slam') {
        const adjacent = countHeroesNear(state, tile.x, tile.y, 1);
        if (adjacent >= 2) consider(adjacent * 7, tile, { type: 'ability' });
      } else if (ability.id === 'toll') {
        const near = countHeroesNear(state, tile.x, tile.y, 2);
        if (near >= 2) consider(near * 6.5, tile, { type: 'ability' });
      }
    }
    // Husks and brutes will batter the bell itself when no keeper is in reach —
    // the objective has to be defended, not just the squad.
    if ((unit.classId === 'husk' || unit.classId === 'brute')
      && manhattan(tile.x, tile.y, state.bell.x, state.bell.y) === 1) {
      consider(11, tile, { type: 'bell' });
    }
  }

  if (best && best.score > 0.5) {
    return { path: best.tile.path, action: best.action };
  }

  // Nothing worth striking: advance on the nearest keeper (or the bell, for husks
  // that have slipped past the line), preferring cover on the way.
  const bellFirst = unit.classId === 'husk'
    && manhattan(unit.x, unit.y, state.bell.x, state.bell.y) <= 4;
  let bestTile = null;
  let bestScore = -Infinity;
  for (const tile of reachable.values()) {
    let nearest = Infinity;
    for (const hero of heroes) {
      nearest = Math.min(nearest, manhattan(tile.x, tile.y, hero.x, hero.y));
    }
    if (bellFirst) nearest = Math.min(nearest, manhattan(tile.x, tile.y, state.bell.x, state.bell.y));
    const terrain = terrainAt(state, tile.x, tile.y);
    const score = -nearest * 3 + terrain.cover / 12 + terrain.height * 1.5
      - exposureScore(state, unit, tile.x, tile.y) * 0.6;
    if (score > bestScore) {
      bestScore = score;
      bestTile = tile;
    }
  }
  return { path: bestTile ? bestTile.path : [{ x: unit.x, y: unit.y }], action: { type: 'wait' } };
}
