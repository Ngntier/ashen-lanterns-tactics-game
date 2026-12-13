// audio.js — every sound is synthesised with WebAudio oscillators and noise buffers.
// No audio files, no network: a bell toll, bow twang, flask pop and victory chime from code.

let ctx = null;
let master = null;
let enabled = true;

export function setSoundEnabled(on) {
  enabled = on;
  if (master) master.gain.value = on ? 0.5 : 0;
}
export function soundEnabled() {
  return enabled;
}

// Browsers require a user gesture before audio; main.js calls this on first click/key.
export function unlockAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return;
  ctx = new AudioCtor();
  master = ctx.createGain();
  master.gain.value = enabled ? 0.5 : 0;
  master.connect(ctx.destination);
}

function tone(freq, duration, type, volume, slideTo, delay) {
  if (!ctx || !enabled) return;
  const start = ctx.currentTime + (delay || 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, start);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), start + duration);
  gain.gain.setValueAtTime(volume || 0.2, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain).connect(master);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function noiseBurst(duration, volume, filterFreq, delay) {
  if (!ctx || !enabled) return;
  const start = ctx.currentTime + (delay || 0);
  const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterFreq || 1200;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume || 0.25, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  source.connect(filter).connect(gain).connect(master);
  source.start(start);
}

// A struck bell: inharmonic partials with long decays — the game's signature sound.
export function bellToll(deep) {
  const base = deep ? 196 : 392;
  tone(base, 1.6, 'sine', 0.32);
  tone(base * 2.02, 1.1, 'sine', 0.16);
  tone(base * 2.74, 0.7, 'sine', 0.1);
  tone(base * 3.76, 0.45, 'sine', 0.06);
  noiseBurst(0.08, 0.08, 3000);
}

export const sfx = {
  select() { tone(660, 0.09, 'triangle', 0.12, 880); },
  cursor() { tone(440, 0.04, 'triangle', 0.05); },
  step() { noiseBurst(0.06, 0.07, 700); },
  denied() { tone(160, 0.16, 'square', 0.08, 110); },
  bow() { tone(900, 0.14, 'sawtooth', 0.07, 240); noiseBurst(0.1, 0.06, 2400); },
  swing() { noiseBurst(0.16, 0.14, 1800); tone(300, 0.12, 'triangle', 0.06, 90); },
  hit() { noiseBurst(0.18, 0.3, 900); tone(140, 0.2, 'sine', 0.3, 60); },
  crit() { noiseBurst(0.25, 0.35, 1400); tone(880, 0.3, 'triangle', 0.2, 1760); bellToll(false); },
  miss() { noiseBurst(0.22, 0.1, 3200); tone(520, 0.18, 'sine', 0.06, 260); },
  death() { tone(320, 0.7, 'sawtooth', 0.1, 40); noiseBurst(0.5, 0.16, 500); },
  heal() { tone(523, 0.35, 'sine', 0.14); tone(659, 0.4, 'sine', 0.14, null, 0.12); tone(784, 0.55, 'sine', 0.14, null, 0.24); },
  bomb() { noiseBurst(0.45, 0.4, 600); tone(90, 0.5, 'sine', 0.4, 35); },
  stun() { bellToll(true); tone(1200, 0.25, 'square', 0.05, 700); },
  dash() { noiseBurst(0.3, 0.12, 2600); tone(500, 0.3, 'sine', 0.08, 1200); },
  enemyPhase() { tone(196, 0.8, 'triangle', 0.16); tone(185, 0.9, 'triangle', 0.16, null, 0.18); },
  playerPhase() { tone(392, 0.4, 'triangle', 0.14); tone(587, 0.55, 'triangle', 0.14, null, 0.14); },
  victory() {
    [392, 523, 659, 784, 1047].forEach((freq, i) => tone(freq, 0.8, 'triangle', 0.18, null, i * 0.16));
    bellToll(false);
  },
  defeat() {
    [330, 294, 262, 196].forEach((freq, i) => tone(freq, 0.9, 'triangle', 0.16, null, i * 0.24));
    bellToll(true);
  },
};
