import { initializeApp } from 'firebase/app';
import {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, signInAnonymously, connectAuthEmulator,
} from 'firebase/auth';
import {
  getDatabase, connectDatabaseEmulator, ref, onValue, get, set, update, remove, push, serverTimestamp,
} from 'firebase/database';
import { firebaseConfig } from './firebase-config.js';

const useEmulator = Boolean(import.meta.env.VITE_EMULATOR);
const config = useEmulator
  ? { apiKey: 'demo', projectId: 'demo-quiz', databaseURL: 'http://127.0.0.1:9000?ns=demo-quiz-default-rtdb' }
  : firebaseConfig;

export const isConfigured = Boolean(config);

let db;
let auth;
let clockOffset = 0;

/** Conecta con Firebase e identifica este móvil u ordenador de forma anónima. */
export async function connect() {
  const app = initializeApp(config);
  auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
  db = getDatabase(app);
  if (useEmulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectDatabaseEmulator(db, '127.0.0.1', 9000);
  }
  // La identidad se guarda en el navegador: recargar la página no pierde los puntos.
  await auth.authStateReady();
  if (!auth.currentUser) await signInAnonymously(auth);
  onValue(ref(db, '.info/serverTimeOffset'), (s) => { clockOffset = s.val() || 0; });
}

export const myUid = () => auth.currentUser.uid;
/** Hora del servidor, para que todos los relojes vayan a la vez. */
export const serverNow = () => Date.now() + clockOffset;

export const watch = (path, onData, onError) => onValue(ref(db, path), (s) => onData(s.val()), onError);
export const read = async (path) => (await get(ref(db, path))).val();
export const write = (path, value) => set(ref(db, path), value);
export const patch = (changes) => update(ref(db), changes);
export const erase = (path) => remove(ref(db, path));
export const newId = () => push(ref(db, 'quiz/questions')).key;
export { serverTimestamp };
