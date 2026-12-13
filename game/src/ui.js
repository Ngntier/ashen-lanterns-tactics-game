// ui.js — every DOM panel around the canvas: mission bar, turn-order list, unit card,
// strike forecast, action buttons, battle log, and the menu / help / end overlays.
// It reads state and paints; main.js owns the decisions behind the buttons.

import { MAPS, DIFFICULTIES, TERRAIN } from './data.js';
import { activeUnit, unitById, livingUnits } from './state.js';
import { forecastStrike, statusSummary, terrainGlyph, unitAt, key } from './rules.js';

const el = (id) => document.getElementById(id);

export function cacheElements() {
  return {
    objective: el('objectiveText'), round: el('roundText'), bell: el('bellText'),
    enemies: el('enemyText'), phase: el('phaseText'), turnOrder: el('turnOrder'),
    unitCard: el('unitCard'), forecast: el('forecastCard'), log: el('battleLog'),
    ability: el('abilityButton'), undo: el('undoButton'), wait: el('waitButton'),
    hint: el('hintBar'), banner: el('phaseBanner'), overlay: el('overlay'),
    sound: el('soundButton'),
  };
}

function hpBarHtml(unit) {
  const pct = Math.max(0, Math.round((unit.hp / unit.maxHp) * 100));
  return '<div class="hpTrack"><div class="hpFill' + (pct <= 35 ? ' low' : '')
    + '" style="width:' + pct + '%"></div></div>';
}

function unitCardHtml(state, unit) {
  if (!unit) return '<p class="muted">No unit selected.</p>';
  const terrain = TERRAIN[terrainGlyph(state, unit.x, unit.y)];
  const ability = unit.spec.ability;
  const cooldown = unit.cooldown > 0 ? ' · ready in ' + unit.cooldown + ' round' + (unit.cooldown > 1 ? 's' : '') : ' · ready';
  const status = statusSummary(unit);
  return '<div class="unitHead">'
    + '<div class="unitPortrait" style="background:' + unit.spec.color + '">' + unit.spec.glyph + '</div>'
    + '<div><h3>' + unit.name + '</h3><p class="unitClass">' + unit.spec.title
    + (unit.side === 'hero' ? ' · lantern-keeper' : ' · mire wraith') + '</p></div></div>'
    + hpBarHtml(unit)
    + '<div class="muted">HP ' + unit.hp + ' / ' + unit.maxHp + ' · standing on ' + terrain.name
    + (terrain.cover ? ' (cover −' + terrain.cover + '% to be hit)' : '')
    + (terrain.height ? ' (high ground)' : '') + '</div>'
    + '<div class="statGrid">'
    + '<div><b>' + unit.atk + '</b><span>Attack</span></div>'
    + '<div><b>' + unit.def + '</b><span>Defence</span></div>'
    + '<div><b>' + unit.move + '</b><span>Move</span></div>'
    + '<div><b>' + unit.range[0] + '–' + unit.range[1] + '</b><span>Range</span></div>'
    + '<div><b>' + unit.speed + '</b><span>Speed</span></div>'
    + '<div><b>' + unit.crit + '%</b><span>Crit</span></div>'
    + '<div><b>' + unit.spec.weapon.split(' ')[0] + '</b><span>Weapon</span></div>'
    + '<div><b>' + (unit.hasActed ? 'Done' : 'Ready') + '</b><span>Activation</span></div>'
    + '</div>'
    + (status ? '<div class="statusLine">' + status + '</div>' : '')
    + (ability.id !== 'none'
      ? '<p class="abilityLine"><b>' + ability.name + '</b>' + cooldown + ' — ' + ability.text + '</p>'
      : '<p class="abilityLine">' + unit.spec.blurb + '</p>');
}

function forecastHtml(state) {
  const active = activeUnit(state);
  if (!active || active.side !== 'hero' || state.phase !== 'player') {
    return '<p class="muted">The wraiths are moving. Watch the turn order — your next keeper acts when their portrait lights up.</p>';
  }
  if (state.mode === 'ability') {
    const ability = active.spec.ability;
    return '<p class="abilityLine"><b>' + ability.name + '</b> — ' + ability.text + '</p>'
      + '<p class="forecastNote">Click a violet tile to unleash it, or press Esc to step back.</p>';
  }
  let target = state.forecastTargetId ? unitById(state, state.forecastTargetId) : null;
  if (!target && state.hover) {
    const hovered = unitAt(state, state.hover.x, state.hover.y);
    if (hovered && hovered.side === 'wraith' && state.attackTiles.has(key(hovered.x, hovered.y))) {
      target = hovered;
    }
  }
  if (!target) {
    const inRange = livingUnits(state, 'wraith')
      .filter((wraith) => state.attackTiles.has(key(wraith.x, wraith.y))).length;
    return '<p class="muted">' + (inRange
      ? inRange + ' wraith' + (inRange > 1 ? 's are' : ' is') + ' inside the red range. Click one to preview the strike before committing.'
      : 'No wraith is inside the red range yet. Move into the blue tiles first — the red range follows ' + active.name + '.')
      + '</p>';
  }
  const forecast = forecastStrike(state, active, target, {});
  const locked = state.mode === 'forecast';
  let html = '<div class="forecastVersus"><span><b>' + active.name + '</b> (' + active.hp + ' HP)</span>'
    + '<span class="forecastArrow">⚔</span>'
    + '<span><b>' + target.name + '</b> (' + target.hp + ' HP)</span></div>'
    + '<div class="forecastRows">'
    + '<div><span>Hit chance</span><span class="' + (forecast.hit >= 75 ? 'good' : forecast.hit < 55 ? 'bad' : '') + '">' + forecast.hit + '%</span></div>'
    + '<div><span>Damage</span><span>' + forecast.dmgMin + '–' + forecast.dmgMax + (forecast.lethal ? ' <span class="good">LETHAL</span>' : '') + '</span></div>'
    + '<div><span>Critical</span><span>' + forecast.crit + '% ×1.5</span></div>';
  if (forecast.counter) {
    html += '<div><span>Counterattack</span><span class="' + (forecast.counterLethal ? 'bad' : '') + '">'
      + forecast.counter.hit + '% · ' + forecast.counter.dmgMin + '–' + forecast.counter.dmgMax
      + (forecast.counterLethal ? ' LETHAL' : '') + '</span></div>';
  } else {
    html += '<div><span>Counterattack</span><span class="good">none — out of reach</span></div>';
  }
  html += '</div>';
  if (forecast.notes.length) {
    html += '<p class="forecastNote">' + forecast.notes.join(' · ') + '</p>';
  }
  if (locked) {
    html += '<div class="forecastButtons">'
      + '<button id="confirmStrike" class="danger" type="button">Strike! (Enter)</button>'
      + '<button id="cancelStrike" type="button">Hold (Esc)</button></div>';
  } else {
    html += '<p class="forecastNote">Click the wraith to lock this forecast in.</p>';
  }
  return html;
}

export function refreshPanels(els, state, callbacks) {
  const active = activeUnit(state);
  els.objective.textContent = state.map.objective;
  els.round.textContent = String(state.round);
  els.bell.textContent = state.bell.hp + ' / ' + state.bell.maxHp;
  els.enemies.textContent = String(livingUnits(state, 'wraith').length);
  els.phase.textContent = state.winner
    ? (state.winner === 'hero' ? 'Victory' : 'Defeat')
    : active
      ? (active.side === 'hero' ? active.name + ' to act' : active.name + ' is moving…')
      : 'Round ' + state.round;

  // Turn order: the whole initiative queue, acted units dimmed, active lit.
  els.turnOrder.innerHTML = state.queue.map((id, index) => {
    const unit = unitById(state, id);
    if (!unit) return '';
    const classes = [unit.side];
    if (index === state.turnIndex && state.phase !== 'over') classes.push('active');
    else if (index < state.turnIndex) classes.push('acted');
    if (!unit.alive) classes.push('dead');
    const pct = Math.max(0, Math.round((unit.hp / unit.maxHp) * 100));
    return '<li class="' + classes.join(' ') + '">'
      + '<span class="turnGlyph" style="background:' + unit.spec.color + '">' + unit.spec.glyph + '</span>'
      + '<span class="turnName">' + (index === state.turnIndex && state.phase !== 'over' ? '▶ ' : '')
      + unit.name + '</span>'
      + '<span class="turnHp"><i style="width:' + pct + '%"></i></span>'
      + '<span class="turnSpeed">SPD ' + unit.speed + '</span></li>';
  }).join('');

  const inspected = (state.inspectId && unitById(state, state.inspectId)) || active;
  els.unitCard.innerHTML = unitCardHtml(state, inspected);
  els.forecast.innerHTML = forecastHtml(state);
  const confirm = el('confirmStrike');
  const cancel = el('cancelStrike');
  if (confirm) confirm.addEventListener('click', callbacks.onConfirmStrike);
  if (cancel) cancel.addEventListener('click', callbacks.onCancel);

  const playerTurn = state.phase === 'player' && active && active.side === 'hero' && !state.winner;
  const ability = active ? active.spec.ability : null;
  els.ability.disabled = !playerTurn || !ability || ability.id === 'none'
    || active.cooldown > 0 || (active.hasActed && ability.shape !== 'self');
  els.ability.textContent = ability && ability.id !== 'none'
    ? 'Q · ' + ability.name + (active.cooldown > 0 ? ' (' + active.cooldown + ')' : '')
    : 'Ability';
  els.undo.disabled = !playerTurn || !state.undoSnapshot || active.hasActed;
  els.wait.disabled = !playerTurn;
  els.wait.textContent = playerTurn && active.hasMoved && !active.hasActed
    ? 'E · Wait (end turn)' : 'E · End Turn';

  els.hint.textContent = state.winner
    ? state.endReason
    : !playerTurn
      ? 'The wraiths take their activations in turn-order. The bell must not fall.'
      : state.mode === 'ability'
        ? 'Choose a violet tile for ' + ability.name + '. Esc steps back.'
        : state.mode === 'forecast'
          ? 'Forecast locked. Enter / Strike to commit, Esc to reconsider — nothing is spent yet.'
          : active.hasMoved
            ? active.name + ' has moved. Click a wraith in the red range, use an ability (Q), or end the turn (E). Undo (U) takes the move back.'
            : active.name + ' to act: blue tiles are move range, red tiles are attack range. Click to move, or strike a wraith already in range.';

  els.log.innerHTML = state.log.slice(0, 14)
    .map((entry) => '<p class="' + entry.kind + '">' + entry.text + '</p>').join('');

  const showBanner = state.time < state.bannerUntil && state.banner;
  els.banner.textContent = showBanner ? state.banner : '';
  els.banner.className = showBanner ? 'show ' + state.bannerKind : '';
}

// ---- Overlays: war table (menu), field manual (help), battle result. ----

export function showMenu(els, selection, onStart) {
  const mapCards = MAPS.map((map, index) =>
    '<button type="button" class="choiceCard' + (selection.mapIndex === index ? ' picked' : '')
    + '" data-map="' + index + '"><b>' + map.name + '</b><span>' + map.story
    + '<br><br>Objective: <b style="display:inline;font-size:13.5px">' + map.objective + '</b> · Bell HP ' + map.bellHp
    + ' · ' + map.wraiths.length + ' wraiths</span></button>').join('');
  const diffButtons = Object.entries(DIFFICULTIES).map(([id, diff]) =>
    '<button type="button" data-diff="' + id + '" class="'
    + (selection.difficultyId === id ? 'picked' : '') + '" title="' + diff.text + '">'
    + diff.name + '</button>').join('');
  els.overlay.innerHTML = '<div class="sheet">'
    + '<p class="kicker">A turn-based tactics siege</p>'
    + '<h2>Ashen Lanterns</h2><h3>Siege of the Drowned Bell</h3>'
    + '<p class="story">Five lantern-keepers hold a flooded causeway against the mire wraiths. '
    + 'Every unit acts in speed order — study the turn order, use pines and ruins for cover, '
    + 'take the high ground, read the strike forecast, and do not let the bell fall silent.</p>'
    + '<div class="choiceRow">' + mapCards + '</div>'
    + '<div class="choiceRow diffRow">' + diffButtons + '</div>'
    + '<p class="muted" id="diffText">' + DIFFICULTIES[selection.difficultyId].text + '</p>'
    + '<button type="button" class="primary bigStart" id="startBattle">Ring the Bell — Begin</button>'
    + '<p class="muted">Mouse or keyboard: WASD/arrows + Enter · Q ability · U undo · E end turn · H help</p>'
    + '</div>';
  els.overlay.className = 'show';
  els.overlay.querySelectorAll('[data-map]').forEach((button) => {
    button.addEventListener('click', () => {
      selection.mapIndex = Number(button.dataset.map);
      showMenu(els, selection, onStart);
    });
  });
  els.overlay.querySelectorAll('[data-diff]').forEach((button) => {
    button.addEventListener('click', () => {
      selection.difficultyId = button.dataset.diff;
      showMenu(els, selection, onStart);
    });
  });
  el('startBattle').addEventListener('click', onStart);
}

export function showHelp(els, onClose) {
  els.overlay.innerHTML = '<div class="sheet">'
    + '<p class="kicker">Field manual</p><h2 style="font-size:38px">How the Siege Works</h2>'
    + '<div class="helpGrid">'
    + '<div><b>Turn order.</b> Units act one at a time, fastest first. The panel on the right is the whole round — plan who must die before they move.</div>'
    + '<div><b>Move, then act.</b> Blue tiles are move range, red tiles attack range from where you stand. You may strike without moving, and undo a move (U) before acting.</div>'
    + '<div><b>Forecast first.</b> Clicking a wraith in range locks a forecast: hit chance, damage, crit and the counterattack. Nothing is spent until you confirm.</div>'
    + '<div><b>Terrain matters.</b> Pines and ruins give cover and block ranged shots; mounds give high ground (+12% hit, see over cover); black water stops everyone but the Tidecaller; bridges are exposed.</div>'
    + '<div><b>Flank &amp; combine.</b> Allies beside your target raise your hit chance. Stun with the Warden, burn clusters with the Alchemist, slow the Brute, mend with the Tidecaller.</div>'
    + '<div><b>Defend the bell.</b> Husks and brutes batter the bell when no keeper is in reach. If its HP reaches zero, the siege is lost — as it is if every keeper falls.</div>'
    + '<div><b>Keyboard.</b> <kbd>WASD</kbd>/<kbd>arrows</kbd> cursor · <kbd>Enter</kbd> confirm · <kbd>Esc</kbd> cancel · <kbd>Q</kbd> ability · <kbd>U</kbd> undo · <kbd>E</kbd> end turn · <kbd>Tab</kbd> inspect units · <kbd>M</kbd> sound · <kbd>R</kbd> restart.</div>'
    + '<div><b>Abilities cool down</b> over rounds, shown on the unit card. Status effects — burn, poison, slow, stun — tick at the start of the victim’s activation.</div>'
    + '</div>'
    + '<button type="button" class="primary bigStart" id="closeHelp">Back to the Causeway</button>'
    + '</div>';
  els.overlay.className = 'show';
  el('closeHelp').addEventListener('click', onClose);
}

export function showEnd(els, state, callbacks) {
  const won = state.winner === 'hero';
  const survivors = livingUnits(state, 'hero').length;
  const nextMap = state.mapIndex + 1 < MAPS.length ? MAPS[state.mapIndex + 1] : null;
  els.overlay.innerHTML = '<div class="sheet">'
    + '<p class="kicker">' + state.map.name + ' · ' + state.difficulty.name + '</p>'
    + '<h2>' + (won ? '☀ Dawn Breaks' : '☾ The Bell Falls Silent') + '</h2>'
    + '<p class="story">' + state.endReason + '</p>'
    + '<p class="scoreLine">Rounds: <b>' + state.round + '</b> · Wraiths destroyed: <b>' + state.stats.kills
    + '</b> · Keepers standing: <b>' + survivors + ' / 5</b> · Bell HP: <b>' + Math.max(0, state.bell.hp)
    + '</b><br>Damage dealt: <b>' + state.stats.damageDealt + '</b> · Damage taken: <b>' + state.stats.damageTaken
    + '</b> · Healing done: <b>' + state.stats.heals + '</b></p>'
    + '<div class="choiceRow">'
    + (won && nextMap
      ? '<button type="button" class="primary bigStart" id="nextMap">Onward: ' + nextMap.name.split('—')[1].trim() + '</button>'
      : '')
    + '<button type="button" class="' + (won && nextMap ? '' : 'primary ') + 'bigStart" id="playAgain">'
    + (won ? 'Play This Map Again' : 'Try the Siege Again') + '</button>'
    + '<button type="button" class="bigStart" id="toMenu">War Table</button>'
    + '</div></div>';
  els.overlay.className = 'show';
  const next = el('nextMap');
  if (next) next.addEventListener('click', callbacks.onNextMap);
  el('playAgain').addEventListener('click', callbacks.onRestart);
  el('toMenu').addEventListener('click', callbacks.onMenu);
}

export function hideOverlay(els) {
  els.overlay.className = '';
  els.overlay.innerHTML = '';
}
