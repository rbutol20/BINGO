let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

/**
 * Plays a gentle Christmas bell chime when a Bingo square photo is captured.
 */
export function playCaptureChime(muted: boolean): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes = [880, 1174.66, 1318.51]; // A5 -> D6 -> E6 warm bell triad

  notes.forEach((freq, idx) => {
    const start = now + idx * 0.075;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.11, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.48);
  });
}

/**
 * Plays a celebratory festive fanfare on 35/35 completion or BINGO! claim.
 */
export function playBingoFanfare(muted: boolean): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  // Festive major arpeggio + joyful chord: C5, E5, G5, C6, E6, G6
  const sequence: Array<{ freq: number; offset: number; duration: number; vol: number }> = [
    { freq: 523.25, offset: 0.0, duration: 0.22, vol: 0.12 },
    { freq: 659.25, offset: 0.11, duration: 0.22, vol: 0.12 },
    { freq: 783.99, offset: 0.22, duration: 0.24, vol: 0.13 },
    { freq: 1046.5, offset: 0.34, duration: 0.55, vol: 0.15 },
    { freq: 1318.51, offset: 0.46, duration: 0.55, vol: 0.12 },
    { freq: 1567.98, offset: 0.56, duration: 0.75, vol: 0.14 },
  ];

  for (const step of sequence) {
    const start = now + step.offset;
    const osc = ctx.createOscillator();
    const harmonic = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(step.freq, start);
    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(step.freq * 2, start);

    const harmonicGain = ctx.createGain();
    harmonicGain.gain.setValueAtTime(0.25, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(step.vol, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + step.duration);

    osc.connect(gain);
    harmonic.connect(harmonicGain);
    harmonicGain.connect(gain);
    gain.connect(ctx.destination);

    osc.start(start);
    harmonic.start(start);
    osc.stop(start + step.duration + 0.05);
    harmonic.stop(start + step.duration + 0.05);
  }
}
