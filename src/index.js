// Starts the game: `npm start`. PORT and QUIZ_DATA_DIR are optional.

import { randomInt } from 'node:crypto';
import { networkInterfaces, release } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClaudeGenerator } from './generator.js';
import { createQuizServer } from './server.js';
import { createStore } from './store.js';

const root = new URL('../', import.meta.url);
const port = Number(process.env.PORT || 3000);
const dataDir = process.env.QUIZ_DATA_DIR || fileURLToPath(new URL('data/', root));

// No characters that are easy to mix up, such as 0 and O.
const CODE_CHARACTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const code = Array.from({ length: 6 }, () => CODE_CHARACTERS[randomInt(CODE_CHARACTERS.length)]).join('');

const server = createQuizServer({
  code,
  publicDir: new URL('public/', root),
  store: createStore(join(dataDir, 'game.json')),
  generator: createClaudeGenerator(),
});

server.on('error', (error) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? `Port ${port} er allerede i brug. Kører spillet i et andet vindue? Ellers prøv: PORT=${port + 1} npm start`
      : `Serveren kunne ikke starte: ${error.message}`,
  );
  process.exit(1);
});

server.listen(port, () => {
  const addresses = Object.values(networkInterfaces())
    .flat()
    .filter((a) => a.family === 'IPv4' && !a.internal)
    .map((a) => `http://${a.address}:${port}/quizmaster`);
  console.log(`
Familiequizzen kører.

  Tavlen (fælles skærm):  http://localhost:${port}
  Quizmaster (telefon):   ${addresses.join('\n                          ') || `http://localhost:${port}/quizmaster`}
  Quizmasterens kode:     ${code}
`);
  if (/microsoft/i.test(release())) {
    console.log(`Du bruger WSL. Kan telefonen ikke få forbindelse, så brug Windows-computerens
egen adresse på hjemmenetværket i stedet for adressen ovenfor.
`);
  }
  console.log('Stop spillet med Ctrl+C. Det bliver gemt.\n');
});
