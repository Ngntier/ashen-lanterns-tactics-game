// main.js — boot and battle flow for Ashen Lanterns. Owns the animation clock, the
// activation loop (initiative queue -> hero input or wraith AI), and every player action:
// move, strike, ability, undo, wait. Rules math lives in rules.js, painting in render.js.

import { COLS, ROWS, TILE } from './data.js';
import {
  createBattle, beginRound, activeUnit, unitById, livingUnits, pushLog, showBanner, tileCenter,
} from './state.js';
import {
  key, manhattan, unitAt, reachableTiles, strikeTilesFrom, canStrike, effectiveMove,
  resolveStrike, applyFlatDamage, healUnit, tickStatuses, checkBattleEnd,
} from './rules.js';
import { planWraithActivation } from './ai.js';
import { drawScene, addFloater, spawnParticles } from './render.js';
import { cacheElements, refreshPanels, showMenu, showHelp, showEnd, hideOverlay } from './ui.js';
import { attachInput } from './input.js';
import { unlockAudio, setSoundEnabled, soundEnabled, sfx, bellToll } from './audio.js';

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const els = cacheElements();
const params = new URLSearchParams(window.location.search);
const selection = {
  mapIndex: Math.min(1, Math.max(0, Number(params.get('map') || 0))),
  difficultyId: ['story', 'normal', 'hard'].includes(params.get('diff')) ? params.get('diff') : 'normal',
};
const seedParam = params.get('seed') ? Number(params.get('seed')) : null;

let state = createBattle(selection.mapIndex, selection.difficultyId, seedParam);
let screen = 'menu'; // 'menu' | 'battle'
let helpReturn = 'menu';
let lastSide = null;
let wraithBannerRound = 0;
let speedFactor = 1; // F toggles fast-forward for enemy activations
const tweens = [];

// ---------- animation clock ----------
function animate(duration, onUpdate) {
  return new Promise((resolve) => {
    tweens.push({ elapsed: 0, duration: Math.max(0.01, duration), onUpdate, resolve });
  });
}
const wait = (seconds) => animate(seconds, () => {});
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function stepWorld(dt) {
  state.time += dt;
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tween = tweens[i];
    tween.elapsed += dt;
    const t = Math.min(1, tween.elapsed / tween.duration);
    tween.onUpdate(t);
    if (t >= 1) {
      tweens.splice(i, 1);
      tween.resolve();
    }
  }
  for (const unit of state.units) unit.flash = Math.max(0, unit.flash - dt * 2.4);
  state.shake = Math.max(0, state.shake - dt * 2.2);
  for (const particle of state.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy += 190 * dt;
  }
  state.particles = state.particles.filter((p) => state.time - p.born < p.life);
  state.floaters = state.floaters.filter((f) => state.time - f.born < 1.3);
  state.effects = state.effects.filter((e) => state.time - e.born < e.duration);
  if (els.banner.className && state.time >= state.bannerUntil) refresh();
}

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000) * speedFactor;
  lastFrame = now;
  stepWorld(dt);
  drawScene(ctx, state);
  requestAnimationFrame(frame);
}

// ---------- panel refresh ----------
function refresh() {
  refreshPanels(els, state, {
    onConfirmStrike: () => confirmStrike(),
    onCancel: () => cancelMode(),
  });
}

// ---------- battle setup ----------
function startBattle(mapIndex, difficultyId) {
  selection.mapIndex = mapIndex;
  selection.difficultyId = difficultyId;
  state = createBattle(mapIndex, difficultyId, seedParam);
  screen = 'battle';
  lastSide = null;
  wraithBannerRound = 0;
  hideOverlay(els);
  pushLog(state, '<b>' + state.map.name + '</b> — ' + state.map.objective + '. Protect the bell (' + state.bell.hp + ' HP).');
  pushLog(state, 'Units act in speed order. Wren the Gale Scout is fastest — she opens the siege.');
  showBanner(state, 'Round 1', '', 1.1);
  bellToll(false);
  beginActivation();
}

function refreshRanges() {
  const active = activeUnit(state);
  state.moveTiles = new Map();
  state.attackTiles = new Set();
  if (!active || active.side !== 'hero' || state.phase !== 'player') return;
  const remaining = effectiveMove(active) - (active.moveSpent || 0);
  if (remaining > 0 && !active.hasActed) {
    state.moveTiles = reachableTiles(state, active, remaining);
  }
  if (!active.hasActed) {
    state.attackTiles = strikeTilesFrom(state, active, active.x, active.y, active.range);
  }
}

function beginActivation() {
  if (checkBattleEnd(state)) return finishBattle();
  if (state.turnIndex >= state.queue.length) {
    state.round += 1;
    beginRound(state);
    showBanner(state, 'Round ' + state.round, '', 1.05);
    pushLog(state, '<b>Round ' + state.round + '</b> — initiative reshuffled by speed.');
    sfx.playerPhase();
  }
  const unit = activeUnit(state);
  if (!unit || !unit.alive) {
    state.turnIndex += 1;
    return beginActivation();
  }
  unit.moveSpent = 0;
  state.mode = 'move';
  state.forecastTargetId = null;
  state.undoSnapshot = null;
  state.hoverPath = [];
  state.inspectId = unit.id;
  state.cursor = { x: unit.x, y: unit.y };

  const tick = tickStatuses(state, unit);
  for (const message of tick.messages) {
    pushLog(state, message, unit.side === 'hero' ? 'bad' : 'good');
    addFloater(state, unit.x, unit.y, tick.stunned ? 'STUNNED' : '✦', '#ffd94e');
  }
  if (checkBattleEnd(state)) return finishBattle();
  if (!unit.alive || tick.stunned) {
    if (tick.stunned) sfx.stun();
    refresh();
    return advanceAfter(0.85);
  }

  if (unit.side === 'hero') {
    state.phase = 'player';
    if (lastSide === 'wraith') sfx.playerPhase();
    lastSide = 'hero';
    refreshRanges();
    refresh();
  } else {
    state.phase = 'anim';
    if (wraithBannerRound !== state.round) {
      wraithBannerRound = state.round;
      showBanner(state, 'The Wraiths Move', 'enemy', 0.95);
      sfx.enemyPhase();
    }
    lastSide = 'wraith';
    refresh();
    runWraithActivation(unit);
  }
}

async function advanceAfter(seconds) {
  state.phase = 'anim';
  refresh();
  await wait(seconds);
  state.turnIndex += 1;
  beginActivation();
}

function endActivation() {
  const unit = activeUnit(state);
  if (unit) unit.hasActed = true;
  state.mode = 'move';
  state.forecastTargetId = null;
  state.undoSnapshot = null;
  state.hoverPath = [];
  if (checkBattleEnd(state)) return finishBattle();
  state.turnIndex += 1;
  beginActivation();
}

async function finishBattle() {
  if (state.phase === 'over') return;
  state.phase = 'over';
  state.mode = 'move';
  refresh();
  if (state.winner === 'hero') {
    showBanner(state, '☀ Victory', '', 1.6);
    sfx.victory();
    for (const hero of livingUnits(state, 'hero')) {
      spawnParticles(state, hero.x, hero.y, '#ffd94e', 16, 120);
    }
  } else {
    showBanner(state, '☾ Defeat', 'enemy', 1.6);
    sfx.defeat();
  }
  await wait(1.5);
  showEnd(els, state, {
    onRestart: () => startBattle(state.mapIndex, state.difficultyId),
    onNextMap: () => startBattle(state.mapIndex + 1, state.difficultyId),
    onMenu: () => openMenu(),
  });
}

// ---------- movement animation ----------
async function animateMove(unit, path) {
  if (!path || path.length < 2) return;
  state.phase = 'anim';
  refresh();
  for (let i = 1; i < path.length; i++) {
    const from = tileCenter(path[i - 1].x, path[i - 1].y);
    const to = tileCenter(path[i].x, path[i].y);
    unit.facing = path[i].x > path[i - 1].x ? 1 : path[i].x < path[i - 1].x ? -1 : unit.facing;
    sfx.step();
    await animate(0.17, (t) => {
      const e = easeInOut(t);
      unit.px = from.px + (to.px - from.px) * e;
      unit.py = from.py + (to.py - from.py) * e - Math.sin(t * Math.PI) * 5;
    });
    unit.x = path[i].x;
    unit.y = path[i].y;
  }
  const center = tileCenter(unit.x, unit.y);
  unit.px = center.px;
  unit.py = center.py;
}

// ---------- strikes and abilities ----------
async function animateStrike(attacker, defender, opts, label) {
  const dist = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  attacker.facing = defender.x >= attacker.x ? 1 : -1;
  if (dist > 1) {
    if (attacker.classId === 'archer') sfx.bow();
    else sfx.swing();
    state.effects.push({
      kind: 'projectile', x: attacker.px, y: attacker.py - 12,
      tx: defender.px, ty: defender.py - 10,
      born: state.time, duration: 0.34,
      color: attacker.side === 'hero' ? '#ffd94e' : '#b79aff',
    });
    await wait(0.36);
  } else {
    sfx.swing();
    const homeX = attacker.px;
    const homeY = attacker.py;
    const lungeX = homeX + (defender.px - homeX) * 0.42;
    const lungeY = homeY + (defender.py - homeY) * 0.42;
    await animate(0.13, (t) => {
      attacker.px = homeX + (lungeX - homeX) * easeInOut(t);
      attacker.py = homeY + (lungeY - homeY) * easeInOut(t);
    });
    state.effects.push({
      kind: 'slash', x: defender.px, y: defender.py - 6,
      born: state.time, duration: 0.3, color: '#fff2d2',
    });
    animate(0.18, (t) => {
      attacker.px = lungeX + (homeX - lungeX) * easeInOut(t);
      attacker.py = lungeY + (homeY - lungeY) * easeInOut(t);
    });
  }

  const result = resolveStrike(state, attacker, defender, opts);
  const verb = label || 'strikes';
  if (!result.hit) {
    state.stats.misses += attacker.side === 'hero' ? 1 : 0;
    sfx.miss();
    addFloater(state, defender.x, defender.y, 'MISS', '#cfe0cd');
    pushLog(state, '<b>' + attacker.name + '</b> ' + verb + ' <b>' + defender.name + '</b> — missed: '
      + result.missReason + ' (' + result.forecast.hit + '% to hit).',
    attacker.side === 'hero' ? 'bad' : 'good');
    return result;
  }
  if (result.crit) {
    sfx.crit();
    state.shake = Math.max(state.shake, 0.7);
    addFloater(state, defender.x, defender.y, 'CRIT ' + result.damage + '!', '#ffd94e', true);
  } else {
    sfx.hit();
    addFloater(state, defender.x, defender.y, '−' + result.damage,
      defender.side === 'hero' ? '#ff9a7a' : '#ffe9b0');
  }
  spawnParticles(state, defender.x, defender.y,
    defender.side === 'hero' ? '#e05a3e' : '#9aa78e', result.crit ? 22 : 13, 110);
  pushLog(state, '<b>' + attacker.name + '</b> ' + verb + ' <b>' + defender.name + '</b> for <b>'
    + result.damage + '</b>' + (result.crit ? ' (critical!)' : '')
    + (result.killed ? ' — <b>' + defender.name + ' is destroyed!</b>' : ' (' + defender.hp + ' HP left).'),
  defender.side === 'wraith' ? 'good' : 'bad');
  if (result.killed) {
    sfx.death();
    spawnParticles(state, defender.x, defender.y, '#e8e3f2', 30, 150);
    addFloater(state, defender.x, defender.y, 'DESTROYED', '#fff2d2', true);
  }
  await wait(0.42);
  return result;
}

// A full exchange: the strike, then the defender's counterattack if it still can.
async function resolveExchange(attacker, defender, opts, label, onHit) {
  const result = await animateStrike(attacker, defender, opts, label);
  if (result.hit && onHit) onHit(defender, result);
  if (checkBattleEnd(state)) return result;
  const counterAllowed = !(opts && opts.noCounter);
  if (counterAllowed && defender.alive && attacker.alive && canStrike(state, defender, attacker)) {
    pushLog(state, '<b>' + defender.name + '</b> counterattacks!');
    await wait(0.22);
    await animateStrike(defender, attacker, { damageScale: 0.6, hitBonus: -10, noCounter: true }, 'counters');
  }
  return result;
}

async function playerAttack(target) {
  const active = activeUnit(state);
  state.phase = 'anim';
  state.mode = 'move';
  state.forecastTargetId = null;
  refresh();
  await resolveExchange(active, target, {}, 'strikes');
  active.hasActed = true;
  endActivation();
}

async function playerAbility(tile) {
  const active = activeUnit(state);
  const ability = active.spec.ability;
  state.phase = 'anim';
  state.mode = 'move';
  refresh();
  if (ability.id === 'shieldBash') {
    const target = unitAt(state, tile.x, tile.y);
    await resolveExchange(active, target, { noCounter: true, hitBonus: 8 }, 'shield-bashes', (defender) => {
      if (defender.alive) {
        defender.statuses.stun = 1;
        addFloater(state, defender.x, defender.y, 'STUNNED', '#ffd94e', true);
        pushLog(state, '<b>' + defender.name + '</b> reels — stunned for its next activation!', 'good');
        sfx.stun();
      }
    });
  } else if (ability.id === 'piercingShot') {
    const target = unitAt(state, tile.x, tile.y);
    await resolveExchange(active, target, { ignoreCover: true, noCounter: true }, 'pierces');
  } else if (ability.id === 'mend') {
    const target = unitAt(state, tile.x, tile.y);
    const healed = healUnit(state, target, 9);
    target.statuses.burn = 0;
    target.statuses.poison = 0;
    target.statuses.slow = 0;
    sfx.heal();
    addFloater(state, target.x, target.y, '+' + healed + ' HP', '#a8dd7e', true);
    spawnParticles(state, target.x, target.y, '#7fc96b', 20, 80);
    pushLog(state, '<b>' + active.name + '</b> mends <b>' + target.name + '</b> for <b>' + healed
      + ' HP</b> and washes away burn, poison and chill.', 'good');
    await wait(0.55);
  } else if (ability.id === 'emberBomb') {
    sfx.bomb();
    state.shake = Math.max(state.shake, 0.8);
    const center = tileCenter(tile.x, tile.y);
    state.effects.push({
      kind: 'ring', x: center.px, y: center.py, radius: TILE * 1.6,
      born: state.time, duration: 0.5, color: '#ff9a3e',
    });
    spawnParticles(state, tile.x, tile.y, '#ff9a3e', 36, 190);
    let hitCount = 0;
    for (const wraith of livingUnits(state, 'wraith')) {
      if (Math.abs(wraith.x - tile.x) <= 1 && Math.abs(wraith.y - tile.y) <= 1) {
        hitCount += 1;
        const killed = applyFlatDamage(state, wraith, 7, 'hero');
        if (wraith.alive) wraith.statuses.burn = 2;
        addFloater(state, wraith.x, wraith.y, '−7 🔥', '#ffb54e');
        if (killed) {
          sfx.death();
          addFloater(state, wraith.x, wraith.y, 'DESTROYED', '#fff2d2', true);
        }
      }
    }
    pushLog(state, '<b>' + active.name + '</b> lobs an <b>Ember Bomb</b> — ' + hitCount
      + ' wraith' + (hitCount === 1 ? '' : 's') + ' caught in the blast, burning for 2 rounds.', 'good');
    await wait(0.6);
  }
  active.cooldown = ability.cooldown;
  active.hasActed = true;
  endActivation();
}

function useSelfAbility() {
  const active = activeUnit(state);
  if (!active || active.cooldown > 0) return;
  active.dashBonus += 4;
  active.cooldown = active.spec.ability.cooldown;
  sfx.dash();
  spawnParticles(state, active.x, active.y, '#c9a0e8', 18, 100);
  addFloater(state, active.x, active.y, '+4 MOVE', '#e8d9ff', true);
  pushLog(state, '<b>' + active.name + '</b> rides the gale — +4 movement this activation.', 'good');
  state.mode = 'move';
  refreshRanges();
  refresh();
}

// ---------- wraith AI execution ----------
async function runWraithActivation(unit) {
  await wait(0.5);
  if (state.winner || !unit.alive) return endActivation();
  const plan = planWraithActivation(state, unit);
  if (plan.path.length > 1) {
    pushLog(state, '<b>' + unit.name + '</b> drifts across the causeway…');
    refresh();
    await animateMove(unit, plan.path);
    state.phase = 'anim';
  }
  const action = plan.action;
  if (action.type === 'attack' || action.type === 'ability') {
    const target = unitById(state, action.targetId);
    if (target && target.alive) {
      if (action.type === 'ability' && unit.spec.ability.id === 'venom') {
        await resolveExchange(unit, target, { noCounter: true }, 'spits venom at', (defender) => {
          if (defender.alive) {
            defender.statuses.poison = 2;
            addFloater(state, defender.x, defender.y, 'POISONED', '#b5e84e', true);
            pushLog(state, '<b>' + defender.name + '</b> is poisoned — 3 damage at its next two activations.', 'bad');
          }
        });
        unit.cooldown = unit.spec.ability.cooldown;
      } else if (action.type === 'ability' && unit.spec.ability.id === 'chill') {
        await resolveExchange(unit, target, { noCounter: true }, 'chills', (defender) => {
          if (defender.alive) {
            defender.statuses.slow = 2;
            addFloater(state, defender.x, defender.y, 'SLOWED', '#9adbe8', true);
            pushLog(state, '<b>' + defender.name + '</b> is grave-chilled — −3 movement for two rounds.', 'bad');
          }
        });
        unit.cooldown = unit.spec.ability.cooldown;
      } else {
        await resolveExchange(unit, target, {}, 'strikes');
      }
    }
  } else if (action.type === 'ability' && (unit.spec.ability.id === 'slam' || unit.spec.ability.id === 'toll')) {
    const radius = unit.spec.ability.id === 'toll' ? 2 : 1;
    const amount = 6;
    if (unit.spec.ability.id === 'toll') bellToll(true);
    else sfx.bomb();
    state.shake = Math.max(state.shake, 0.9);
    state.effects.push({
      kind: 'ring', x: unit.px, y: unit.py, radius: TILE * (radius + 0.6),
      born: state.time, duration: 0.55, color: unit.spec.ability.id === 'toll' ? '#e8e3f2' : '#e07a5a',
    });
    spawnParticles(state, unit.x, unit.y, '#c65b45', 28, 170);
    for (const hero of livingUnits(state, 'hero')) {
      if (manhattan(unit.x, unit.y, hero.x, hero.y) <= radius) {
        const killed = applyFlatDamage(state, hero, amount, 'wraith');
        addFloater(state, hero.x, hero.y, '−' + amount, '#ff9a7a');
        if (unit.spec.ability.id === 'toll' && hero.alive && state.rng() < 0.4) {
          hero.statuses.stun = 1;
          addFloater(state, hero.x, hero.y, 'STUNNED', '#ffd94e', true);
        }
        if (killed) addFloater(state, hero.x, hero.y, 'FALLEN', '#ff5a3e', true);
      }
    }
    pushLog(state, '<b>' + unit.name + '</b> unleashes <b>' + unit.spec.ability.name
      + '</b> — every keeper nearby reels!', 'bad');
    unit.cooldown = unit.spec.ability.cooldown;
    await wait(0.65);
  } else if (action.type === 'bell') {
    const damage = 5 + Math.floor(state.rng() * 4);
    state.bell.hp = Math.max(0, state.bell.hp - damage);
    bellToll(true);
    state.shake = Math.max(state.shake, 0.8);
    addFloater(state, state.bell.x, state.bell.y, 'BELL −' + damage, '#ff9a7a', true);
    spawnParticles(state, state.bell.x, state.bell.y, '#f2c14e', 20, 130);
    pushLog(state, '<b>' + unit.name + '</b> batters the <b>Drowned Bell</b> for <b>' + damage
      + '</b> — ' + state.bell.hp + ' HP remains!', 'bad');
    await wait(0.6);
  } else {
    pushLog(state, '<b>' + unit.name + '</b> waits in the mist.');
    await wait(0.3);
  }
  unit.hasActed = true;
  await wait(0.28);
  endActivation();
}

// ---------- player input handling ----------
function cancelMode() {
  if (state.phase !== 'player') return;
  state.mode = 'move';
  state.forecastTargetId = null;
  refreshRanges();
  sfx.cursor();
  refresh();
}

function confirmStrike() {
  if (state.phase !== 'player' || state.mode !== 'forecast') return;
  const target = unitById(state, state.forecastTargetId);
  if (target && target.alive) playerAttack(target);
}

function enterAbilityMode() {
  const active = activeUnit(state);
  if (state.phase !== 'player' || !active || active.side !== 'hero') return;
  const ability = active.spec.ability;
  if (ability.id === 'none' || active.cooldown > 0) {
    sfx.denied();
    return;
  }
  if (ability.shape === 'self') {
    useSelfAbility();
    return;
  }
  if (active.hasActed) return;
  state.mode = 'ability';
  state.forecastTargetId = null;
  if (ability.shape === 'ally') {
    // Mend is lantern light, not a projectile: pines and ruins do not block it.
    state.abilityTiles = new Set();
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const dist = manhattan(active.x, active.y, x, y);
        if (dist >= ability.range[0] && dist <= ability.range[1]) {
          state.abilityTiles.add(key(x, y));
        }
      }
    }
  } else {
    state.abilityTiles = strikeTilesFrom(state, active, active.x, active.y, ability.range);
  }
  sfx.select();
  refresh();
}

function undoMove() {
  const active = activeUnit(state);
  if (state.phase !== 'player' || !active || !state.undoSnapshot || active.hasActed) return;
  active.x = state.undoSnapshot.x;
  active.y = state.undoSnapshot.y;
  const center = tileCenter(active.x, active.y);
  active.px = center.px;
  active.py = center.py;
  active.moveSpent = 0;
  active.hasMoved = false;
  state.undoSnapshot = null;
  state.mode = 'move';
  state.forecastTargetId = null;
  sfx.cursor();
  pushLog(state, '<b>' + active.name + '</b> steps back — move undone.');
  refreshRanges();
  refresh();
}

async function playerMove(tile) {
  const active = activeUnit(state);
  const entry = state.moveTiles.get(key(tile.x, tile.y));
  if (!entry || entry.path.length < 2) return;
  if (!state.undoSnapshot) {
    state.undoSnapshot = { x: active.x, y: active.y };
  }
  active.moveSpent = (active.moveSpent || 0) + entry.cost;
  active.hasMoved = true;
  state.hoverPath = [];
  await animateMove(active, entry.path);
  state.phase = 'player';
  state.cursor = { x: active.x, y: active.y };
  refreshRanges();
  refresh();
}

function onTileClick(tile) {
  if (screen !== 'battle' || state.phase !== 'player' || state.winner) return;
  const active = activeUnit(state);
  if (!active || active.side !== 'hero') return;
  state.cursor = { x: tile.x, y: tile.y };
  const clicked = unitAt(state, tile.x, tile.y);

  if (state.mode === 'forecast') {
    if (clicked && clicked.id === state.forecastTargetId) confirmStrike();
    else cancelMode();
    return;
  }
  if (state.mode === 'ability') {
    const ability = active.spec.ability;
    const inBand = state.abilityTiles.has(key(tile.x, tile.y));
    const valid = inBand && (
      (ability.shape === 'single' && clicked && clicked.side === 'wraith')
      || (ability.shape === 'ally' && clicked && clicked.side === 'hero')
      || (ability.shape === 'blast'));
    if (valid) playerAbility(tile);
    else {
      sfx.denied();
      pushLog(state, ability.shape === 'ally'
        ? 'Mend needs a keeper inside the violet range.'
        : ability.name + ' needs a wraith inside the violet range.');
      refresh();
    }
    return;
  }
  // Move mode.
  if (clicked && clicked.side === 'wraith' && !active.hasActed
    && state.attackTiles.has(key(clicked.x, clicked.y))) {
    state.mode = 'forecast';
    state.forecastTargetId = clicked.id;
    state.inspectId = clicked.id;
    sfx.select();
    refresh();
    return;
  }
  if (clicked) {
    state.inspectId = clicked.id;
    sfx.cursor();
    refresh();
    return;
  }
  if (state.moveTiles.has(key(tile.x, tile.y))
    && !(tile.x === active.x && tile.y === active.y)) {
    playerMove(tile);
    return;
  }
  sfx.denied();
  refresh();
}

function onTileHover(tile) {
  if (!tile) {
    if (state.hover) {
      state.hover = null;
      state.hoverPath = [];
      refresh();
    }
    return;
  }
  if (state.hover && state.hover.x === tile.x && state.hover.y === tile.y) return;
  state.hover = tile;
  state.cursor = { x: tile.x, y: tile.y };
  const active = activeUnit(state);
  if (state.phase === 'player' && state.mode === 'move' && active && active.side === 'hero') {
    const entry = state.moveTiles.get(key(tile.x, tile.y));
    state.hoverPath = entry && entry.path.length > 1 ? entry.path : [];
  } else {
    state.hoverPath = [];
  }
  refresh();
}

function onKey(action) {
  if (action === 'sound') return toggleSound();
  if (action === 'speed') {
    speedFactor = speedFactor === 1 ? 2.6 : 1;
    pushLog(state, speedFactor > 1 ? 'Fast-forward on (F to restore normal speed).' : 'Normal speed restored.');
    return refresh();
  }
  if (action === 'help') return openHelp();
  if (screen !== 'battle') return;
  if (action === 'restart') return startBattle(state.mapIndex, state.difficultyId);
  if (state.phase !== 'player' || state.winner) return;
  const cursor = state.cursor;
  if (action === 'up') cursor.y = Math.max(0, cursor.y - 1);
  else if (action === 'down') cursor.y = Math.min(ROWS - 1, cursor.y + 1);
  else if (action === 'left') cursor.x = Math.max(0, cursor.x - 1);
  else if (action === 'right') cursor.x = Math.min(COLS - 1, cursor.x + 1);
  else if (action === 'confirm') {
    if (state.mode === 'forecast') return confirmStrike();
    return onTileClick({ x: cursor.x, y: cursor.y });
  } else if (action === 'cancel') return cancelMode();
  else if (action === 'endTurn') {
    const active = activeUnit(state);
    pushLog(state, '<b>' + active.name + '</b> holds position and ends the turn.');
    return endActivation();
  } else if (action === 'ability') return enterAbilityMode();
  else if (action === 'undo') return undoMove();
  else if (action === 'inspect') {
    const living = livingUnits(state);
    const current = living.findIndex((unit) => unit.id === state.inspectId);
    const next = living[(current + 1) % living.length];
    state.inspectId = next.id;
    state.cursor = { x: next.x, y: next.y };
    sfx.cursor();
    return refresh();
  } else return;
  sfx.cursor();
  onTileHover({ x: cursor.x, y: cursor.y });
  refresh();
}

// ---------- chrome: menu, help, sound ----------
function openMenu() {
  screen = 'menu';
  showMenu(els, selection, () => startBattle(selection.mapIndex, selection.difficultyId));
  refresh();
}
function openHelp() {
  helpReturn = screen;
  showHelp(els, () => {
    if (helpReturn === 'menu') openMenu();
    else {
      hideOverlay(els);
      refresh();
    }
  });
}
function toggleSound() {
  setSoundEnabled(!soundEnabled());
  els.sound.textContent = 'Sound: ' + (soundEnabled() ? 'On' : 'Off');
}

document.getElementById('helpButton').addEventListener('click', openHelp);
document.getElementById('soundButton').addEventListener('click', toggleSound);
document.getElementById('restartButton').addEventListener('click', () => {
  if (screen === 'battle') startBattle(state.mapIndex, state.difficultyId);
});
document.getElementById('menuButton').addEventListener('click', openMenu);
els.ability.addEventListener('click', enterAbilityMode);
els.undo.addEventListener('click', undoMove);
els.wait.addEventListener('click', () => onKey('endTurn'));

attachInput(canvas, {
  onTileHover,
  onTileClick,
  onKey,
  onAnyGesture: unlockAudio,
});

// A quiet board behind the war-table sheet, then either the menu or a direct start
// (?autostart=1&map=0&diff=normal&seed=7 — handy for testing and screenshots).
pushLog(state, 'The lanterns are lit. The bell is waiting.');
refreshRanges();
refresh();
if (params.get('autostart') === '1') {
  startBattle(selection.mapIndex, selection.difficultyId);
} else {
  openMenu();
}
requestAnimationFrame(frame);

// Exposed for play-testing scripts and curious keepers in the console.
window.ashenLanterns = {
  get state() { return state; },
  startBattle,
  selection,
};
