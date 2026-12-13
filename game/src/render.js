// render.js — all canvas painting: terrain, range overlays, unit silhouettes, the bell,
// lantern glow, projectiles, particles and floating combat text. Reads state, never mutates
// rules; the only writes are cosmetic (flash decay handled by main.js).

import { COLS, ROWS, TILE } from './data.js';
import { key, terrainGlyph } from './rules.js';
import { activeUnit, unitById } from './state.js';

export function addFloater(state, x, y, text, color, big) {
  state.floaters.push({
    x: x * TILE + TILE / 2, y: y * TILE + 14, text, color: color || '#fff2d2',
    born: state.time, big: Boolean(big),
  });
}

export function spawnParticles(state, x, y, color, count, speed) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const velocity = (0.4 + Math.random() * 0.9) * (speed || 90);
    state.particles.push({
      x: x * TILE + TILE / 2, y: y * TILE + TILE / 2,
      vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity - 40,
      born: state.time, life: 0.45 + Math.random() * 0.5, color,
      size: 2 + Math.random() * 3.5,
    });
  }
}

// Deterministic per-tile hash so terrain detail is stable between frames.
function tileHash(x, y, salt) {
  let h = (x * 374761393 + y * 668265263 + (salt || 0) * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function drawTerrainTile(ctx, state, x, y) {
  const px = x * TILE;
  const py = y * TILE;
  const glyph = terrainGlyph(state, x, y);
  const checker = (x + y) % 2 === 0;
  if (glyph === 'w') {
    const grad = ctx.createLinearGradient(px, py, px, py + TILE);
    grad.addColorStop(0, '#14424e');
    grad.addColorStop(1, '#0b2c38');
    ctx.fillStyle = grad;
    ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = 'rgba(150,220,225,0.35)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 16 + i * 20 + Math.sin(state.time * 1.6 + x * 1.3 + i * 2.1) * 3;
      ctx.beginPath();
      for (let s = 0; s <= 4; s++) {
        const wx = px + 8 + s * 14;
        const yy = wy + Math.sin(state.time * 2.2 + s * 1.4 + y) * 2.5;
        if (s === 0) ctx.moveTo(wx, yy); else ctx.lineTo(wx, yy);
      }
      ctx.stroke();
    }
    return;
  }
  // Land base: mossy causeway stone, tinted by terrain kind.
  const base = glyph === 'h' ? (checker ? '#7d7a52' : '#716e49')
    : glyph === 'f' ? (checker ? '#33523c' : '#2c4836')
      : glyph === 'r' ? (checker ? '#5d5a4e' : '#545146')
        : glyph === 'b' ? '#6e5233'
          : (checker ? '#4c6355' : '#435a4d');
  ctx.fillStyle = base;
  ctx.fillRect(px, py, TILE, TILE);
  // Stone seams and speckle.
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
  ctx.fillStyle = 'rgba(255,255,240,0.06)';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(px + tileHash(x, y, i) * (TILE - 8), py + tileHash(x, y, i + 9) * (TILE - 8), 5, 3);
  }
  if (glyph === 'b') {
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    for (let i = 1; i < 4; i++) ctx.fillRect(px, py + i * 18 - 1, TILE, 3);
    ctx.fillStyle = '#8a6a42';
    ctx.fillRect(px + 3, py + 3, 5, TILE - 6);
    ctx.fillRect(px + TILE - 8, py + 3, 5, TILE - 6);
  }
  if (glyph === 'h') {
    ctx.strokeStyle = 'rgba(255,240,190,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px + TILE / 2, py + TILE / 2 + 8, 24, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px + TILE / 2, py + TILE / 2 + 8, 15, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
    ctx.fillStyle = '#e8d9a0';
    ctx.font = 'bold 13px Georgia';
    ctx.textAlign = 'center';
    ctx.fillText('▲', px + TILE / 2, py + 16);
  }
  if (glyph === 'f') {
    for (let i = 0; i < 3; i++) {
      const tx = px + 16 + i * 20 + tileHash(x, y, i + 20) * 8;
      const ty = py + 44 + tileHash(x, y, i + 30) * 14;
      const sway = Math.sin(state.time * 1.1 + x + i * 1.7) * 1.6;
      ctx.fillStyle = '#3a2c1c';
      ctx.fillRect(tx - 2, ty - 8, 4, 12);
      ctx.fillStyle = i % 2 ? '#1e4230' : '#265239';
      for (let layer = 0; layer < 3; layer++) {
        const w = 26 - layer * 6;
        const ly = ty - 10 - layer * 11;
        ctx.beginPath();
        ctx.moveTo(tx - w / 2 + sway * layer * 0.4, ly);
        ctx.lineTo(tx + w / 2 + sway * layer * 0.4, ly);
        ctx.lineTo(tx + sway * (layer + 1) * 0.4, ly - 15);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  if (glyph === 'r') {
    ctx.fillStyle = '#8d887a';
    const cx = px + TILE / 2;
    ctx.fillRect(cx - 20, py + 18, 9, 38);
    ctx.fillRect(cx + 11, py + 26, 9, 30);
    ctx.fillRect(cx - 24, py + 12, 48, 8);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(cx - 20, py + 34, 9, 3);
    ctx.fillRect(cx + 11, py + 42, 9, 3);
    ctx.fillStyle = '#6f6a5c';
    ctx.beginPath();
    ctx.ellipse(cx + 2, py + 60, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBell(ctx, state) {
  const { x, y, hp, maxHp } = state.bell;
  const px = x * TILE;
  const py = y * TILE;
  ctx.fillStyle = '#4c6355';
  ctx.fillRect(px, py, TILE, TILE);
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
  // Timber frame.
  ctx.fillStyle = '#4a3520';
  ctx.fillRect(px + 8, py + 6, 7, TILE - 10);
  ctx.fillRect(px + TILE - 15, py + 6, 7, TILE - 10);
  ctx.fillRect(px + 4, py + 4, TILE - 8, 8);
  // The bell itself, swaying a breath.
  const sway = Math.sin(state.time * 0.9) * 0.045;
  ctx.save();
  ctx.translate(px + TILE / 2, py + 12);
  ctx.rotate(sway);
  const grad = ctx.createLinearGradient(-20, 0, 20, 0);
  grad.addColorStop(0, '#8a5a14');
  grad.addColorStop(0.45, '#f2c14e');
  grad.addColorStop(1, '#7a4d10');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(-7, 0);
  ctx.quadraticCurveTo(-19, 16, -21, 36);
  ctx.lineTo(21, 36);
  ctx.quadraticCurveTo(19, 16, 7, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#6e4510';
  ctx.fillRect(-23, 36, 46, 6);
  ctx.beginPath();
  ctx.arc(0, 47, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#3a2a0c';
  ctx.fill();
  ctx.restore();
  // Bell HP bar.
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(px + 6, py + TILE - 11, TILE - 12, 7);
  ctx.fillStyle = hp / maxHp > 0.35 ? '#f2c14e' : '#e05a3e';
  ctx.fillRect(px + 7, py + TILE - 10, (TILE - 14) * Math.max(0, hp / maxHp), 5);
  ctx.fillStyle = '#fff2d2';
  ctx.font = 'bold 10px Georgia';
  ctx.textAlign = 'center';
  ctx.fillText('BELL ' + hp, px + TILE / 2, py + TILE - 14);
}

function drawOverlays(ctx, state) {
  const active = activeUnit(state);
  const pulse = 0.5 + Math.sin(state.time * 4) * 0.14;
  // Attack range first (under move range): red wash + border, board stays readable.
  if (active && active.side === 'hero' && state.phase === 'player' && !active.hasActed) {
    for (const tileKey of state.attackTiles) {
      const [x, y] = tileKey.split(',').map(Number);
      ctx.fillStyle = 'rgba(224,74,52,0.20)';
      ctx.fillRect(x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(255,110,80,0.75)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x * TILE + 3, y * TILE + 3, TILE - 6, TILE - 6);
    }
  }
  // Move range: lantern-blue.
  if (active && active.side === 'hero' && state.phase === 'player' && state.mode === 'move') {
    for (const entry of state.moveTiles.values()) {
      if (entry.x === active.x && entry.y === active.y) continue;
      ctx.fillStyle = 'rgba(84,166,255,' + (0.30 + pulse * 0.12) + ')';
      ctx.fillRect(entry.x * TILE + 2, entry.y * TILE + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(160,210,255,0.85)';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(entry.x * TILE + 3, entry.y * TILE + 3, TILE - 6, TILE - 6);
    }
  }
  // Ability targeting: violet.
  if (state.mode === 'ability') {
    for (const tileKey of state.abilityTiles) {
      const [x, y] = tileKey.split(',').map(Number);
      ctx.fillStyle = 'rgba(176,110,255,0.30)';
      ctx.fillRect(x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(210,170,255,0.9)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x * TILE + 3, y * TILE + 3, TILE - 6, TILE - 6);
    }
    if (state.hover && state.abilityTiles.has(key(state.hover.x, state.hover.y))
      && active && active.spec.ability.shape === 'blast') {
      ctx.strokeStyle = 'rgba(255,170,90,0.95)';
      ctx.lineWidth = 3;
      ctx.strokeRect((state.hover.x - 1) * TILE + 2, (state.hover.y - 1) * TILE + 2, TILE * 3 - 4, TILE * 3 - 4);
    }
  }
  // Hover path preview: dotted route with the destination ringed.
  if (state.hoverPath.length > 1) {
    ctx.fillStyle = 'rgba(255,242,210,0.95)';
    for (const step of state.hoverPath.slice(1)) {
      ctx.beginPath();
      ctx.arc(step.x * TILE + TILE / 2, step.y * TILE + TILE / 2, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    const dest = state.hoverPath[state.hoverPath.length - 1];
    ctx.strokeStyle = '#fff2d2';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(dest.x * TILE + TILE / 2, dest.y * TILE + TILE / 2, 26, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Keyboard cursor: corner brackets.
  const c = state.cursor;
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 3;
  const cx = c.x * TILE;
  const cy = c.y * TILE;
  const arm = 14;
  for (const [ox, oy, sx, sy] of [[2, 2, 1, 1], [TILE - 2, 2, -1, 1], [2, TILE - 2, 1, -1], [TILE - 2, TILE - 2, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(cx + ox + sx * arm, cy + oy);
    ctx.lineTo(cx + ox, cy + oy);
    ctx.lineTo(cx + ox, cy + oy + sy * arm);
    ctx.stroke();
  }
  // Forecast target crosshair.
  if (state.mode === 'forecast' && state.forecastTargetId) {
    const target = unitById(state, state.forecastTargetId);
    if (target) {
      const tx = target.px;
      const ty = target.py;
      const r = 30 + Math.sin(state.time * 6) * 3;
      ctx.strokeStyle = '#ff5a3e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(tx, ty, r, 0, Math.PI * 2);
      ctx.stroke();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        ctx.beginPath();
        ctx.moveTo(tx + dx * (r - 8), ty + dy * (r - 8));
        ctx.lineTo(tx + dx * (r + 7), ty + dy * (r + 7));
        ctx.stroke();
      }
    }
  }
}

// Distinct silhouettes per class so the board reads at a glance, even shrunk.
function drawUnitFigure(ctx, state, unit) {
  const bob = Math.sin(state.time * 2.4 + unit.bobSeed) * 1.6;
  const cx = unit.px;
  const cy = unit.py + bob;
  const f = unit.facing;
  const color = unit.spec.color;
  const dark = unit.spec.dark;
  ctx.save();
  ctx.translate(cx, cy);
  // Shadow + team ring.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(0, 24 - bob, 19, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = unit.side === 'hero' ? '#f2b544' : '#e05a3e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 24 - bob, 21, 7.5, 0, 0, Math.PI * 2);
  ctx.stroke();

  const cloak = (w, h, fill) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(-w / 2, 22);
    ctx.quadraticCurveTo(-w / 2 - 2, -h * 0.4, 0, -h);
    ctx.quadraticCurveTo(w / 2 + 2, -h * 0.4, w / 2, 22);
    ctx.closePath();
    ctx.fill();
  };
  const head = (skin, r) => {
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(0, -16, r || 8.5, 0, Math.PI * 2);
    ctx.fill();
  };
  const eyes = (glow) => {
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(-3.2 + f * 1.5, -16, 1.7, 0, Math.PI * 2);
    ctx.arc(3.2 + f * 1.5, -16, 1.7, 0, Math.PI * 2);
    ctx.fill();
  };

  switch (unit.classId) {
    case 'warden': {
      cloak(36, 20, dark);
      ctx.fillStyle = color;
      ctx.fillRect(-13, -8, 26, 26); // breastplate
      head('#e8c39a');
      ctx.fillStyle = '#c9a45c';
      ctx.beginPath(); ctx.arc(0, -19, 10, Math.PI, 0); ctx.fill(); // helm dome
      ctx.fillStyle = '#8a5a14';
      ctx.fillRect(f * 12 - 4, -12, 16, 30); // tower shield
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath(); ctx.arc(f * 12 + 4, 2, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#5a4020'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(-f * 14, 8); ctx.lineTo(-f * 24, -14); ctx.stroke();
      ctx.fillStyle = '#c9a45c';
      ctx.beginPath(); ctx.arc(-f * 25, -17, 7, 0, Math.PI * 2); ctx.fill(); // maul head = mini bell
      break;
    }
    case 'archer': {
      cloak(28, 22, dark);
      head('#e8c39a');
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(0, -18, 10, Math.PI * 0.95, Math.PI * 2.05); ctx.fill(); // hood
      ctx.strokeStyle = '#7a5230'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(f * 16, -2, 19, -Math.PI * 0.62, Math.PI * 0.62, f < 0); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(f * 16 + Math.cos(-Math.PI * 0.62) * 19 * f, -2 - 17);
      ctx.lineTo(f * 16 + Math.cos(Math.PI * 0.62) * 19 * f, -2 + 17);
      ctx.stroke();
      ctx.fillStyle = '#ffe9a0';
      ctx.beginPath(); ctx.arc(-f * 14, 6, 5, 0, Math.PI * 2); ctx.fill(); // lantern
      ctx.strokeStyle = '#5a4020'; ctx.lineWidth = 2;
      ctx.strokeRect(-f * 14 - 5, 0, 10, 12);
      break;
    }
    case 'tidecaller': {
      cloak(30, 23, dark);
      head('#d9a878');
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(0, -18, 10.5, Math.PI * 0.9, Math.PI * 2.1); ctx.fill();
      ctx.strokeStyle = '#9adbe8'; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-12, 14);
      ctx.quadraticCurveTo(-4, 6, 4, 14);
      ctx.quadraticCurveTo(10, 20, 15, 13);
      ctx.stroke(); // wave trim
      ctx.strokeStyle = '#6e5233'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(f * 15, 20); ctx.lineTo(f * 19, -26); ctx.stroke();
      ctx.fillStyle = '#cfe8ee';
      ctx.beginPath();
      ctx.moveTo(f * 19, -34); ctx.lineTo(f * 14, -24); ctx.lineTo(f * 24, -24);
      ctx.closePath(); ctx.fill(); // spearhead
      break;
    }
    case 'alchemist': {
      cloak(32, 19, dark);
      head('#e8c39a');
      ctx.fillStyle = color;
      ctx.fillRect(-9, -27, 18, 7); // flat cap
      ctx.fillStyle = '#3a2c1c';
      ctx.fillRect(-14, -2, 28, 6); // bandolier belt
      for (let i = -1; i <= 1; i++) {
        ctx.fillStyle = i === 0 ? '#ffb54e' : '#9adbe8';
        ctx.beginPath(); ctx.arc(i * 9, 8, 4.6, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#ff9a3e';
      ctx.beginPath(); ctx.arc(f * 17, -8, 7.5, 0, Math.PI * 2); ctx.fill(); // raised flask
      ctx.fillStyle = '#ffe9a0';
      ctx.beginPath(); ctx.arc(f * 15, -11, 2.6, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'scout': {
      cloak(26, 24, dark);
      head('#e8c39a');
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(0, -18, 10, Math.PI * 0.92, Math.PI * 2.08); ctx.fill();
      const flutter = Math.sin(state.time * 6 + unit.bobSeed) * 3;
      ctx.fillStyle = '#e8d9ff';
      ctx.beginPath();
      ctx.moveTo(-f * 6, -12);
      ctx.quadraticCurveTo(-f * 24, -8 + flutter, -f * 27, 2 + flutter);
      ctx.quadraticCurveTo(-f * 14, 0, -f * 6, -4);
      ctx.closePath(); ctx.fill(); // scarf
      ctx.strokeStyle = '#dfe6ee'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(f * 12, 4); ctx.lineTo(f * 24, -6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-f * 12, 8); ctx.lineTo(-f * 22, 0); ctx.stroke();
      break;
    }
    case 'husk': {
      cloak(32, 15, dark);
      head('#b9bfa8', 8);
      eyes('#ffd94e');
      ctx.strokeStyle = '#7d8a6e'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(f * 12, 6); ctx.lineTo(f * 24, 14); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-f * 12, 6); ctx.lineTo(-f * 22, 16); ctx.stroke();
      ctx.strokeStyle = '#e8e4d2'; ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(f * 24, 12 + i * 3);
        ctx.lineTo(f * 30, 10 + i * 4);
        ctx.stroke();
      }
      break;
    }
    case 'spitter': {
      cloak(28, 17, dark);
      head('#c9d69a', 8);
      eyes('#ff9a3e');
      const pulseSac = 1 + Math.sin(state.time * 3.4 + unit.bobSeed) * 0.12;
      ctx.fillStyle = '#d8e86e';
      ctx.beginPath(); ctx.arc(0, 8, 11 * pulseSac, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(120,160,40,0.7)';
      ctx.beginPath(); ctx.arc(-3, 5, 4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(4, 12, 3, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'shadecaster': {
      cloak(28, 27, dark);
      head('#cfc8e8', 8);
      eyes('#b79aff');
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-13, -20); ctx.lineTo(13, -20); ctx.lineTo(3, -42); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#b79aff';
      ctx.beginPath(); ctx.arc(f * 17, -4 + Math.sin(state.time * 3 + unit.bobSeed) * 2.5, 6.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#efe8ff';
      ctx.beginPath(); ctx.arc(f * 15, -6, 2.4, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'brute': {
      cloak(46, 24, dark);
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(0, 2, 21, 17, 0, 0, Math.PI * 2); ctx.fill();
      head('#c9a184', 9.5);
      eyes('#ff5a3e');
      ctx.strokeStyle = '#3c3f45'; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(f * 20, -4); ctx.lineTo(f * 28, 16); ctx.stroke();
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(f * 28, 14, 11, Math.PI * 0.15, Math.PI * 0.95); ctx.stroke(); // anchor flukes
      ctx.beginPath(); ctx.arc(f * 28, -8, 5, 0, Math.PI * 2); ctx.stroke();
      break;
    }
    case 'bellwraith': {
      cloak(34, 32, dark);
      head('#efeaf6', 9);
      eyes('#ffd94e');
      ctx.strokeStyle = 'rgba(242,193,78,0.85)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, -30, 13, 0, Math.PI * 2); ctx.stroke(); // bell halo
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath();
      ctx.moveTo(-6, -38); ctx.quadraticCurveTo(-10, -28, -11, -22);
      ctx.lineTo(11, -22); ctx.quadraticCurveTo(10, -28, 6, -38);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#cfc8e8'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(f * 14, 2); ctx.lineTo(f * 26, -12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-f * 14, 2); ctx.lineTo(-f * 24, 10); ctx.stroke();
      break;
    }
    default:
      cloak(30, 20, dark);
      head('#e8c39a');
  }

  if (unit.flash > 0) {
    ctx.fillStyle = 'rgba(255,80,60,' + unit.flash * 0.45 + ')';
    ctx.beginPath();
    ctx.arc(0, -2, 26, 0, Math.PI * 2);
    ctx.fill();
  }
  if (unit.hasActed && unit.side === 'hero') {
    ctx.fillStyle = 'rgba(10,18,20,0.42)';
    ctx.beginPath();
    ctx.arc(0, -2, 27, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawUnitHud(ctx, state, unit) {
  const cx = unit.px;
  const top = unit.py - 46;
  // Name plate.
  ctx.font = 'bold 11.5px Georgia';
  ctx.textAlign = 'center';
  const label = unit.side === 'hero' ? unit.name : unit.spec.title.replace('Mire ', '').replace('Venom ', '');
  const width = ctx.measureText(label).width + 10;
  ctx.fillStyle = 'rgba(6,16,18,0.72)';
  ctx.beginPath();
  ctx.roundRect(cx - width / 2, top - 13, width, 15, 4);
  ctx.fill();
  ctx.fillStyle = unit.side === 'hero' ? '#ffe9b0' : '#ffb59d';
  ctx.fillText(label, cx, top - 1.5);
  // HP bar with numbers.
  const barW = 46;
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  ctx.fillRect(cx - barW / 2 - 1, top + 3, barW + 2, 9);
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = unit.side === 'hero'
    ? (frac > 0.35 ? '#7fc96b' : '#e05a3e')
    : (frac > 0.35 ? '#e07a5a' : '#ff4a2e');
  ctx.fillRect(cx - barW / 2, top + 4, barW * frac, 7);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 9.5px Georgia';
  ctx.fillText(unit.hp + '/' + unit.maxHp, cx, top + 11.5);
  // Status pips.
  const pips = [];
  if (unit.statuses.burn > 0) pips.push(['🔥', '#ff9a3e']);
  if (unit.statuses.poison > 0) pips.push(['☠', '#b5e84e']);
  if (unit.statuses.slow > 0) pips.push(['❄', '#9adbe8']);
  if (unit.statuses.stun > 0) pips.push(['✦', '#ffd94e']);
  pips.forEach(([glyph], i) => {
    ctx.font = '13px Georgia';
    ctx.fillText(glyph, cx - barW / 2 + 7 + i * 15, top + 26);
  });
  // Active marker: pulsing ring + bouncing chevron.
  const active = activeUnit(state);
  if (active && active.id === unit.id && state.phase !== 'over') {
    ctx.strokeStyle = unit.side === 'hero' ? '#ffd94e' : '#ff7a5a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(cx, unit.py + 24, 27 + Math.sin(state.time * 5) * 2.5, 10, 0, 0, Math.PI * 2);
    ctx.stroke();
    const bounce = Math.abs(Math.sin(state.time * 4.4)) * 6;
    ctx.fillStyle = unit.side === 'hero' ? '#ffd94e' : '#ff7a5a';
    ctx.beginPath();
    ctx.moveTo(cx - 9, top - 26 - bounce);
    ctx.lineTo(cx + 9, top - 26 - bounce);
    ctx.lineTo(cx, top - 15 - bounce);
    ctx.closePath();
    ctx.fill();
  }
  if (state.inspectId === unit.id && (!active || active.id !== unit.id)) {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, unit.py + 24, 26, 9.5, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawEffects(ctx, state) {
  for (const effect of state.effects) {
    const t = Math.min(1, (state.time - effect.born) / effect.duration);
    if (effect.kind === 'projectile') {
      const x = effect.x + (effect.tx - effect.x) * t;
      const y = effect.y + (effect.ty - effect.y) * t - Math.sin(t * Math.PI) * 34;
      ctx.strokeStyle = effect.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(x - (effect.tx - effect.x) * 0.06, y - (effect.ty - effect.y) * 0.06 + 4);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.fillStyle = '#fff2d2';
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (effect.kind === 'ring') {
      ctx.strokeStyle = effect.color;
      ctx.globalAlpha = 1 - t;
      ctx.lineWidth = 5 * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, 12 + t * effect.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (effect.kind === 'slash') {
      ctx.strokeStyle = effect.color;
      ctx.globalAlpha = 1 - t;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, 30, -0.9 + t * 1.7, 0.1 + t * 1.7);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }
  for (const particle of state.particles) {
    const age = state.time - particle.born;
    ctx.globalAlpha = Math.max(0, 1 - age / particle.life);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const floater of state.floaters) {
    const age = state.time - floater.born;
    const rise = age * 44;
    ctx.globalAlpha = Math.max(0, 1 - age / 1.25);
    ctx.font = 'bold ' + (floater.big ? 30 : 21) + 'px Georgia';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.strokeText(floater.text, floater.x, floater.y - rise);
    ctx.fillStyle = floater.color;
    ctx.fillText(floater.text, floater.x, floater.y - rise);
  }
  ctx.globalAlpha = 1;
}

// Lantern glow around each keeper + a soft vignette: the dusk mood of the piece.
function drawAtmosphere(ctx, state) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const unit of state.units) {
    if (!unit.alive || unit.side !== 'hero') continue;
    const flicker = 92 + Math.sin(state.time * 7 + unit.bobSeed * 3) * 7;
    const grad = ctx.createRadialGradient(unit.px, unit.py, 6, unit.px, unit.py, flicker);
    grad.addColorStop(0, 'rgba(255,190,90,0.20)');
    grad.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(unit.px - flicker, unit.py - flicker, flicker * 2, flicker * 2);
  }
  ctx.restore();
  const vignette = ctx.createRadialGradient(
    COLS * TILE / 2, ROWS * TILE / 2, ROWS * TILE * 0.42,
    COLS * TILE / 2, ROWS * TILE / 2, COLS * TILE * 0.72,
  );
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(2,8,10,0.42)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, COLS * TILE, ROWS * TILE);
}

export function drawScene(ctx, state) {
  ctx.save();
  if (state.shake > 0) {
    const magnitude = state.shake * 7;
    ctx.translate((Math.random() - 0.5) * magnitude, (Math.random() - 0.5) * magnitude);
  }
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (terrainGlyph(state, x, y) === 'B') drawBell(ctx, state);
      else drawTerrainTile(ctx, state, x, y);
    }
  }
  drawOverlays(ctx, state);
  const sorted = state.units.filter((unit) => unit.alive)
    .sort((a, b) => a.py - b.py);
  for (const unit of sorted) drawUnitFigure(ctx, state, unit);
  for (const unit of sorted) drawUnitHud(ctx, state, unit);
  drawEffects(ctx, state);
  drawAtmosphere(ctx, state);
  ctx.restore();
}
