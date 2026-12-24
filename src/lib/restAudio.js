import { getSoundEnabled } from './gymUtilities.js';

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
