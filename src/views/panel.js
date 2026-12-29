import { newId, patch, read, watch, write } from '../firebase.js';
import { CLIP_SECONDS, cutClip, openAudio } from '../clip.js';
import { cleanQuestion, dealQuestions, readQuizFile, sameText } from '../game.js';
import { createGame, loadQuestions, loadSets } from '../host.js';
import { shrinkPhoto } from '../photo.js';
import { sampleQuestions } from '../sample-questions.js';
import { action, confirmButton, h, shape, toast } from '../ui.js';

export function panelView(root) {
  let questions = [];
  let sets = [];
  let current = null;
  const unfolded = new Set(); // partidas con la lista de preguntas a la vista
  const gameBox = h('div', { className: 'row' });
  const list = h('div', { className: 'sets' });
  const editor = h('div', { className: 'editor-slot' });
  const samples = h('button', { type: 'button', onclick: action(() => addQuiz({ sets: [{ name: 'Partida de prueba', questions: sampleQuestions }], loose: [] })) }, 'Cargar preguntas de prueba');
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: action(async () => {
    const [picked] = file.files;
    if (!picked) return;
    try {
      let parsed;
      try { parsed = JSON.parse(await picked.text()); } catch { throw new Error('Ese archivo no es un quiz válido.'); }
      await addQuiz(readQuizFile(parsed));
    } finally {
      file.value = '';
    }
  }) });

  root.append(
    h('header', { className: 'panel-head' }, h('h1', {}, 'Panel del quiz'), gameBox),
    h('section', {},
      h('div', { className: 'row between' }, h('h2', {}, 'Partidas preparadas'), h('div', { className: 'row' },
          h('button', { type: 'button', onclick: () => createSet() }, 'Nueva partida'),
          h('button', { type: 'button', className: 'primary', onclick: () => edit() }, 'Añadir pregunta'))),
      editor, list,
      h('div', { className: 'row' }, samples,
        h('button', { type: 'button', className: 'quiet', onclick: () => file.click() }, 'Importar archivo'),
        h('button', { type: 'button', className: 'quiet', onclick: action(download) }, 'Descargar copia'), file)),
  );

  const inSet = (id) => questions.filter((q) => q.set === id);
  const looseOnes = () => questions.filter((q) => !sets.some((set) => set.id === q.set));
  const countLabel = (n) => (n === 1 ? '1 pregunta' : `${n} preguntas`);

  function render() {
    const loose = looseOnes();
    samples.hidden = questions.length > 0;
    list.replaceChildren(...sets.map((set) => {
      const own = inSet(set.id);
      const play = async () => { await createGame(set.id); location.hash = '#/pantalla'; };
      return block(set.id, set.name, own, [
        current && own.length
          ? confirmButton('Jugar', 'Se cierra la partida abierta. ¿Seguro?', play, 'primary')
          : h('button', { type: 'button', className: 'primary', disabled: !own.length, onclick: action(play) }, 'Jugar'),
        h('button', { type: 'button', className: 'quiet', ariaLabel: `Añadir pregunta a ${set.name}`, onclick: () => edit(null, set.id) }, 'Añadir pregunta'),
        confirmButton('Deshacer', 'Sus preguntas quedan sueltas. ¿Seguro?', () => patch({
          [`quiz/sets/${set.id}`]: null,
          ...Object.fromEntries(own.map((q) => [`quiz/questions/${q.id}/set`, null])),
        })),
      ]);
    }), ...(loose.length ? [block('loose', 'Preguntas sueltas', loose, [
      h('button', { type: 'button', className: 'primary', onclick: action(deal) }, 'Repartir en partidas'),
      confirmButton('Borrar sueltas', `¿Borrar ${countLabel(loose.length)}?`, () => patch(Object.assign({}, ...loose.map(removal)))),
    ])] : []));
  }

  function block(id, name, own, buttons) {
    return h('section', { className: 'set', ariaLabel: name },
      h('div', { className: 'row between' },
        h('div', { className: 'q-summary' }, h('h3', {}, name), h('small', {}, countLabel(own.length))),
        h('div', { className: 'row' }, buttons)),
      own.length > 0 && h('details', { open: unfolded.has(id), ontoggle: (e) => { unfolded[e.target.open ? 'add' : 'delete'](id); } },
        h('summary', {}, 'Ver preguntas'),
        h('ol', { className: 'questions' }, own.map(item))));
  }

  /** Pide un nombre y crea una partida vacía, lista para llenarla de preguntas. */
  function createSet() {
    const suggested = newSet(0).name;
    const name = h('input', { id: 'set-name', placeholder: suggested });
    editor.replaceChildren(h('form', { className: 'card editor', onsubmit: action(async () => {
      const chosen = name.value.trim() || suggested;
      if (sets.some((set) => set.name.toLowerCase() === chosen.toLowerCase())) throw new Error(`Ya hay una partida que se llama «${chosen}».`);
      await patch({ [`quiz/sets/${newId()}`]: newSet(0, chosen) });
      editor.replaceChildren();
      toast(`«${chosen}» creada. Ya puedes añadirle preguntas.`);
    }) },
    h('h2', {}, 'Nueva partida'),
    h('label', { htmlFor: 'set-name' }, 'Nombre'), name,
    h('div', { className: 'row' }, h('button', { className: 'primary' }, 'Crear partida'), h('button', { type: 'button', className: 'quiet', onclick: () => editor.replaceChildren() }, 'Cancelar'))));
    editor.firstChild.scrollIntoView({ block: 'nearest' });
    name.focus();
  }

  /** Mezcla las preguntas sueltas y crea con ellas las partidas que hagan falta. */
  async function deal() {
    const groups = dealQuestions(looseOnes());
    const changes = {};
    let order = nextOrder();
    groups.forEach((group, i) => {
      const id = newId();
      changes[`quiz/sets/${id}`] = newSet(i);
      for (const q of group) {
        changes[`quiz/questions/${q.id}/set`] = id;
        changes[`quiz/questions/${q.id}/order`] = order++;
      }
    });
    await patch(changes);
    toast(groups.length === 1 ? 'Partida preparada.' : `${groups.length} partidas preparadas.`);
  }

  const last = (numbers) => Math.max(0, ...numbers);
  const nextOrder = () => last(questions.map((q) => q.order)) + 1;
  const newSet = (i, name) => ({
    name: name || `Partida ${last(sets.map((set) => Number(/^Partida (\d+)$/.exec(set.name)?.[1]) || 0)) + 1 + i}`,
    order: last(sets.map((set) => set.order)) + 1 + i,
  });
  const removal = (q) => ({ [`quiz/questions/${q.id}`]: null, [`quiz/photos/${q.id}`]: null, [`quiz/answerPhotos/${q.id}`]: null, [`quiz/audio/${q.id}`]: null });

  function item(q, i, own) {
    const move = (to) => action(() => patch({
      [`quiz/questions/${q.id}/order`]: own[to].order,
      [`quiz/questions/${own[to].id}/order`]: q.order,
    }));
    return h('li', {},
      h('div', { className: 'q-summary' },
        h('b', {}, q.text),
        h('small', {}, `Correcta: ${q.options[q.correct]} · ${q.time} s${q.hasPhoto ? ' · con foto' : ''}${q.hasAnswerPhoto ? ' · con foto de respuesta' : ''}${q.hasAudio ? ' · con audio' : ''}`)),
      h('div', { className: 'row' },
        h('button', { type: 'button', className: 'quiet', disabled: i === 0, ariaLabel: `Subir: ${q.text}`, onclick: move(i - 1) }, '↑'),
        h('button', { type: 'button', className: 'quiet', disabled: i === own.length - 1, ariaLabel: `Bajar: ${q.text}`, onclick: move(i + 1) }, '↓'),
        h('button', { type: 'button', className: 'quiet', onclick: action(() => edit(q)) }, 'Editar'),
        confirmButton('Borrar', '¿Borrar?', () => patch(removal(q)))));
  }

  async function addQuiz({ sets: added, loose }) {
    const changes = {};
    const files = [];
    let order = nextOrder();
    const add = (raw, set) => {
      const { photo, answerPhoto, audio, ...q } = raw;
      const id = newId();
      const isData = (value, kind) => typeof value === 'string' && value.startsWith(`data:${kind}/`);
      const hasPhoto = isData(photo, 'image');
      const hasAnswerPhoto = isData(answerPhoto, 'image');
      const hasAudio = isData(audio, 'audio');
      changes[`quiz/questions/${id}`] = { ...cleanQuestion(q), order: order++, hasPhoto, hasAnswerPhoto, hasAudio, ...(set && { set }) };
      if (hasPhoto) files.push([`quiz/photos/${id}`, photo]);
      if (hasAnswerPhoto) files.push([`quiz/answerPhotos/${id}`, answerPhoto]);
      if (hasAudio) files.push([`quiz/audio/${id}`, audio]);
    };
    added.forEach((set, i) => {
      const id = newId();
      changes[`quiz/sets/${id}`] = newSet(i, set.name);
      set.questions.forEach((q) => add(q, id));
    });
    loose.forEach((q) => add(q));
    // De uno en uno: Firebase limita el tamaño de cada escritura.
    for (const [path, data] of files) await write(path, data);
    await patch(changes);
    const total = loose.length + added.reduce((sum, set) => sum + set.questions.length, 0);
    toast(`${total === 1 ? '1 pregunta añadida' : `${total} preguntas añadidas`}.`);
  }

  async function download() {
    const photos = (await read('quiz/photos')) || {};
    const answerPhotos = (await read('quiz/answerPhotos')) || {};
    const clips = (await read('quiz/audio')) || {};
    const plain = ({ id, order, set, hasPhoto, hasAnswerPhoto, hasAudio, ...q }) => ({
      ...q, ...(photos[id] && { photo: photos[id] }), ...(answerPhotos[id] && { answerPhoto: answerPhotos[id] }), ...(clips[id] && { audio: clips[id] }),
    });
    const copy = { partidas: sets.map((set) => ({ name: set.name, questions: inSet(set.id).map(plain) })), sueltas: looseOnes().map(plain) };
    const link = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(copy, null, 2)], { type: 'application/json' })), download: 'quiz-copia.json' });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  async function edit(q, setId) {
    const [photo, answerPhoto] = await Promise.all([
      q?.hasPhoto ? read(`quiz/photos/${q.id}`) : null,
      q?.hasAnswerPhoto ? read(`quiz/answerPhotos/${q.id}`) : null,
    ]);
    const text = h('textarea', { id: 'q-text', rows: 2, required: true, value: q?.text || '' });
    const options = [0, 1, 2, 3].map((i) => h('input', { value: q?.options[i] || '', ariaLabel: `Respuesta ${i + 1}`, placeholder: i > 1 ? 'Opcional' : '' }));
    const radios = [0, 1, 2, 3].map((i) => h('input', { type: 'radio', name: 'correct', checked: q ? q.correct === i : false, ariaLabel: `La respuesta ${i + 1} es la correcta` }));
    const time = h('select', { id: 'q-time' }, [10, 15, 20, 30, 45, 60].map((s) => h('option', { value: s, selected: s === (q?.time || 20) }, `${s} segundos`)));
    if (q && ![...time.options].some((o) => Number(o.value) === q.time)) time.append(h('option', { value: q.time, selected: true }, `${q.time} segundos`));
    const chosen = q ? q.set : setId || sets[0]?.id;
    const setPicker = h('select', { id: 'q-set' },
      sets.map((set) => h('option', { value: set.id, selected: set.id === chosen }, set.name)),
      h('option', { value: '', selected: !sets.some((set) => set.id === chosen) }, 'Suelta, sin partida'));
    const note = h('textarea', { id: 'q-note', rows: 2, value: q?.note || '' });
    const questionPhoto = photoField('q-photo', photo);
    const revealPhoto = photoField('q-answer-photo', answerPhoto);

    let clip = q?.hasAudio ? await read(`quiz/audio/${q.id}`) : null;
    let song = null; // el archivo entero, mientras se elige el trozo
    const clipBox = h('div', { className: 'stack' });
    const from = h('input', { type: 'number', id: 'q-from', min: 0, step: 1, value: 0, inputMode: 'numeric', onchange: action(() => cut()) });
    // Sin `accept`: el iPhone no reconoce como audio las notas de voz de WhatsApp y no dejaría elegirlas.
    const songPicker = h('input', { type: 'file', id: 'q-audio', onchange: action(async () => {
      const [picked] = songPicker.files;
      if (!picked) return;
      songPicker.value = '';
      song = await openAudio(picked);
      from.value = 0;
      await cut();
    }) });
    const cut = async () => { clip = await cutClip(song, from.value); showClip(); };
    const showClip = () => clipBox.replaceChildren(...(clip
      ? [song && song.duration > 1 && h('label', { htmlFor: 'q-from' }, `Empezar en el segundo (dura ${Math.round(song.duration)})`), song && from,
        h('audio', { controls: true, src: clip }),
        h('button', { type: 'button', className: 'quiet', onclick: () => { clip = song = null; showClip(); } }, 'Quitar audio')].filter(Boolean)
      : []));
    showClip();
    const save = h('button', { className: 'primary' }, 'Guardar pregunta');
    const close = () => editor.replaceChildren();

    editor.replaceChildren(h('form', { className: 'card editor', onsubmit: action(async () => {
      const clean = cleanQuestion({
        text: text.value, options: options.map((o) => o.value), correct: radios.findIndex((r) => r.checked), time: time.value, note: note.value,
      });
      const id = q?.id || newId();
      const set = setPicker.value || null;
      const mates = set ? inSet(set).filter((other) => other.id !== id) : [];
      if (mates.some((other) => sameText(other, clean))) throw new Error('Esa pregunta ya está en la partida.');
      const before = questions.find((other) => other.id === id);
      const order = before && (before.set || null) === set ? before.order : nextOrder();
      save.textContent = 'Guardando…';
      try {
        await patch({
          [`quiz/questions/${id}`]: { ...clean, order, set, hasPhoto: Boolean(questionPhoto.value), hasAnswerPhoto: Boolean(revealPhoto.value), hasAudio: Boolean(clip) },
          [`quiz/photos/${id}`]: questionPhoto.value,
          [`quiz/answerPhotos/${id}`]: revealPhoto.value,
          [`quiz/audio/${id}`]: clip,
        });
      } finally {
        save.textContent = 'Guardar pregunta';
      }
      close();
      toast('Pregunta guardada.');
    }) },
    h('h2', {}, q ? 'Editar pregunta' : 'Nueva pregunta'),
    h('label', { htmlFor: 'q-text' }, 'Pregunta'), text,
    h('label', { htmlFor: 'q-photo' }, 'Foto de la pregunta (opcional)'), questionPhoto.els,
    h('fieldset', {}, h('legend', {}, 'Respuestas. Marca la correcta.'),
      options.map((o, i) => h('div', { className: `option-row c${i}` }, shape(i), o, radios[i]))),
    h('label', { htmlFor: 'q-set' }, 'Partida'), setPicker,
    h('label', { htmlFor: 'q-time' }, 'Tiempo para responder'), time,
    h('label', { htmlFor: 'q-note' }, 'Anécdota al descubrir la respuesta (opcional)'), note,
    h('label', { htmlFor: 'q-answer-photo' }, 'Foto de la respuesta (opcional)'), revealPhoto.els,
    h('small', {}, 'Sale en la pantalla grande al descubrir la respuesta, nunca antes.'),
    h('label', { htmlFor: 'q-audio' }, 'Canción o audio (opcional)'), songPicker,
    h('small', {}, `Vale una canción o una nota de voz. Suena un trozo de hasta ${CLIP_SECONDS} segundos, en bucle, solo en la pantalla grande.`), clipBox,
    h('div', { className: 'row' }, save, h('button', { type: 'button', className: 'quiet', onclick: close }, 'Cancelar'))));
    editor.scrollIntoView({ block: 'start' });
    text.focus({ preventScroll: true });
  }

  const stopCurrent = watch('current', (code) => {
    current = code;
    gameBox.replaceChildren(...(code ? [h('a', { className: 'button primary', href: '#/pantalla' }, `Seguir partida ${code}`)] : []));
    render();
  });
  const reload = async () => {
    [questions, sets] = await Promise.all([loadQuestions(), loadSets()]);
    render();
  };
  const stopQuestions = watch('quiz/questions', reload);
  const stopSets = watch('quiz/sets', reload);

  return () => { stopCurrent(); stopQuestions(); stopSets(); };
}

/** Selector de foto con vista previa. `value` es la foto elegida, o null. */
function photoField(id, value) {
  const preview = h('div', { className: 'preview' });
  const show = () => preview.replaceChildren(...(field.value
    ? [h('img', { src: field.value, alt: 'Foto elegida' }), h('button', { type: 'button', className: 'quiet', onclick: () => { field.value = null; show(); } }, 'Quitar foto')]
    : []));
  const picker = h('input', { type: 'file', id, accept: 'image/*', onchange: action(async () => {
    const [picked] = picker.files;
    if (!picked) return;
    picker.value = '';
    field.value = await shrinkPhoto(picked);
    show();
  }) });
  const field = { value, els: [picker, preview] };
  show();
  return field;
}
