import '@fontsource-variable/bricolage-grotesque/wght.css';
import './style.css';
import { connect, isConfigured, watch } from './firebase.js';
import { h } from './ui.js';
import { homeView, playView } from './views/player.js';
import { screenView } from './views/screen.js';
import { panelView } from './views/panel.js';
import { requireAdmin } from './views/login.js';

const app = document.querySelector('#app');
let leave = () => {};

function route() {
  leave();
  leave = () => {};
  const [, page, arg] = location.hash.split('/');
  const root = h('div', { className: `view ${page || 'home'}` });
  app.replaceChildren(root);
  window.scrollTo(0, 0);
  if (page === 'j' && arg) leave = playView(root, arg.toUpperCase());
  else if (page === 'panel') leave = requireAdmin(root, panelView);
  else if (page === 'pantalla') leave = requireAdmin(root, screenView);
  else homeView(root);
}

const notice = (title, text) => app.replaceChildren(
  h('div', { className: 'view home' }, h('div', { className: 'card' }, h('h1', {}, title), h('p', {}, text))),
);

async function start() {
  if (!isConfigured) {
    notice('Falta conectar Firebase', 'La app está publicada, pero aún no tiene base de datos. El README explica cómo crearla.');
    return;
  }
  notice('El quiz de Nochevieja', 'Conectando…');
  try {
    await connect();
  } catch (error) {
    console.error(error);
    notice('No hay conexión con el quiz', 'Comprueba tu conexión y recarga la página. Si sigue igual, revisa en Firebase que el acceso anónimo esté activado.');
    return;
  }
  window.addEventListener('hashchange', route);
  route();

  const offline = h('div', { className: 'offline', role: 'status' }, 'Sin conexión. Reconectando…');
  let timer;
  watch('.info/connected', (online) => {
    clearTimeout(timer);
    if (online) offline.remove();
    else timer = setTimeout(() => document.body.append(offline), 3000);
  });
}

start();
