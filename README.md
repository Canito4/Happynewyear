# El quiz de Nochevieja

Un concurso en directo para la fiesta de fin de año. La pantalla grande muestra las preguntas y cada invitado responde desde su móvil. No hay que instalar nada ni crear cuentas.

Se publica en <https://monguers.web.app> y en <https://canito4.github.io/Happynewyear/>. Las dos usan la misma base de datos.

- **Invitados:** escanean el QR, escriben su nombre y responden. Solo hay una respuesta correcta, y acertar rápido da más puntos (de 1000 a 500).
- **Pantalla grande:** QR, preguntas y fotos, tiempo en forma de doce uvas, clasificación y podio.
- **Canciones y audios:** cada pregunta puede llevar un trozo de canción o una nota de voz, que suena en la pantalla grande mientras se responde.
- **Organizadores:** un panel para añadir preguntas, fotos, audios y anécdotas, también desde el móvil.
- **Fotos:** una para la pregunta y otra para la respuesta, que sale en la pantalla grande al descubrirla.
- **Partidas preparadas:** varias partidas listas para jugar, con las preguntas que quieras.

## Cómo se juega

1. Entra en el panel (`…/#/panel`) con la clave de organizador y prepara las preguntas.
2. Pulsa **Jugar** en una de las partidas preparadas. Se abre la pantalla grande (`…/#/pantalla`), pensada para una tele o un portátil.
3. Los invitados escanean el QR. Para quitar a alguien de la lista, toca su nombre dos veces.
4. Avanza con el botón amarillo, la barra espaciadora o la flecha derecha.

Cada pregunta pertenece a una sola partida preparada o queda suelta. **Nueva partida** crea una vacía, y para pasar una pregunta de una a otra basta con cambiar su partida en **Editar**. **Repartir en partidas** mezcla las sueltas y crea con ellas las partidas necesarias. Una partida preparada se puede jugar las veces que quieras.

Las preguntas se copian al pulsar **Jugar**: si cambias alguna después, vuelve a pulsarlo. Si se recarga un móvil o la pantalla grande, la partida continúa donde estaba. Solo se guarda la última partida jugada.

Si en la base de datos hay una entradilla (`quiz/credits/scenes`), sale al pulsar **Empezar**, antes de la primera pregunta, y **Saltar** la corta. Cada escena lleva `ms`, `look` (`opening`, `doubt`, `drumroll`, `slam`, `finale` o `go`, que deciden la animación y el sonido) y, según el caso, `lines` con los textos, `photo` en data URL, `emblem` (un dibujo que acompaña al título en `opening`) y `focus`, el punto de la foto al que se acerca, en porcentaje. No está en el panel ni en la copia que descarga.

El otro organizador puede abrir `…/#/pantalla` en su móvil y usarlo como mando. Que pulse **Silenciar** para que no suene en los dos sitios.

Para poner una canción o un audio hace falta el archivo (MP3, M4A, nota de voz de WhatsApp…); no sirven enlaces de Spotify ni de YouTube. El panel guarda solo el trozo elegido, de hasta 30 segundos.

## Puesta en marcha

Solo se hace una vez. Usa el [plan gratuito de Firebase](https://firebase.google.com/pricing) (Spark), que admite 100 móviles conectados a la vez y no pide tarjeta. Es más cómodo desde un ordenador.

1. **Proyecto.** En la [consola de Firebase](https://console.firebase.google.com/) crea un proyecto. Google Analytics no hace falta.
2. **Base de datos.** En *Databases & Storage > Realtime Database* pulsa **Create database**, elige Bélgica (`europe-west1`) y **Locked mode**.
3. **Reglas.** En la pestaña *Rules*, sustituye todo por el contenido de [`database.rules.json`](database.rules.json). Cambia `TU_CLAVE` por una clave larga, de 10 caracteres o más, y pulsa **Publish**. No subas esa clave a GitHub.
4. **Acceso anónimo.** En *Security > Authentication > Sign-in method* activa **Anonymous**. Así cada móvil tiene su identidad sin pedir una cuenta.
5. **Configuración.** En los ajustes del proyecto, *Your apps*, registra una app web (`</>`) y copia el objeto `firebaseConfig` en [`src/firebase-config.js`](src/firebase-config.js). Comprueba que incluye `databaseURL`; si no, copia la dirección que sale en Realtime Database.
6. **GitHub Pages.** En *Settings > Pages* del repositorio, elige **GitHub Actions** como origen. Cada cambio en `main` se publica solo.
7. **Otra dirección (opcional).** En *Hosting* de Firebase añade un sitio, que será `nombre.web.app`, y pon ese nombre en `site`, en [`firebase.json`](firebase.json). Crea una cuenta de servicio con los roles *Firebase Hosting Admin* y *API Keys Viewer*, y guarda su clave JSON en el secreto `FIREBASE_SERVICE_ACCOUNT` del repositorio. Desde entonces cada cambio en `main` se publica en las dos direcciones.

`firebaseConfig` no es secreto: viaja a todos los navegadores. Lo que protege los datos son las reglas.

## Privacidad

Este repositorio es público. **No subas aquí preguntas reales, fotos ni audios de los invitados.** Se guardan en Firebase, donde solo los organizadores pueden leerlas; quien tenga el código de la partida ve cada pregunta cuando sale. La copia que descargas del panel también las contiene.

Las respuestas correctas no llegan a los móviles hasta que se acaba el tiempo, y las reglas impiden responder tarde, responder dos veces o cambiar la puntuación.

Después de la fiesta puedes borrar todo eliminando el proyecto de Firebase.

## Desarrollo

Hace falta Node 22 o posterior.

```sh
npm install
npm test             # reglas de puntuación
npm run dev          # usa el Firebase configurado
```

Para trabajar sin tocar los datos reales (requiere Java 21), pon una clave en tu copia local de las reglas y arranca en dos terminales:

```sh
npm run emulators
npm run dev:local
```

| Archivo | Qué hace |
| --- | --- |
| `src/game.js` | Puntos, clasificación y validación de preguntas |
| `src/host.js` | Pasos de la partida: preguntar, resolver, clasificar |
| `src/views/player.js` | Móvil del invitado |
| `src/views/screen.js` | Pantalla grande |
| `src/views/panel.js` | Panel de organizadores |
| `src/sound.js`, `src/clip.js` | Efectos y audios; recorte de canciones y notas de voz |
| `database.rules.json` | Quién puede leer y escribir cada dato |

El panel importa archivos JSON con una lista de preguntas:

```json
[
  { "text": "¿…?", "options": ["A", "B", "C", "D"], "correct": 1, "time": 20, "note": "Anécdota opcional" }
]
```

Esas preguntas quedan sueltas. Para traerlas ya repartidas, usa `{ "partidas": [{ "name": "Partida 1", "questions": [ … ] }] }`. Es también el formato de **Descargar copia**.

`correct` empieza a contar en 0. Se pueden añadir `photo` (foto de la pregunta) y `answerPhoto` (foto de la respuesta) con una imagen `data:image/…`, y `audio` con un sonido `data:audio/…`.
