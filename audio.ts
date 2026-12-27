let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

export function isMuted(): boolean {
  try {
    return localStorage.getItem('knowsball_muted') === '1';
  } catch {
    return false;
  }
}

export function setMuted(muted: boolean): void {
  try {
    localStorage.setItem('knowsball_muted', muted ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

function tone(freq: number, duration: number, type: OscillatorType, gainVal: number, delay = 0) {
  if (isMuted()) return;
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playRevealSound(rank: number): void {
  const boost = Math.max(0, 10 - rank) * 18;
  tone(440 + boost, 0.14, 'triangle', 0.09, 0);
  tone(554.37 + boost, 0.22, 'triangle', 0.08, 0.08);
}

export function playStrikeSound(): void {
  tone(175, 0.2, 'sawtooth', 0.06, 0);
  tone(132, 0.26, 'sawtooth', 0.05, 0.09);
}

export function playWinFanfare(): void {
  tone(523.25, 0.16, 'triangle', 0.09, 0);
  tone(659.25, 0.16, 'triangle', 0.09, 0.1);
  tone(783.99, 0.34, 'triangle', 0.1, 0.2);
}

export function playTickSound(): void {
  tone(820, 0.05, 'sine', 0.035, 0);
}
