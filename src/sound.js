// Sonidos y música de la pantalla grande. La música de fondo se genera aquí mismo:
// es original, así que no hay archivos ni derechos de autor de por medio.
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

function tone(ac, out, freq, at, length, type = 'triangle', volume = 0.18) {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + length);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + length);
}

const now = (freq, start, length, type, volume) => tone(ctx, master, freq, ctx.currentTime + start, length, type, volume);
const sounds = {
  tick: () => now(880, 0, 0.09, 'square', 0.05),
  open: () => { now(523, 0, 0.15); now(784, 0.12, 0.3); },
  reveal: () => [523, 659, 784].forEach((f, i) => now(f, i * 0.09, 0.45)),
  final: () => [523, 523, 523, 698, 880, 784, 880, 1047].forEach((f, i) => now(f, i * 0.16, 0.5)),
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

// --- Música ---

const note = (semitones) => 220 * 2 ** (semitones / 12); // 0 = la

/** Ocho compases en bucle: bajo, arpegio y percusión suave. */
function composeLoop() {
  const beat = 60 / 124;
  const chords = [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5], [0, 3, 7], [-4, 0, 3], [5, 8, 12], [7, 11, 14]];
  const pattern = [0, 1, 2, 1, 0, 2, 1, 2];
  const off = new OfflineAudioContext(1, Math.round(chords.length * 4 * beat * 44100), 44100);
  const hiss = off.createBuffer(1, 2205, 44100);
  const samples = hiss.getChannelData(0);
  for (let i = 0; i < samples.length; i += 1) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** 4;
  chords.forEach((chord, bar) => {
    const start = bar * 4 * beat;
    [0, 1.5, 2, 3.5].forEach((b) => tone(off, off.destination, note(chord[0] - 12), start + b * beat, 0.32, 'triangle', 0.4));
    pattern.forEach((n, i) => tone(off, off.destination, note(chord[n] + 12), start + (i * beat) / 2, 0.24, 'square', 0.055));
    [0.5, 1.5, 2.5, 3.5].forEach((b) => {
      const hat = off.createBufferSource();
      const gain = off.createGain();
      hat.buffer = hiss;
      gain.gain.value = 0.12;
      hat.connect(gain).connect(off.destination);
      hat.start(start + b * beat);
    });
  });
  return off.startRendering();
}

let loop;
let current; // { source, gain } de lo que está sonando
let turn = 0;

/**
 * Pone música en bucle hasta `stopMusic`. `loadClip` devuelve el audio propio de
 * la pregunta (data URL); sin él, o si no se puede abrir, suena la de fondo.
 */
export async function startMusic({ loadClip, variation = 0 } = {}) {
  stopMusic();
  const mine = turn;
  try {
    const ac = audio();
    let clip = null;
    if (loadClip) {
      try {
        const data = await loadClip();
        if (data) clip = await ac.decodeAudioData(await (await fetch(data)).arrayBuffer());
      } catch (error) { console.error(error); }
    }
    const buffer = clip || await (loop ||= composeLoop());
    if (mine !== turn) return; // mientras cargaba ya se pasó a otra cosa
    const source = ac.createBufferSource();
    const gain = ac.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = clip ? 1 : [1, 1.06, 0.94, 1.12][variation % 4];
    gain.gain.value = clip ? 0.9 : 0.4;
    source.connect(gain).connect(master);
    source.start();
    current = { source, gain };
  } catch (error) { console.error(error); }
}

export function stopMusic() {
  turn += 1;
  if (!current) return;
  const { source, gain } = current;
  current = null;
  gain.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
  source.stop(ctx.currentTime + 0.7);
}
