/** Crea un elemento. El texto siempre se inserta como texto, nunca como HTML. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key in el && key !== 'list' && key !== 'style') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const SHAPES = [
  '<path d="M12 1.8l3.1 6.6 7.1.9-5.2 5 1.3 7.1L12 18l-6.3 3.4L7 14.3l-5.2-5 7.1-.9z"/>', // estrella
  '<circle cx="12" cy="12" r="9.5"/>', // uva
  '<path d="M12 2l10.5 19h-21z"/>', // gorro de fiesta
  '<rect x="4" y="4" width="16" height="16" rx="1.5" transform="rotate(45 12 12)"/>', // confeti
];

export function shape(i) {
  const span = h('span', { className: 'shape', ariaHidden: 'true' });
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor">${SHAPES[i]}</svg>`;
  return span;
}

/** Temporizador de doce uvas: desaparecen según se acaba el tiempo. */
export function grapes() {
  const el = h('div', { className: 'grapes', role: 'timer' }, Array.from({ length: 12 }, () => h('i')));
  const label = h('b', { className: 'seconds' });
  return {
    el: h('div', { className: 'timer' }, el, label),
    set(leftMs, totalMs) {
      const left = Math.max(0, leftMs);
      const alive = Math.min(12, Math.ceil((left / totalMs) * 12));
      [...el.children].forEach((g, i) => g.classList.toggle('eaten', i >= alive));
      const seconds = String(Math.min(Math.ceil(left / 1000), Math.ceil(totalMs / 1000)));
      if (label.textContent !== seconds) label.textContent = seconds;
      return Number(seconds);
    },
  };
}

let toastTimer;
export function toast(message) {
  document.querySelector('.toast')?.remove();
  document.body.append(h('div', { className: 'toast', role: 'status' }, message));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => document.querySelector('.toast')?.remove(), 4000);
}

/** Ejecuta una acción de un botón, evitando dobles pulsaciones y mostrando el error si falla. */
export function action(fn) {
  let busy = false;
  return async (event) => {
    event?.preventDefault?.();
    if (busy) return;
    busy = true;
    try {
      await fn(event);
    } catch (error) {
      console.error(error);
      toast(error?.code === 'PERMISSION_DENIED' || /permission/i.test(error?.message)
        ? 'Firebase ha rechazado el cambio. Revisa la clave de organizador y las reglas.'
        : error.message);
    } finally {
      busy = false;
    }
  };
}

/** Pide confirmación en el propio botón: el segundo toque ejecuta la acción. */
export function confirmButton(label, question, fn, className = 'quiet') {
  let armed = false;
  const run = action(fn);
  const button = h('button', { type: 'button', className, onclick: (e) => {
    if (armed) return run(e);
    armed = true;
    button.textContent = question;
    button.classList.add('armed');
    setTimeout(() => { armed = false; button.textContent = label; button.classList.remove('armed'); }, 3500);
  } }, label);
  return button;
}

export function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#e9bd4f', '#c5d86d', '#d9432f', '#f7efdc', '#8b5cc7'];
  const box = h('div', { className: 'confetti', ariaHidden: 'true' }, Array.from({ length: 70 }, (_, i) => h('i', {
    style: `left:${Math.random() * 100}%;background:${colors[i % colors.length]};animation-delay:${Math.random() * 2.5}s;animation-duration:${3 + Math.random() * 2.5}s`,
  })));
  document.body.append(box);
  setTimeout(() => box.remove(), 8500);
}

/** Evita que se apague la pantalla durante la partida, si el navegador lo permite. */
export function keepAwake() {
  let lock;
  const request = () => {
    if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => { lock = l; }, () => {});
  };
  request();
  document.addEventListener('visibilitychange', request);
  return () => { document.removeEventListener('visibilitychange', request); lock?.release(); };
}
