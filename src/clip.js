export const CLIP_SECONDS = 30;
const RATE = 24000; // mono a 24 kHz: 30 segundos ocupan unos 2 MB en la base de datos

/** Abre una canción o nota de voz para poder recortarla. */
export async function openAudio(file) {
  const bytes = await file.arrayBuffer();
  const context = new OfflineAudioContext(1, 1, RATE);
  try {
    return await context.decodeAudioData(bytes.slice(0)); // copia: el navegador vacía la que recibe
  } catch {
    try {
      return await openVoiceNote(context, new Uint8Array(bytes));
    } catch {
      throw new Error('No puedo abrir ese archivo. Prueba con una canción en MP3 o M4A, o con una nota de voz.');
    }
  }
}

/** Notas de voz de WhatsApp (Ogg Opus), que los iPhone sin actualizar no saben abrir. */
async function openVoiceNote(context, bytes) {
  const { OggOpusDecoder } = await import('ogg-opus-decoder');
  const decoder = new OggOpusDecoder();
  try {
    await decoder.ready;
    const { channelData, samplesDecoded, sampleRate } = await decoder.decodeFile(bytes);
    const buffer = context.createBuffer(channelData.length, samplesDecoded, sampleRate);
    channelData.forEach((samples, i) => buffer.copyToChannel(samples, i));
    return buffer;
  } finally {
    decoder.free();
  }
}

/** Recorta hasta 30 segundos desde `start`, iguala el volumen y devuelve un WAV como data URL. */
export async function cutClip(song, start) {
  const from = Math.min(Math.max(Number(start) || 0, 0), Math.max(0, song.duration - 1));
  const seconds = Math.min(CLIP_SECONDS, song.duration - from);
  const off = new OfflineAudioContext(1, Math.ceil(seconds * RATE), RATE);
  const source = off.createBufferSource();
  source.buffer = song;
  source.connect(off.destination);
  source.start(0, from, seconds);
  return toWav((await off.startRendering()).getChannelData(0));
}

function toWav(samples) {
  const peak = samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0) || 1;
  const fade = Math.min(RATE / 5, samples.length / 2);
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const ascii = (at, text) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => {
    const edge = Math.min(1, i / fade, (samples.length - 1 - i) / fade);
    view.setInt16(44 + i * 2, (s / peak) * 0.9 * edge * 32767, true);
  });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(new Blob([view], { type: 'audio/wav' }));
  });
}
