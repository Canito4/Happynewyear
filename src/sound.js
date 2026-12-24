// Sonidos generados en el navegador, sin archivos de audio.
let ctx;
let muted = localStorage.getItem('muted') === '1';

function tone(freq, start, length, type = 'triangle', volume = 0.18) {
  const at = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + length);
}

const sounds = {
  tick: () => tone(880, 0, 0.09, 'square', 0.05),
  open: () => { tone(523, 0, 0.15); tone(784, 0.12, 0.3); },
  reveal: () => [523, 659, 784].forEach((f, i) => tone(f, i * 0.09, 0.45)),
  final: () => [523, 523, 523, 698, 880, 784, 880, 1047].forEach((f, i) => tone(f, i * 0.16, 0.5)),
};

export function play(name) {
  if (muted) return;
  try {
    ctx ||= new AudioContext();
    if (ctx.state === 'suspended') ctx.resume();
    sounds[name]();
  } catch { /* sin audio la partida sigue igual */ }
}

export const isMuted = () => muted;
export function toggleMuted() {
  muted = !muted;
  localStorage.setItem('muted', muted ? '1' : '0');
  return muted;
}
