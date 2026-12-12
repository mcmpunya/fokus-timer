let audioContext = null;

function getContext() {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioContext) audioContext = new Ctx();
  if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
  return audioContext;
}

function tone(ctx, { frequency, start, duration, type = "sine", gain = 0.5, detune = 0, destination = null }) {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.value = frequency;
  osc.detune.value = detune;
  const t0 = ctx.currentTime + start;
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(amp).connect(destination || ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

function playBell(ctx, volume) {
  const master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);
  const partials = [
    [523.25, 0.5, 2.4],
    [783.99, 0.25, 1.8],
    [1046.5, 0.16, 1.4],
    [1567.98, 0.08, 1.0],
  ];
  for (const [freq, gain, duration] of partials) {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    const t0 = ctx.currentTime;
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.02);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(amp).connect(master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  }
}

function playChime(ctx, volume) {
  const master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);
  const notes = [659.25, 830.61, 987.77, 1318.51];
  notes.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = freq;
    const t0 = ctx.currentTime + i * 0.16;
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(0.32, t0 + 0.02);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.1);
    osc.connect(amp).connect(master);
    osc.start(t0);
    osc.stop(t0 + 1.15);
  });
}

function playDigital(ctx, volume) {
  const master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.destination);
  const pattern = [
    [880, 0, 0.12],
    [1174.66, 0.16, 0.12],
    [880, 0.32, 0.12],
    [1567.98, 0.48, 0.2],
  ];
  for (const [freq, start, duration] of pattern) {
    tone(ctx, {
      frequency: freq,
      start,
      duration,
      type: "square",
      gain: 0.12,
      destination: master,
    });
  }
}

export function playSound(name, volume = 0.7) {
  const ctx = getContext();
  if (!ctx || name === "none") return;
  const safeVolume = Math.max(0, Math.min(1, Number(volume) || 0));
  if (safeVolume === 0) return;
  if (name === "bell") playBell(ctx, safeVolume);
  else if (name === "chime") playChime(ctx, safeVolume);
  else if (name === "digital") playDigital(ctx, safeVolume);
}

export function unlockAudio() {
  getContext();
}
