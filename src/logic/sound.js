let audioCtx = null;
let muted = false;

function getCtx() {
  if (muted) return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(freq, duration = 0.1, type = 'triangle', gainPeak = 0.08, endFreq = null) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export const sfx = {
  isMuted: () => muted,
  toggleMute: () => {
    muted = !muted;
    return muted;
  },
  click: () => tone(520, 0.05, 'triangle', 0.045, 420),
  step: () => tone(210, 0.07, 'sine', 0.055, 160),
  hit: () => tone(190, 0.12, 'sawtooth', 0.07, 72),
  heal: () => {
    tone(480, 0.16, 'sine', 0.06, 660);
    setTimeout(() => tone(720, 0.18, 'sine', 0.05, 920), 65);
  },
  buff: () => {
    tone(392, 0.14, 'triangle', 0.055, 494);
    setTimeout(() => tone(587, 0.2, 'triangle', 0.05, 659), 70);
  },
  debuff: () => tone(280, 0.18, 'sawtooth', 0.045, 150),
  coin: () => {
    tone(880, 0.08, 'sine', 0.05);
    setTimeout(() => tone(1175, 0.12, 'sine', 0.045), 55);
  },
  loot: () => {
    tone(660, 0.08, 'triangle', 0.05);
    setTimeout(() => tone(880, 0.1, 'triangle', 0.055), 55);
    setTimeout(() => tone(1046, 0.16, 'sine', 0.05), 115);
  },
  victory: () => {
    tone(392, 0.16, 'triangle', 0.07);
    setTimeout(() => tone(494, 0.16, 'triangle', 0.07), 120);
    setTimeout(() => tone(587, 0.18, 'triangle', 0.07), 240);
    setTimeout(() => tone(784, 0.32, 'triangle', 0.08), 360);
  },
  defeat: () => {
    tone(310, 0.2, 'sawtooth', 0.05, 220);
    setTimeout(() => tone(210, 0.34, 'sawtooth', 0.05, 130), 170);
  },
};
