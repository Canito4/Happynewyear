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

let scene; // salida de los efectos de la entradilla, para poder cortarlos al saltarla

/** Nota de la entradilla que va de `from` a `to` hercios. */
function slide(type, from, to, start, length, volume, cutoff = 20000) {
  const at = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length);
  filter.frequency.value = cutoff;
  gain.gain.setValueAtTime(0.001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.02);
  gain.gain.setValueAtTime(volume, at + length * 0.6);
  gain.gain.exponentialRampToValueAtTime(0.001, at + length);
  osc.connect(filter).connect(gain).connect(scene);
  osc.start(at);
  osc.stop(at + length);
}

/** Golpe de ruido filtrado: caja, obturador, aguja del tocadiscos… */
function noise(from, to, start, length, volume, q = 1) {
  const at = ctx.currentTime + start;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  buffer.getChannelData(0).forEach((_, i, samples) => { samples[i] = Math.random() * 2 - 1; });
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.Q.value = q;
  filter.frequency.setValueAtTime(from, at);
  filter.frequency.exponentialRampToValueAtTime(to, at + length);
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + length);
  source.connect(filter).connect(gain).connect(scene);
  source.start(at);
}

const brass = (freqs, start, length, volume = 0.09) => freqs.forEach((f) => slide('sawtooth', f, f, start, length, volume, 1800));
const boom = (start, volume = 0.5) => { slide('sine', 150, 38, start, 0.55, volume); noise(900, 120, start, 0.2, volume * 0.6); };
const shutter = (start) => { noise(5000, 3500, start, 0.05, 0.5); noise(3000, 2200, start + 0.09, 0.06, 0.4); };

const scenes = {
  // Presentación solemne, redoble, y golpe con fanfarria cuando cae el nombre a los 3 segundos.
  opening() {
    boom(0, 0.3);
    brass([131, 196], 0.6, 1.9, 0.08);
    for (let t = 2; t < 2.95; t += 0.055) noise(1900, 1500, t, 0.07, 0.1 + (t - 2) * 0.35);
    boom(3, 0.5);
    brass([262, 330, 392, 523], 3, 0.5, 0.075);
    [784, 1047, 1319].forEach((f, i) => slide('triangle', f, f, 3.7 + i * 0.09, 0.4, 0.14)); // aparece el emblema
    brass([349, 440, 523], 4.1, 0.3, 0.075);
    brass([392, 494, 587], 4.5, 0.3, 0.075);
    brass([262, 330, 392, 523, 659], 4.9, 2.4, 0.07);
  },
  // La aguja raya el disco, silencio incómodo y campanazo de sospecha.
  doubt() {
    noise(700, 4200, 0, 0.16, 0.7, 4);
    noise(4200, 350, 0.17, 0.32, 0.7, 4);
    boom(1.8);
    brass([139, 147, 208], 1.8, 1.9, 0.1);
  },
  // Redoble que va a más.
  drumroll() {
    for (let t = 0; t < 2.8; t += 0.055) noise(1900, 1500, t, 0.07, 0.15 + t * 0.25);
  },
  // Foto lanzada sobre la mesa y, al acercarse a la cara, golpe dramático.
  slam() {
    shutter(0);
    boom(0.05);
    noise(500, 3000, 1.1, 0.2, 0.2);
    boom(1.3);
    brass([147, 175, 208], 1.3, 0.9, 0.09);
  },
  // Lo mismo, pero acaba en trombón triste.
  finale() {
    shutter(0);
    boom(0.05);
    [[233, 233], [220, 220], [208, 208]].forEach(([from, to], i) => slide('sawtooth', from, to, 1.3 + i * 0.45, 0.42, 0.22, 1100));
    slide('sawtooth', 196, 139, 2.65, 1.5, 0.24, 1000);
  },
  // Carrerilla hacia arriba y acorde de fiesta.
  go() {
    [262, 330, 392, 523, 659].forEach((f, i) => brass([f, f * 1.5], i * 0.13, 0.16));
    boom(0.75);
    brass([262, 392, 523, 659, 784], 0.75, 0.35, 0.08);
    brass([349, 440, 523, 698], 1.15, 0.3, 0.08);
    brass([392, 523, 659, 784, 1047], 1.5, 1.7, 0.08);
    boom(1.5, 0.4);
    noise(7000, 5000, 1.5, 1.4, 0.18);
  },
};

/** Sonido de una escena de la entradilla. Corta el de la anterior. */
export function playScene(name) {
  hushScene();
  if (muted || !scenes[name]) return;
  try {
    if (audio().state !== 'running') return; // sin un toque previo no puede sonar, y luego saldría todo junto
    scene = ctx.createGain();
    scene.connect(master);
    scenes[name]();
  } catch { /* sin audio la entradilla sigue igual */ }
}

export function hushScene() {
  scene?.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
  scene = undefined;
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
