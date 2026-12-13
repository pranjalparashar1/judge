// A soft two-note chime through Web Audio (no file to load). Only plays while the app is open.
let ctx: AudioContext | null = null;

export function unlockAudio() {
  // iOS only lets audio start after a tap; call this from a tap handler once.
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
}

export function chime() {
  if (!ctx) return;
  const t = ctx.currentTime;
  for (const [i, f] of [659.25, 987.77].entries()) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t + i * 0.18);
    g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.18 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 1.2);
    o.connect(g).connect(ctx.destination);
    o.start(t + i * 0.18);
    o.stop(t + i * 0.18 + 1.3);
  }
}
