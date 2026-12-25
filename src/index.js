// Starts the game: `npm start`. PORT, QUIZ_DATA_DIR and QUIZ_PHONE_ADDRESS are
// optional. The last one is the address and port the phone should use, for when
// it can't be found automatically.

import { randomInt } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findPhoneAddress, isWsl, parseAddress } from './address.js';
import { createClaudeGenerator } from './generator.js';
import { createQuizServer } from './server.js';
import { createStore } from './store.js';

const root = new URL('../', import.meta.url);
const port = Number(process.env.PORT || 3000);
const dataDir = process.env.QUIZ_DATA_DIR || fileURLToPath(new URL('data/', root));

// No characters that are easy to mix up, such as 0 and O.
const CODE_CHARACTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const code = Array.from({ length: 6 }, () => CODE_CHARACTERS[randomInt(CODE_CHARACTERS.length)]).join('');

const chosenAddress = process.env.QUIZ_PHONE_ADDRESS && parseAddress(process.env.QUIZ_PHONE_ADDRESS);
if (chosenAddress === null) {
  console.error('QUIZ_PHONE_ADDRESS skal være en adresse og en port, for eksempel 192.0.2.10:3001');
  process.exit(1);
}
const phoneAddress = chosenAddress ? Promise.resolve(chosenAddress) : findPhoneAddress({ port });

const server = createQuizServer({
  code,
  publicDir: new URL('public/', root),
  store: createStore(join(dataDir, 'game.json')),
  phoneStore: createStore(join(dataDir, 'phone.json')),
  phoneAddress,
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

server.listen(port, async () => {
  console.log(`
Familiequizzen kører.

  Tavlen (fælles skærm):  http://localhost:${port}
  Quizmasterens kode:     ${code}

Scan QR-koden på tavlen med quizmasterens telefon. En telefon, der har været
tilsluttet før, forbinder selv igen. Koden er til, hvis det ikke virker.
Stop spillet med Ctrl+C. Det bliver gemt.
`);
  const address = await phoneAddress;
  if (address) {
    console.log(`  Quizmaster (telefon):   ${address}/quizmaster\n`);
    return;
  }
  console.log(`Telefonens adresse kunne ikke findes. Start spillet med adressen, for eksempel:
  QUIZ_PHONE_ADDRESS=192.0.2.10:3001 npm start
`);
  if (isWsl()) {
    console.log(`Du bruger WSL. Windows skal sende en port videre til port ${port}, og telefonen
skal bruge Windows-computerens adresse. Se "Phone access on WSL2" i docs/design.md.
`);
  }
});
