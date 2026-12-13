// input.js — translates raw mouse and keyboard events into tile/key intentions.
// main.js decides what a click or a key means; this file only knows geometry and key names.

import { COLS, ROWS, TILE } from './data.js';

export function tileFromEvent(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  const x = Math.floor(((event.clientX - rect.left) * scaleX) / TILE);
  const y = Math.floor(((event.clientY - rect.top) * scaleY) / TILE);
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
  return { x, y };
}

// handlers: { onTileHover(tile), onTileClick(tile), onKey(action), onAnyGesture() }
export function attachInput(canvas, handlers) {
  canvas.addEventListener('mousemove', (event) => {
    const tile = tileFromEvent(canvas, event);
    if (tile) handlers.onTileHover(tile);
  });
  canvas.addEventListener('mouseleave', () => handlers.onTileHover(null));
  canvas.addEventListener('click', (event) => {
    handlers.onAnyGesture();
    const tile = tileFromEvent(canvas, event);
    if (tile) handlers.onTileClick(tile);
  });
  canvas.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    handlers.onKey('cancel');
  });

  const keyMap = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Enter: 'confirm', Space: 'confirm',
    Escape: 'cancel',
    KeyE: 'endTurn', KeyQ: 'ability', KeyU: 'undo',
    Tab: 'inspect', KeyH: 'help', KeyM: 'sound', KeyR: 'restart', KeyF: 'speed',
  };
  window.addEventListener('keydown', (event) => {
    const action = keyMap[event.code];
    if (!action) return;
    if (action === 'inspect' || action === 'confirm') event.preventDefault();
    handlers.onAnyGesture();
    handlers.onKey(action);
  });
  window.addEventListener('pointerdown', () => handlers.onAnyGesture(), { passive: true });
}
