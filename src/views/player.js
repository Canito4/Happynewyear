import { myUid, serverNow, serverTimestamp, watch, write } from '../firebase.js';
import { ranking } from '../game.js';
import { action, confetti, grapes, h, keepAwake, shape } from '../ui.js';

export function homeView(root) {
  const input = h('input', { id: 'code', maxLength: 5, autocomplete: 'off', autocapitalize: 'characters', className: 'code-input', required: true });
  root.append(h('form', { className: 'card', onsubmit: (e) => {
    e.preventDefault();
    location.hash = `#/j/${input.value.trim().toUpperCase()}`;
  } },
  h('h1', {}, 'El quiz de Nochevieja'),
  h('p', {}, 'Escanea el QR de la pantalla o escribe el código de la partida.'),
  h('label', { htmlFor: 'code' }, 'Código'),
  input,
  h('button', { className: 'primary' }, 'Entrar'),
  h('a', { href: '#/panel' }, 'Soy organizador')));
}

export function playView(root, code) {
  const uid = myUid();
  const base = `games/${code}`;
  const data = { state: undefined, players: undefined, scores: null };
  let choice; // undefined: cargando, null: sin responder
  let sending = false;
  let late = false;
  let photo = null;
  let qKey;
  let stopQuestion = [];
  let shown;
  let onTick = () => {};
  let celebrated = false;

  const releaseScreen = keepAwake();
  const ticker = setInterval(() => { onTick(); render(); }, 200);
  const stops = ['state', 'players', 'scores'].map((k) => watch(`${base}/${k}`, (v) => {
    data[k] = v;
    if (k === 'state') followQuestion();
    render();
  }));

  function followQuestion() {
    const next = data.state?.qKey;
    if (next === qKey) return;
    stopQuestion.forEach((stop) => stop());
    stopQuestion = [];
    qKey = next;
    choice = undefined;
    photo = null;
    sending = late = false;
    if (!qKey) return;
    stopQuestion.push(watch(`${base}/answers/${qKey}/${uid}`, (a) => { choice = a ? a.choice : null; render(); }));
    if (data.state.hasPhoto) stopQuestion.push(watch(`${base}/media/${qKey}`, (p) => { photo = p; render(); }));
  }

  async function answer(i) {
    if (sending || choice !== null) return;
    sending = true;
    const asked = qKey;
    try {
      await write(`${base}/answers/${qKey}/${uid}`, { choice: i, at: serverTimestamp() });
    } catch {
      if (asked === qKey) late = true;
    }
    if (asked === qKey) sending = false;
    render();
  }

  // Solo se redibuja cuando cambia algo visible, para no interrumpir un toque a medias.
  function render() {
    const { state, players } = data;
    let screen;
    if (state === undefined || players === undefined) return;
    if (!state) screen = ['gone'];
    else if (!players?.[uid]) screen = ['join'];
    else if (state.phase === 'question') {
      const now = serverNow();
      const open = now >= state.opensAt;
      if (sending) screen = ['sending', qKey];
      else if (typeof choice === 'number') screen = ['sent', qKey, choice];
      else if (late || now > state.closesAt) screen = ['late', qKey];
      else screen = ['question', qKey, open, Boolean(photo), choice === null];
    } else if (state.phase === 'reveal') screen = ['reveal', qKey, choice, data.scores?.[uid]?.total];
    else screen = [state.phase, qKey, JSON.stringify(data.scores), Object.keys(players).length];
    const key = JSON.stringify(screen);
    if (key === shown) return;
    shown = key;
    onTick = () => {};
    root.dataset.screen = screen[0];
    root.replaceChildren(...screens[screen[0]]().filter(Boolean));
  }

  const place = () => ranking(data.players, data.scores).find((r) => r.uid === uid);
  const footer = () => h('footer', { className: 'me' }, h('span', {}, data.players[uid].name), h('b', {}, `${data.scores?.[uid]?.total || 0} puntos`));
  const message = (title, text, extra) => h('div', { className: 'message' }, extra, h('h1', {}, title), text && h('p', {}, text));

  const screens = {
    gone: () => [message('No encuentro esa partida', 'Puede que haya terminado o que el código tenga una errata.'), h('a', { className: 'button primary', href: '#/' }, 'Escribir otro código')],
    join() {
      const input = h('input', { id: 'name', maxLength: 16, autocomplete: 'nickname', required: true });
      const error = h('p', { className: 'error', role: 'alert' });
      return [h('form', { className: 'card', onsubmit: action(async () => {
        const name = input.value.trim().replace(/\s+/g, ' ');
        if (!name) return;
        if (Object.values(data.players || {}).some((p) => p.name.toLocaleLowerCase('es') === name.toLocaleLowerCase('es'))) {
          error.textContent = 'Ya hay alguien con ese nombre. Añade un apellido o un mote.';
          return;
        }
        await write(`${base}/players/${uid}`, { name, joinedAt: serverTimestamp() });
      }) },
      h('h1', {}, 'El quiz de Nochevieja'),
      h('label', { htmlFor: 'name' }, '¿Cómo te llamas?'),
      input, error,
      h('button', { className: 'primary' }, 'Unirme'))];
    },
    lobby: () => [message(`¡Estás dentro, ${data.players[uid].name}!`, 'Tu nombre ya sale en la pantalla. Empezamos cuando estemos todos.')],
    credits: () => [message('¡Empezamos!', 'Mira la pantalla grande.'), footer()],
    question() {
      const { state } = data;
      const open = serverNow() >= state.opensAt;
      const timer = grapes();
      const lead = h('p', { className: 'lead' });
      onTick = () => {
        if (open) timer.set(state.closesAt - serverNow(), state.closesAt - state.opensAt);
        else lead.textContent = `Respuestas en ${Math.max(1, Math.ceil((state.opensAt - serverNow()) / 1000))}`;
      };
      onTick();
      return [
        open ? timer.el : lead,
        h('h2', { className: 'q-text' }, state.text),
        photo && h('img', { className: 'q-photo', src: photo, alt: 'Foto de la pregunta' }),
        open && h('div', { className: 'answers' }, state.options.map((text, i) => h('button', {
          type: 'button', className: `answer c${i}`, disabled: choice !== null, onclick: (e) => { e.currentTarget.classList.add('pressed'); answer(i); },
        }, shape(i), h('span', {}, text)))),
        footer(),
      ];
    },
    sending: () => [message('Enviando…', 'Un segundo.'), footer()],
    sent: () => [
      message('Respuesta enviada', 'Ya no se puede cambiar. A ver qué dicen los demás.', h('div', { className: `badge c${choice}` }, shape(choice))),
      footer(),
    ],
    late: () => [message('Se acabó el tiempo', 'Esta no ha llegado. La siguiente es tuya.'), footer()],
    reveal() {
      const { state } = data;
      const mine = data.scores?.[uid];
      const hit = choice === state.correct;
      const answered = typeof choice === 'number';
      return [
        h('div', { className: `verdict ${hit ? 'hit' : 'miss'}` },
          h('h1', {}, hit ? '¡Correcto!' : answered ? 'Fallaste' : 'Sin respuesta'),
          hit ? h('p', { className: 'gain' }, `+${mine?.qKey === qKey ? mine.gained : 0}`) : h('p', {}, `Era: ${state.options[state.correct]}`),
          state.note && h('p', { className: 'note' }, state.note)),
        footer(),
      ];
    },
    ranking() {
      const me = place();
      return [message(`Vas en el puesto ${me.place}`, me.place === 1 ? 'A mantenerse.' : 'Todavía se puede remontar.'), footer()];
    },
    final() {
      const me = place();
      if (me.place <= 3 && !celebrated) { celebrated = true; confetti(); }
      return [message(me.place === 1 ? '¡Has ganado!' : `Has quedado en el puesto ${me.place}`, `${me.total} puntos. ¡Feliz año nuevo!`), footer()];
    },
  };

  return () => {
    clearInterval(ticker);
    releaseScreen();
    [...stops, ...stopQuestion].forEach((stop) => stop());
  };
}
