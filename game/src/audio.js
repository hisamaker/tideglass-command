// Synthesised sound effects with WebAudio: no audio files, no network.
// Every cue is a short oscillator envelope; a mute flag silences all.

let context = null;
let muted = false;

export function setMuted(value) {
  muted = Boolean(value);
  return muted;
}

export function isMuted() {
  return muted;
}

function ensureContext() {
  if (context) return context;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  context = new AudioCtor();
  return context;
}

function tone(freq, start, length, type, volume, slideTo) {
  const ctx = ensureContext();
  if (!ctx || muted) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const at = ctx.currentTime + start;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + length);
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

export function playSelect() { tone(660, 0, 0.08, 'sine', 0.08); }
export function playMove() { tone(330, 0, 0.12, 'triangle', 0.07, 440); }
export function playHit() { tone(180, 0, 0.16, 'square', 0.09, 70); }
export function playCrit() { tone(920, 0, 0.2, 'square', 0.1, 240); }
export function playMiss() { tone(520, 0, 0.14, 'sine', 0.06, 260); }
export function playHeal() { tone(523, 0, 0.16, 'sine', 0.08); tone(784, 0.1, 0.2, 'sine', 0.08); }
export function playAbility() { tone(440, 0, 0.12, 'triangle', 0.09, 880); }
export function playDeath() { tone(240, 0, 0.35, 'sawtooth', 0.07, 50); }
export function playTurn() { tone(392, 0, 0.12, 'triangle', 0.08); tone(587, 0.1, 0.16, 'triangle', 0.08); }
export function playVictory() {
  [523, 659, 784, 1047].forEach((freq, i) => tone(freq, i * 0.14, 0.28, 'triangle', 0.1));
}
export function playDefeat() {
  [392, 330, 262, 196].forEach((freq, i) => tone(freq, i * 0.18, 0.32, 'triangle', 0.09));
}
