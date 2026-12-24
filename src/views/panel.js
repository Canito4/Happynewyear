import { newId, patch, read, watch, write } from '../firebase.js';
import { CLIP_SECONDS, cutClip, openAudio } from '../clip.js';
import { cleanQuestion } from '../game.js';
import { createGame, loadQuestions } from '../host.js';
import { shrinkPhoto } from '../photo.js';
import { sampleQuestions } from '../sample-questions.js';
import { action, confirmButton, h, shape, toast } from '../ui.js';

export function panelView(root) {
  let questions = [];
  const gameBox = h('div', { className: 'row' });
  const listTitle = h('h2', {}, 'Preguntas');
  const list = h('ol', { className: 'questions' });
  const editor = h('div', { className: 'editor-slot' });
  const samples = h('button', { type: 'button', onclick: action(() => addMany(sampleQuestions)) }, 'Cargar preguntas de prueba');
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: action(async () => {
    const [picked] = file.files;
    if (!picked) return;
    try {
      let parsed;
      try { parsed = JSON.parse(await picked.text()); } catch { throw new Error('Ese archivo no es un quiz válido.'); }
      if (!Array.isArray(parsed)) throw new Error('Ese archivo no es un quiz válido.');
      await addMany(parsed);
    } finally {
      file.value = '';
    }
  }) });

  root.append(
    h('header', { className: 'panel-head' }, h('h1', {}, 'Panel del quiz'), gameBox),
    h('section', {},
      h('div', { className: 'row between' }, listTitle, h('button', { type: 'button', className: 'primary', onclick: () => edit() }, 'Añadir pregunta')),
      editor, list,
      h('div', { className: 'row' }, samples,
        h('button', { type: 'button', className: 'quiet', onclick: () => file.click() }, 'Importar archivo'),
        h('button', { type: 'button', className: 'quiet', onclick: action(download) }, 'Descargar copia'), file)),
  );

  const start = async () => { await createGame(); location.hash = '#/pantalla'; };
  const stopCurrent = watch('current', (code) => {
    gameBox.replaceChildren(...(code
      ? [h('a', { className: 'button primary', href: '#/pantalla' }, `Abrir partida ${code}`),
        confirmButton('Nueva partida', 'Se borra la actual. ¿Seguro?', start)]
      : [h('button', { type: 'button', className: 'primary', onclick: action(start) }, 'Nueva partida')]));
  });

  const stopQuestions = watch('quiz/questions', async () => {
    questions = await loadQuestions();
    listTitle.textContent = questions.length === 1 ? '1 pregunta' : `${questions.length} preguntas`;
    samples.hidden = questions.length > 0;
    list.replaceChildren(...questions.map(item));
  });

  function item(q, i) {
    const move = (to) => action(() => patch({
      [`quiz/questions/${q.id}/order`]: questions[to].order,
      [`quiz/questions/${questions[to].id}/order`]: q.order,
    }));
    return h('li', {},
      h('div', { className: 'q-summary' },
        h('b', {}, q.text),
        h('small', {}, `Correcta: ${q.options[q.correct]} · ${q.time} s${q.hasPhoto ? ' · con foto' : ''}${q.music === 'propia' ? ' · audio propio' : q.music === 'ninguna' ? ' · sin música' : ''}`)),
      h('div', { className: 'row' },
        h('button', { type: 'button', className: 'quiet', disabled: i === 0, ariaLabel: `Subir: ${q.text}`, onclick: move(i - 1) }, '↑'),
        h('button', { type: 'button', className: 'quiet', disabled: i === questions.length - 1, ariaLabel: `Bajar: ${q.text}`, onclick: move(i + 1) }, '↓'),
        h('button', { type: 'button', className: 'quiet', onclick: action(() => edit(q)) }, 'Editar'),
        confirmButton('Borrar', '¿Borrar?', () => patch({ [`quiz/questions/${q.id}`]: null, [`quiz/photos/${q.id}`]: null, [`quiz/audio/${q.id}`]: null }))));
  }

  const nextOrder = () => Math.max(0, ...questions.map((q) => q.order)) + 1;

  async function addMany(raw) {
    const changes = {};
    const files = [];
    raw.forEach((r, i) => {
      let q;
      try { q = cleanQuestion(r); } catch (e) { throw new Error(`Pregunta ${i + 1}: ${e.message}`); }
      const photo = typeof r.photo === 'string' && r.photo.startsWith('data:image/') ? r.photo : null;
      const audio = typeof r.audio === 'string' && r.audio.startsWith('data:audio/') ? r.audio : null;
      if (q.music === 'propia' && !audio) q.music = 'fondo';
      const id = newId();
      changes[`quiz/questions/${id}`] = { ...q, order: nextOrder() + i, hasPhoto: Boolean(photo) };
      if (photo) files.push([`quiz/photos/${id}`, photo]);
      if (audio && q.music === 'propia') files.push([`quiz/audio/${id}`, audio]);
    });
    // De uno en uno: Firebase limita el tamaño de cada escritura.
    for (const [path, data] of files) await write(path, data);
    await patch(changes);
    toast(`${raw.length} preguntas añadidas.`);
  }

  async function download() {
    const photos = (await read('quiz/photos')) || {};
    const clips = (await read('quiz/audio')) || {};
    const copy = questions.map(({ id, order, hasPhoto, ...q }) => ({ ...q, ...(photos[id] && { photo: photos[id] }), ...(clips[id] && { audio: clips[id] }) }));
    const link = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(copy, null, 2)], { type: 'application/json' })), download: 'quiz-copia.json' });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  async function edit(q) {
    let photo = q?.hasPhoto ? await read(`quiz/photos/${q.id}`) : null;
    const text = h('textarea', { id: 'q-text', rows: 2, maxLength: 160, required: true, value: q?.text || '' });
    const options = [0, 1, 2, 3].map((i) => h('input', { maxLength: 60, value: q?.options[i] || '', ariaLabel: `Respuesta ${i + 1}`, placeholder: i > 1 ? 'Opcional' : '' }));
    const radios = [0, 1, 2, 3].map((i) => h('input', { type: 'radio', name: 'correct', checked: q ? q.correct === i : false, ariaLabel: `La respuesta ${i + 1} es la correcta` }));
    const time = h('select', { id: 'q-time' }, [10, 15, 20, 30, 45, 60].map((s) => h('option', { value: s, selected: s === (q?.time || 20) }, `${s} segundos`)));
    if (q && ![...time.options].some((o) => Number(o.value) === q.time)) time.append(h('option', { value: q.time, selected: true }, `${q.time} segundos`));
    const note = h('textarea', { id: 'q-note', rows: 2, maxLength: 200, value: q?.note || '' });
    const preview = h('div', { className: 'preview' });
    const picker = h('input', { type: 'file', id: 'q-photo', accept: 'image/*', onchange: action(async () => {
      const [picked] = picker.files;
      if (!picked) return;
      picker.value = '';
      photo = await shrinkPhoto(picked);
      showPhoto();
    }) });
    const showPhoto = () => preview.replaceChildren(...(photo
      ? [h('img', { src: photo, alt: 'Foto elegida' }), h('button', { type: 'button', className: 'quiet', onclick: () => { photo = null; showPhoto(); } }, 'Quitar foto')]
      : []));
    showPhoto();

    let clip = q?.music === 'propia' ? await read(`quiz/audio/${q.id}`) : null;
    let song = null; // el archivo entero, mientras se elige el trozo
    const music = h('select', { id: 'q-music', onchange: () => showMusic() }, [['fondo', 'Música de fondo'], ['propia', 'Un audio mío'], ['ninguna', 'Sin música']]
      .map(([value, label]) => h('option', { value, selected: value === (q?.music || 'fondo') }, label)));
    const player = h('audio', { controls: true, preload: 'metadata' });
    const from = h('input', { type: 'number', id: 'q-from', min: 0, step: 1, value: 0, inputMode: 'numeric', onchange: action(() => cut()) });
    const fromRow = h('div', { className: 'stack' }, h('label', { htmlFor: 'q-from' }, 'Empezar en el segundo'), from);
    const songPicker = h('input', { type: 'file', id: 'q-audio', accept: 'audio/*,.mp3,.m4a,.wav,.ogg,.opus', onchange: action(async () => {
      const [picked] = songPicker.files;
      if (!picked) return;
      song = await openAudio(picked);
      from.value = 0;
      await cut();
    }) });
    const cut = async () => { clip = await cutClip(song, from.value); showMusic(); };
    const ownAudio = h('div', { className: 'stack' },
      h('label', { htmlFor: 'q-audio' }, 'Archivo de audio'), songPicker,
      h('small', {}, `Suena un trozo de hasta ${CLIP_SECONDS} segundos, en bucle, solo en la pantalla grande.`), fromRow, player);
    const showMusic = () => {
      ownAudio.hidden = music.value !== 'propia';
      if (ownAudio.hidden) player.pause();
      fromRow.hidden = !song;
      player.hidden = !clip;
      if (clip && player.src !== clip) player.src = clip;
    };
    showMusic();
    const save = h('button', { className: 'primary' }, 'Guardar pregunta');
    const close = () => editor.replaceChildren();

    editor.replaceChildren(h('form', { className: 'card editor', onsubmit: action(async () => {
      const clean = cleanQuestion({
        text: text.value, options: options.map((o) => o.value), correct: radios.findIndex((r) => r.checked), time: time.value, note: note.value, music: music.value,
      });
      if (clean.music === 'propia' && !clip) throw new Error('Elige un archivo de audio o cambia la música.');
      const id = q?.id || newId();
      const order = questions.find((other) => other.id === id)?.order ?? nextOrder();
      save.textContent = 'Guardando…';
      try {
        await patch({
          [`quiz/questions/${id}`]: { ...clean, order, hasPhoto: Boolean(photo) },
          [`quiz/photos/${id}`]: photo,
          [`quiz/audio/${id}`]: clean.music === 'propia' ? clip : null,
        });
      } finally {
        save.textContent = 'Guardar pregunta';
      }
      close();
      toast('Pregunta guardada.');
    }) },
    h('h2', {}, q ? 'Editar pregunta' : 'Nueva pregunta'),
    h('label', { htmlFor: 'q-text' }, 'Pregunta'), text,
    h('label', { htmlFor: 'q-photo' }, 'Foto (opcional)'), picker, preview,
    h('fieldset', {}, h('legend', {}, 'Respuestas. Marca la correcta.'),
      options.map((o, i) => h('div', { className: `option-row c${i}` }, shape(i), o, radios[i]))),
    h('label', { htmlFor: 'q-time' }, 'Tiempo para responder'), time,
    h('label', { htmlFor: 'q-note' }, 'Anécdota al descubrir la respuesta (opcional)'), note,
    h('label', { htmlFor: 'q-music' }, 'Música mientras responden'), music, ownAudio,
    h('div', { className: 'row' }, save, h('button', { type: 'button', className: 'quiet', onclick: close }, 'Cancelar'))));
    editor.scrollIntoView({ block: 'start' });
    text.focus({ preventScroll: true });
  }

  return () => { stopCurrent(); stopQuestions(); };
}
