import { myUid, read, write } from '../firebase.js';
import { action, h, toast } from '../ui.js';

/** Muestra la vista solo a organizadores; al resto les pide la clave. */
export function requireAdmin(root, view) {
  let gone = false;
  let leaveView;
  const open = () => {
    if (gone) return;
    root.replaceChildren();
    leaveView = view(root);
  };
  read(`admins/${myUid()}`).then(
    (key) => { if (key) open(); else if (!gone) root.replaceChildren(form(open)); },
    () => toast('No puedo comprobar tu acceso. Recarga la página.'),
  );
  return () => { gone = true; leaveView?.(); };
}

function form(onAccepted) {
  const input = h('input', { type: 'password', id: 'key', autocomplete: 'current-password', required: true });
  const error = h('p', { className: 'error', role: 'alert' });
  return h('form', { className: 'card', onsubmit: action(async () => {
    error.textContent = '';
    try {
      await write(`admins/${myUid()}`, input.value.trim());
    } catch {
      error.textContent = 'Esa clave no es correcta.';
      return;
    }
    onAccepted();
  }) },
  h('h1', {}, 'Zona de organizadores'),
  h('label', { htmlFor: 'key' }, 'Clave de organizador'),
  input, error,
  h('button', { className: 'primary' }, 'Entrar'),
  h('a', { href: '#/' }, 'Soy un invitado'));
}
