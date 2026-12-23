// sound.js — every noise in Lay the Road is synthesized with WebAudio:
// the little engine that never stops, the thunk of a road tile landing,
// drift squeals, coin chimes, item jingles and the finish-line fanfare.
// No audio files, no network.

let audioCtx = null;
let masterGain = null;
let engineOsc = null;
let engineGain = null;
let muted = false;

export function initSound() {
  if (audioCtx) return;
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = muted ? 0 : 0.5;
    masterGain.connect(audioCtx.destination);
  } catch { audioCtx = null; }
}

export function toggleMute() {
  muted = !muted;
  if (masterGain) masterGain.gain.value = muted ? 0 : 0.5;
  return muted;
}
export const isMuted = () => muted;

function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain).connect(masterGain);
  osc.start(t0); osc.stop(t0 + dur + 0.02);
}

function noiseBurst(dur, vol = 0.15, lowpass = 1200, delay = 0) {
  if (!audioCtx) return;
  const t0 = audioCtx.currentTime + delay;
  const len = Math.max(1, Math.floor(audioCtx.sampleRate * dur));
  const buffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = audioCtx.createBufferSource();
  src.buffer = buffer;
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = lowpass;
  const gain = audioCtx.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(masterGain);
  src.start(t0);
}

// The player's engine: a puttering saw whose pitch follows road speed.
export function setEngine(speedRatio, racing) {
  if (!audioCtx) return;
  if (!engineOsc) {
    engineOsc = audioCtx.createOscillator();
    engineOsc.type = 'sawtooth';
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 900;
    engineGain = audioCtx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter).connect(engineGain).connect(masterGain);
    engineOsc.start();
  }
  const t = audioCtx.currentTime;
  engineOsc.frequency.setTargetAtTime(70 + speedRatio * 190, t, 0.08);
  engineGain.gain.setTargetAtTime(racing ? 0.045 : 0, t, 0.12);
}

export function playEvent(type, opt = 0) {
  if (!audioCtx) return;
  switch (type) {
    case 'place': noiseBurst(0.12, 0.25, 500); tone(140, 0.14, 'triangle', 0.25, 70); break;
    case 'place-pad': noiseBurst(0.1, 0.2, 700); tone(220, 0.12, 'triangle', 0.2, 120); break;
    case 'rotate': tone(660, 0.06, 'square', 0.08, 880); break;
    case 'reject': tone(160, 0.14, 'square', 0.1, 110); break;
    case 'coin': tone(1320, 0.09, 'sine', 0.16); tone(1760, 0.14, 'sine', 0.14, null, 0.06); break;
    case 'item-get': [523, 659, 784].forEach((f, i) => tone(f, 0.12, 'triangle', 0.18, null, i * 0.07)); break;
    case 'item-use': tone(440, 0.18, 'triangle', 0.2, 880); break;
    case 'boost': noiseBurst(0.4, 0.16, 2400); tone(300, 0.4, 'sawtooth', 0.1, 900); break;
    case 'drift': noiseBurst(0.35, 0.13, 3200); tone(980, 0.3, 'sine', 0.07, 1400); break;
    case 'launch': tone(240, 0.45, 'sine', 0.2, 960); break;
    case 'clean': tone(784, 0.12, 'triangle', 0.16); tone(1046, 0.16, 'triangle', 0.14, null, 0.08); break;
    case 'rough': noiseBurst(0.25, 0.2, 600); break;
    case 'wobble': tone(320, 0.3, 'square', 0.1, 180); break;
    case 'offroad': noiseBurst(0.5, 0.22, 420); tone(110, 0.4, 'triangle', 0.18, 70); break;
    case 'spin': tone(900, 0.55, 'sine', 0.16, 220); break;
    case 'shield-pop': tone(1180, 0.2, 'sine', 0.18, 500); noiseBurst(0.15, 0.12, 3000); break;
    case 'lap': [659, 784, 1046].forEach((f, i) => tone(f, 0.14, 'triangle', 0.18, null, i * 0.09)); break;
    case 'count': tone(440, 0.16, 'square', 0.14); break;
    case 'go': tone(880, 0.4, 'square', 0.16); break;
    case 'finish': [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.32, 'triangle', 0.2, null, i * 0.13)); break;
    case 'roadmaster': {
      // pitch climbs with the multiplier rung (opt = mult 2..5)
      const base = 620 + Math.max(0, opt - 2) * 160;
      tone(base, 0.14, 'triangle', 0.2, base * 1.5);
      tone(base * 1.5, 0.18, 'sine', 0.16, null, 0.07);
      break;
    }
    case 'roadmaster-break': tone(420, 0.3, 'square', 0.1, 160); break;
    case 'click': tone(700, 0.05, 'square', 0.07); break;
    default: break;
  }
}
