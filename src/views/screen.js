import qrcode from 'qrcode-generator';
import { read, serverNow, watch } from '../firebase.js';
import { creditsStep, ranking } from '../game.js';
import { askQuestion, endCredits, finish, playCredits, removePlayer, revealAnswer, showRanking } from '../host.js';
import { hushScene, isMuted, play, playScene, startClip, stopClip, toggleMuted, wakeAudio } from '../sound.js';
import { action, confetti, confirmButton, grapes, h, keepAwake, shape } from '../ui.js';

const GRACE_MS = 900; // margen para respuestas que salieron a tiempo por una red lenta

export function screenView(root) {
  let code;
  let stops = [];
  let data = {};
  let answers = null;
  let answersKey;
  let stopAnswers = () => {};
  let photo = null;
  let photoKey;
  let stopPhoto = () => {};
  let shown;
  let onTick = () => {};
  let revealing = false;
  let clipKey = null;
  let nextClip = {}; // audio de la siguiente pregunta, descargado con antelación
  let answerPhoto = {}; // foto de la respuesta; solo se ve aquí, no llega a los móviles

  let credits; // escenas de la entradilla; null si no hay
  let creditsLoad;
  let endingCredits = false;

  const releaseScreen = keepAwake();
  const ticker = setInterval(() => { onTick(); render(); }, 150);
  const stopCurrent = watch('current', (value) => {
    stops.forEach((stop) => stop());
    stopAnswers();
    stopPhoto();
    stopAnswers = stopPhoto = () => {};
    answersKey = photoKey = shown = undefined;
    clipKey = null;
    nextClip = {};
    answerPhoto = {};
    stopClip();
    data = {};
    code = value;
    if (!code) {
      root.replaceChildren(h('div', { className: 'card' }, h('h1', {}, 'No hay ninguna partida abierta'), h('a', { className: 'button primary', href: '#/panel' }, 'Ir al panel')));
      return;
    }
    stops = [
      ...['state', 'players', 'scores'].map((k) => watch(`games/${code}/${k}`, (v) => { data[k] = v; follow(); render(); })),
      watch(`runs/${code}/questions`, (v) => { data.questions = v; render(); }),
    ];
  });

  function follow() {
    const { state } = data;
    if (state?.qKey !== answersKey) {
      stopAnswers();
      answers = null;
      answersKey = state?.qKey;
      if (answersKey) stopAnswers = watch(`games/${code}/answers/${answersKey}`, (v) => { answers = v; onTick(); });
    }
    const wanted = state?.hasPhoto ? state.qKey : undefined;
    if (wanted !== photoKey) {
      stopPhoto();
      photo = null;
      photoKey = wanted;
      if (photoKey) stopPhoto = watch(`games/${code}/media/${photoKey}`, (v) => { photo = v; render(); });
    }
  }

  function clipFor(question) {
    if (nextClip.id !== question.id) {
      const data = read(`quiz/audio/${question.id}`);
      data.catch(() => { nextClip = {}; });
      nextClip = { id: question.id, data };
    }
    return nextClip.data;
  }

  function loadCredits() {
    creditsLoad ??= read('quiz/credits').then((v) => { credits = v?.scenes?.length ? v.scenes : null; }, () => { credits = null; }).then(render);
    return creditsLoad;
  }

  async function start() {
    await loadCredits();
    if (credits) await playCredits(code, data.questions.length);
    else await askQuestion(code, data.questions, 0);
  }

  async function leaveCredits() {
    if (endingCredits) return;
    endingCredits = true;
    try { await endCredits(code, data.questions); } finally { endingCredits = false; }
  }

  function followAnswerPhoto() {
    const { state, questions } = data;
    const q = state.qKey && questions[state.index];
    if (!q?.hasAnswerPhoto || answerPhoto.id === q.id) return;
    const wanted = answerPhoto = { id: q.id };
    read(`quiz/answerPhotos/${q.id}`).then((src) => { wanted.src = src; render(); }, () => { if (answerPhoto === wanted) answerPhoto = {}; });
  }
  const answerSrc = () => (data.questions[data.state.index]?.id === answerPhoto.id ? answerPhoto.src : null);

  function followClip() {
    const { state, questions } = data;
    const wanted = state.phase === 'question' ? state.qKey : null;
    if (wanted !== clipKey) {
      clipKey = wanted;
      const q = wanted && questions[state.index];
      if (q?.hasAudio) startClip(clipFor(q));
      else stopClip();
    }
    const upcoming = state.phase === 'lobby' ? questions[0] : state.phase !== 'question' && questions[state.index + 1];
    if (upcoming?.hasAudio) clipFor(upcoming);
  }

  async function reveal() {
    if (revealing) return;
    revealing = true;
    try { await revealAnswer(code, data.questions, data.state); } finally { revealing = false; }
  }

  function render() {
    const { state, players, questions } = data;
    if (!code || !state || !questions || players === undefined) return;
    const open = state.phase === 'question' && serverNow() >= state.opensAt;
    const key = JSON.stringify([
      state.phase, state.qKey, open, Boolean(photo),
      state.phase === 'reveal' && Boolean(answerSrc()),
      state.phase === 'credits' && Boolean(credits),
      state.phase === 'lobby' && players,
      ['ranking', 'final'].includes(state.phase) && [players, data.scores],
    ]);
    if (key === shown) return;
    const before = shown && JSON.parse(shown);
    shown = key;
    onTick = () => {};
    if (state.phase !== 'credits') hushScene();
    root.dataset.screen = state.phase;
    root.replaceChildren(...screens[state.phase](), controls());
    fitText();
    followClip();
    followAnswerPhoto();
    if (['lobby', 'credits'].includes(state.phase)) loadCredits();
    if (!before) return; // al recargar no se repiten sonidos
    if (state.phase === 'question' && open && !before[2]) play('open');
    if (state.phase === 'reveal' && before[0] !== 'reveal') play('reveal');
    if (state.phase === 'final' && before[0] !== 'final') { play('final'); confetti(); }
  }

  /** Encoge los textos hasta que la pregunta entera quepa en la pantalla, dejando sitio a la foto. */
  function fitText() {
    root.style.removeProperty('--fit');
    const stage = root.querySelector('.stage');
    if (!stage || matchMedia('(max-width: 700px)').matches) return; // en un móvil se desliza
    const photoRoom = stage.querySelector('img') ? root.clientHeight * 0.25 : 0;
    const fits = () => root.scrollHeight <= root.clientHeight + 1 && stage.scrollHeight <= stage.clientHeight + 1 && stage.clientHeight >= photoRoom;
    for (let size = 0.95; size > 0.35 && !fits(); size -= 0.05) root.style.setProperty('--fit', size.toFixed(2));
  }

  function advance() {
    const { state, questions, players } = data;
    if (!state || !questions) return null;
    const last = state.index === questions.length - 1;
    switch (state.phase) {
      case 'lobby': return { label: 'Empezar', disabled: !players, run: start };
      // El primer segundo no cuenta, para que un doble toque en Empezar no se salte la entradilla.
      case 'credits': return { label: 'Saltar', run: () => serverNow() - state.startsAt > 1000 && leaveCredits() };
      case 'question': return { label: 'Terminar ya', run: reveal };
      case 'reveal': return last
        ? { label: 'Ver el podio', run: () => finish(code) }
        : { label: 'Ver clasificación', run: () => showRanking(code) };
      case 'ranking': return { label: 'Siguiente pregunta', run: () => askQuestion(code, questions, state.index + 1) };
      default: return null;
    }
  }

  const goOn = action(async () => {
    const next = advance();
    if (next && !next.disabled) await next.run();
  });
  const onKey = (e) => {
    if (e.target.closest?.('button, a, input') || !['ArrowRight', ' ', 'PageDown'].includes(e.key)) return;
    goOn(e);
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', fitText);
  window.addEventListener('keydown', wakeAudio);
  window.addEventListener('pointerdown', wakeAudio);

  function controls() {
    const { state, questions } = data;
    const next = advance();
    const sound = h('button', { type: 'button', className: 'quiet', onclick: () => { sound.textContent = toggleMuted() ? 'Activar sonido' : 'Silenciar'; } }, isMuted() ? 'Activar sonido' : 'Silenciar');
    return h('footer', { className: 'controls' },
      h('span', {}, state.qKey ? `Pregunta ${state.index + 1} de ${questions.length}` : `${questions.length} preguntas`),
      h('a', { className: 'button quiet', href: '#/panel' }, 'Panel'),
      document.fullscreenEnabled && h('button', { type: 'button', className: 'quiet', onclick: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()) }, 'Pantalla completa'),
      sound,
      next && h('button', { type: 'button', className: 'primary', disabled: next.disabled, onclick: goOn }, next.label));
  }

  function options(state, revealed) {
    const max = Math.max(1, ...(state.counts || []));
    return h('div', { className: `answers n${state.options.length}` }, state.options.map((text, i) => h('div', {
      className: `answer c${i}${revealed ? (i === state.correct ? ' right' : ' wrong') : ''}`,
    }, shape(i), h('span', {}, text),
    revealed && h('b', { className: 'count' }, String(state.counts?.[i] || 0)),
    revealed && h('i', { className: 'bar', style: `width:${((state.counts?.[i] || 0) / max) * 100}%` }))));
  }

  const picture = () => photo && h('img', { className: 'q-photo', src: photo, alt: 'Foto de la pregunta' });
  const answerPicture = () => (answerSrc() ? h('img', { className: 'q-photo', src: answerSrc(), alt: 'Foto de la respuesta' }) : picture());

  const screens = {
    lobby() {
      const url = `${location.origin}${location.pathname}#/j/${code}`;
      const qr = qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      const box = h('div', { className: 'qr' });
      box.innerHTML = qr.createSvgTag({ scalable: true, margin: 2 });
      const people = Object.entries(data.players || {}).sort((a, b) => a[1].joinedAt - b[1].joinedAt);
      return [
        h('section', { className: 'invite' }, box,
          h('div', {},
            h('h1', {}, 'Escanea y juega'),
            h('p', {}, 'O entra en ', h('b', {}, `${location.host}${location.pathname}`.replace(/\/$/, '')), ' y escribe'),
            h('p', { className: 'code' }, code))),
        h('section', { className: 'people' },
          h('h2', {}, people.length ? `${people.length} en la fiesta` : 'Esperando al primer valiente'),
          h('ul', {}, people.map(([uid, p]) => h('li', {}, confirmButton(p.name, `¿Quitar a ${p.name}?`, () => removePlayer(code, uid), 'name'))))),
      ];
    },
    credits() {
      const { startsAt } = data.state;
      const scenes = credits || [];
      const slides = scenes.map(({ look, lines = [], photo: src, emblem, focus = [50, 50] }) => h('div', { className: `scene ${look}`, style: `--fx:${focus[0]}%;--fy:${focus[1]}%` },
        src && h('img', { className: 'back', src, alt: '' }),
        src && h('div', { className: 'print' }, h('img', { src, alt: '' })),
        emblem && h('img', { className: 'emblem', src: emblem, alt: '' }),
        lines.length > 0 && h('h1', {}, lines.map((line) => h('span', {}, line)))));
      let step;
      onTick = () => {
        if (credits === undefined) return; // aún se está descargando
        const next = creditsStep(serverNow() - startsAt, scenes);
        if (next === scenes.length) { leaveCredits().catch(console.error); return; }
        if (next === step) return;
        step = next;
        slides.forEach((slide, i) => slide.classList.toggle('on', i === step));
        playScene(scenes[step].look);
        if (scenes[step].look === 'go') confetti();
      };
      onTick();
      return [h('div', { className: 'credits' }, slides)];
    },
    question() {
      const { state } = data;
      const open = serverNow() >= state.opensAt;
      const timer = grapes();
      const lead = h('p', { className: 'lead' }, 'Atentos a la pregunta');
      const count = h('p', { className: 'answered' });
      let lastSecond;
      onTick = () => {
        const now = serverNow();
        const people = Object.keys(data.players || {});
        const done = people.filter((uid) => answers?.[uid]).length;
        count.textContent = `${done} de ${people.length} han respondido`;
        if (!open) return;
        const second = timer.set(state.closesAt - now, state.closesAt - state.opensAt);
        if (second !== lastSecond && second <= 5 && second > 0) play('tick');
        lastSecond = second;
        if (now > state.closesAt + GRACE_MS || (people.length && done === people.length)) reveal().catch(console.error);
      };
      onTick();
      return [
        h('header', { className: 'q-head' }, open ? timer.el : lead, count),
        h('h1', { className: 'q-text' }, state.text),
        h('div', { className: 'stage' }, picture()),
        open ? options(state) : h('div', { className: 'answers placeholder' }),
      ];
    },
    reveal() {
      const { state } = data;
      return [
        h('h1', { className: 'q-text' }, state.text),
        h('div', { className: 'stage' }, answerPicture(), state.note && h('p', { className: 'note' }, state.note)),
        options(state, true),
      ];
    },
    ranking() {
      const rows = ranking(data.players, data.scores);
      return [
        h('h1', {}, 'Así va la noche'),
        h('ol', { className: `board${rows.length > 8 ? ' two' : ''}`, style: `--rows:${rows.length > 8 ? Math.ceil(rows.length / 2) : rows.length}` }, rows.map((r) => h('li', {},
          h('b', {}, String(r.place)), h('span', {}, r.name),
          h('em', {}, r.gained ? `+${r.gained}` : ''), h('strong', {}, String(r.total))))),
      ];
    },
    final() {
      const rows = ranking(data.players, data.scores);
      const step = (r, i) => r && h('li', { className: `step s${i + 1}` }, h('span', {}, r.name), h('strong', {}, `${r.total}`), h('b', {}, String(r.place)));
      return [
        h('h1', {}, rows[0] ? `¡Feliz año, ${rows[0].name}!` : '¡Feliz año!'),
        h('ol', { className: 'podium' }, [1, 0, 2].map((i) => step(rows[i], i))),
        h('p', { className: 'rest' }, rows.slice(3).map((r) => `${r.place}. ${r.name} (${r.total})`).join('   ')),
      ];
    },
  };

  return () => {
    clearInterval(ticker);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', fitText);
    root.style.removeProperty('--fit');
    window.removeEventListener('keydown', wakeAudio);
    window.removeEventListener('pointerdown', wakeAudio);
    stopClip();
    hushScene();
    releaseScreen();
    stopCurrent();
    stopAnswers();
    stopPhoto();
    stops.forEach((stop) => stop());
  };
}
