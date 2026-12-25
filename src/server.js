// HTTP server: static pages, live updates (server-sent events) and actions.
// The board is open to everybody on the network; the quizmaster needs the code.

import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { RuleError } from './rules.js';
import { SAMPLE_CATEGORIES } from './samples.js';
import { createSession } from './session.js';
import { boardView, quizmasterView } from './views.js';

const MAX_BODY_BYTES = 10_000;
// The pages reconnect when they haven't heard anything for a while (see shared.js).
const HEARTBEAT_MS = 10_000;
const SAMPLE_TITLES = SAMPLE_CATEGORIES.map((c) => c.title);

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

export function createQuizServer({ code, publicDir, ...sessionOptions }) {
  const session = createSession({
    ...sessionOptions,
    onChange() {
      board.send();
      quizmaster.send();
    },
  });
  const board = createChannel(() => boardView(session.game));
  const quizmaster = createChannel(() =>
    quizmasterView(session.game, session.currentYear(), SAMPLE_TITLES),
  );

  function hasCode(given) {
    const a = Buffer.from(String(given ?? '').trim().toUpperCase());
    const b = Buffer.from(code);
    return a.length === b.length && timingSafeEqual(a, b);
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
      // EventSource can't send headers, so here the code is in the address.
      if (!hasCode(url.searchParams.get('code'))) return json(401, { error: 'Forkert kode.' });
      return quizmaster.join(request, response);
    }

    if (route === 'POST /api/action') {
      if (!hasCode(request.headers['x-quiz-code'])) return json(401, { error: 'Forkert kode.' });
      try {
        session.act(await readJson(request));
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
