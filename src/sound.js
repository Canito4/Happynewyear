// Sonidos de la pantalla grande: efectos generados en el navegador y el audio
// (canción o nota de voz) que lleve cada pregunta.
let ctx;
let master;
let muted = localStorage.getItem('muted') === '1';

function audio() {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

/** Los navegadores no dejan sonar nada hasta el primer toque: se llama en cada uno. */
export function wakeAudio() {
  try { audio(); } catch { /* sin audio la partida sigue igual */ }
}

function tone(freq, start, length, type = 'triangle', volume = 0.18) {
  const at = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + length);
  osc.connect(gain).connect(master);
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
  try { audio(); sounds[name](); } catch { /* sin audio la partida sigue igual */ }
}

export const isMuted = () => muted;
export function toggleMuted() {
  muted = !muted;
  localStorage.setItem('muted', muted ? '1' : '0');
  if (master) master.gain.value = muted ? 0 : 1;
  return muted;
}

let current; // { source, gain } de lo que está sonando
let turn = 0;

/** Pone en bucle un audio (data URL) hasta `stopClip`. */
export async function startClip(loading) {
  stopClip();
  const mine = turn;
  try {
    const data = await loading;
    if (!data) return;
    const buffer = await audio().decodeAudioData(await (await fetch(data)).arrayBuffer());
    if (mine !== turn) return; // mientras cargaba ya se pasó a otra cosa
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain).connect(master);
    source.start();
    current = { source, gain };
  } catch (error) { console.error(error); }
}

export function stopClip() {
  turn += 1;
  if (!current) return;
  const { source, gain } = current;
  current = null;
  gain.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
  source.stop(ctx.currentTime + 0.7);
}
