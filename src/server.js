// HTTP server: static pages, live updates (server-sent events) and actions.
// The board is open to everybody on the network; only the quizmaster's phone
// can see answers and control the game (see pairing.js).

import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createPairing } from './pairing.js';
import { RuleError } from './rules.js';
import { SAMPLE_CATEGORIES } from './samples.js';
import { createSession } from './session.js';
import { boardView, quizmasterView } from './views.js';

const MAX_BODY_BYTES = 10_000;
// The pages reconnect when they haven't heard anything for a while (see shared.js).
const HEARTBEAT_MS = 10_000;
const SAMPLE_TITLES = SAMPLE_CATEGORIES.map((c) => c.title);

const NOT_THE_PHONE = 'Telefonen er ikke quizmasterens.';

const HTML = 'text/html; charset=utf-8';
const CSS = 'text/css; charset=utf-8';
const JS = 'text/javascript; charset=utf-8';
// Only these files can be fetched.
const PAGES = {
  '/': ['board.html', HTML],
  '/board.css': ['board.css', CSS],
  '/board.js': ['board.js', JS],
  '/quizmaster': ['quizmaster.html', HTML],
  '/quizmaster.css': ['quizmaster.css', CSS],
  '/quizmaster.js': ['quizmaster.js', JS],
  '/shared.js': ['shared.js', JS],
};

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

function createChannel(view) {
  const clients = new Set();
  const message = () => `data: ${JSON.stringify(view())}\n\n`;
  return {
    join(request, response) {
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      response.write(`retry: 2000\n${message()}`);
      clients.add(response);
      response.on('close', () => clients.delete(response));
    },
    send() {
      const text = message();
      for (const client of clients) client.write(text);
    },
    closeAll() {
      for (const client of clients) client.end();
      clients.clear();
    },
    heartbeat() {
      for (const client of clients) client.write('event: ping\ndata:\n\n');
    },
  };
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new RuleError('Beskeden er for lang.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new RuleError('Beskeden kunne ikke læses.');
  }
}

// `phoneAddress` is a promise, because looking it up can take several seconds.
export function createQuizServer({ code, publicDir, phoneStore, phoneAddress, ...sessionOptions }) {
  function onChange() {
    board.send();
    quizmaster.send();
  }
  const session = createSession({ ...sessionOptions, onChange });
  const pairing = createPairing({
    code,
    store: phoneStore,
    onChange,
    onNewPhone: () => quizmaster.closeAll(),
  });
  const board = createChannel(() => boardView(session.game, pairing.invitation()));
  const quizmaster = createChannel(() =>
    quizmasterView(session.game, session.currentYear(), SAMPLE_TITLES, pairing.isChanging),
  );
  phoneAddress.then(pairing.setAddress);

  function act(action) {
    if (action?.type === 'startChangingPhone') pairing.startChanging();
    else if (action?.type === 'stopChangingPhone') pairing.stopChanging();
    else session.act(action);
  }

  async function handle(request, response) {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.setHeader(name, value);
    const url = new URL(request.url, 'http://localhost');
    const route = `${request.method} ${url.pathname}`;
    const json = (status, body) => {
      response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify(body));
    };

    if (route === 'GET /events/board') return board.join(request, response);

    if (route === 'GET /events/quizmaster') {
      // EventSource can't send headers, so here the token is in the address.
      if (!pairing.isPhone(url.searchParams.get('token'))) return json(401, { error: NOT_THE_PHONE });
      pairing.phoneConnected();
      return quizmaster.join(request, response);
    }

    if (request.method === 'POST' && ['/api/pair', '/api/action'].includes(url.pathname)) {
      const isPairing = url.pathname === '/api/pair';
      const isAllowed = () => isPairing || pairing.isPhone(request.headers['x-quiz-token']);
      if (!isAllowed()) return json(401, { error: NOT_THE_PHONE });
      try {
        const body = await readJson(request);
        if (isPairing) {
          const token = pairing.claim(body ?? {}, request.headers.host);
          if (token) return json(200, { token });
          return json(401, { error: body?.ticket ? 'QR-koden er allerede brugt.' : 'Koden passer ikke.' });
        }
        // Another phone may have taken over while the message arrived.
        if (!isAllowed()) return json(401, { error: NOT_THE_PHONE });
        act(body);
      } catch (error) {
        if (error instanceof RuleError) return json(400, { error: error.message });
        throw error;
      }
      return json(200, {});
    }

    if (request.method === 'GET' && Object.hasOwn(PAGES, url.pathname)) {
      const [file, type] = PAGES[url.pathname];
      response.writeHead(200, { 'Content-Type': type });
      return response.end(readFileSync(new URL(file, publicDir)));
    }
    return json(404, { error: 'Siden findes ikke.' });
  }

  const server = createServer((request, response) => {
    handle(request, response).catch((error) => {
      console.error(error);
      if (!response.headersSent) response.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ error: 'Der skete en fejl på serveren.' }));
    });
  });
  const heartbeat = setInterval(() => {
    board.heartbeat();
    quizmaster.heartbeat();
  }, HEARTBEAT_MS);
  heartbeat.unref();
  server.on('close', () => clearInterval(heartbeat));
  return server;
}
