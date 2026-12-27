import { getSoundEnabled } from './gymUtilities.js';

export const BELL_SOUND_KEY = 'athix_boxing_bell_sound';

export const BELL_SOUNDS = [
  { id: 'bell', label: 'Brass bell' },
  { id: 'clapper', label: 'Clapper' },
  { id: 'beep', label: 'Soft beep' },
  { id: 'whistle', label: 'Whistle' },
];

export function getBoxingBellSound() {
  try {
    const saved = localStorage.getItem(BELL_SOUND_KEY);
    return BELL_SOUNDS.some((b) => b.id === saved) ? saved : 'bell';
  } catch {
    return 'bell';
  }
}

export function setBoxingBellSound(id) {
  const valid = BELL_SOUNDS.some((b) => b.id === id) ? id : 'bell';
  try {
    localStorage.setItem(BELL_SOUND_KEY, valid);
  } catch {
    // ignore storage errors
  }
  return valid;
}

export function getSharedAudioContext(ref) {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!ref.current) {
    ref.current = new Ctx();
  }
  if (ref.current.state === 'suspended') {
    ref.current.resume().catch(() => {});
  }
  return ref.current;
}

export function playRestCompleteChime(audioCtxRef) {
  if (!getSoundEnabled()) return;
  try {
    const ctx = getSharedAudioContext(audioCtxRef);
    if (!ctx) return;
    const now = ctx.currentTime;
    const freqs = [528, 660];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.22);
    });
  } catch {
    // AudioContext blocked or unsupported
  }
}

export function playTenSecClapper(audioCtxRef) {
  if (!getSoundEnabled()) return;
  try {
    const ctx = getSharedAudioContext(audioCtxRef);
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.16].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(920, now + offset);
      osc.frequency.exponentialRampToValueAtTime(340, now + offset + 0.045);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.18, now + offset + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.09);
    });
  } catch {
    // ignore audio errors
  }
}

export function playBoxingBell(audioCtxRef, style = null) {
  if (!getSoundEnabled()) return;
  const chosen = style || getBoxingBellSound();
  if (chosen === 'beep') {
    playRestCompleteChime(audioCtxRef);
    return;
  }
  if (chosen === 'clapper') {
    playTenSecClapper(audioCtxRef);
    return;
  }
  try {
    const ctx = getSharedAudioContext(audioCtxRef);
    if (!ctx) return;
    const now = ctx.currentTime;

    if (chosen === 'whistle') {
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2650, now);
      lfo.frequency.setValueAtTime(32, now);
      lfoGain.gain.setValueAtTime(140, now);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.11, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      lfo.start(now);
      osc.stop(now + 0.44);
      lfo.stop(now + 0.44);
      return;
    }

    // Classic brass boxing bell: triple strike with metallic overtones
    [0, 0.22, 0.44].forEach((strike) => {
      [780, 1560, 2380].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = i === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, now + strike);
        const peak = i === 0 ? 0.14 : i === 1 ? 0.06 : 0.03;
        gain.gain.setValueAtTime(0.001, now + strike);
        gain.gain.exponentialRampToValueAtTime(peak, now + strike + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.001, now + strike + 0.55);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + strike);
        osc.stop(now + strike + 0.58);
      });
    });
  } catch {
    // ignore audio errors
  }
}
