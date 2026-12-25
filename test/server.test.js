import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { GeneratorError } from '../src/generator.js';
import { createQuizServer } from '../src/server.js';
import { createStore } from '../src/store.js';
import { YEAR, questionsFor } from './helpers.js';

const CODE = 'ABC234';

// Answers when the test calls resolve or reject, and records what it was asked.
function manualGenerator() {
  const calls = [];
  const ask = (details) => new Promise((resolve, reject) => calls.push({ details, resolve, reject }));
  return { calls, generateCategory: ask, generateQuestion: (points, details) => ask({ points, ...details }) };
}

const ADDRESS = 'http://192.0.2.10:3001';

// Connects a phone with the code, unless `token` is one from an earlier start.
async function startQuiz(t, {
  dir = mkdtempSync(join(tmpdir(), 'quiz-')),
  generator = manualGenerator(),
  phoneAddress = Promise.resolve(ADDRESS),
  token,
} = {}) {
  const file = join(dir, 'game.json');
  const server = createQuizServer({
    code: CODE,
    publicDir: new URL('../public/', import.meta.url),
    store: createStore(file),
    phoneStore: createStore(join(dir, 'phone.json')),
    phoneAddress,
    generator,
    random: () => 0,
    now: () => new Date(YEAR, 5, 1),
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const stop = () => {
    server.closeAllConnections();
    server.close();
  };
  t.after(() => {
    stop();
    rmSync(dir, { recursive: true, force: true });
  });

  const pair = (proof) => fetch(`${base}/api/pair`, { method: 'POST', body: JSON.stringify(proof) });
  const board = await listen(`${base}/events/board`);
  if (token === undefined) token = (await (await pair({ code: CODE })).json()).token;

  const post = (body, givenToken = token) =>
    fetch(`${base}/api/action`, {
      method: 'POST',
      headers: { 'X-Quiz-Token': givenToken },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  const act = async (type, details = {}) => {
    const response = await post({ type, ...details });
    assert.equal(response.status, 200, `${type}: ${await response.clone().text()}`);
  };
  return { base, dir, file, generator, post, act, stop, pair, token, board };
}

// Collects every message, so tests can search all that was ever sent.
async function listen(url) {
  const response = await fetch(url);
  assert.equal(response.status, 200);
  const channel = { raw: '', get state() { return JSON.parse(channel.raw.match(/^data: .*$/gm).at(-1).slice(6)); } };
  const decoder = new TextDecoder();
  (async () => {
    try {
      for await (const chunk of response.body) channel.raw += decoder.decode(chunk, { stream: true });
    } catch {
      // The server closed the connection at the end of the test.
    }
  })();
  await until(() => channel.raw.includes('data: '));
  return channel;
}

async function until(condition) {
  for (let i = 0; i < 200; i += 1) {
    if (condition()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.fail('Timed out waiting');
}

const quizmasterUrl = (quiz) => `${quiz.base}/events/quizmaster?token=${quiz.token}`;

async function addPlayers(quiz) {
  await quiz.act('addPlayer', { name: 'Alma', birthYear: 1987 });
  await quiz.act('addPlayer', { name: 'Bo', birthYear: 2019 });
  await quiz.act('startRound');
}

test('the board never receives birth years, ages, notes or unrevealed answers', async (t) => {
  const quiz = await startQuiz(t);
  await addPlayers(quiz);
  await quiz.act('chooseCategory', { playerId: 'p1', title: 'Dyr' });
  await quiz.act('chooseCategory', { playerId: 'p2', title: 'Biler' });
  quiz.generator.calls[0].resolve(questionsFor('Dyr'));
  quiz.generator.calls[1].reject(new GeneratorError('Hemmelig fejl'));
  await until(() => quiz.board.state.categories[0]?.status === 'ready');
  await quiz.act('chooseCategory', { playerId: 'p2', title: 'Biler' });
  quiz.generator.calls[2].resolve(questionsFor('Biler'));
  await until(() => quiz.board.state.categories[1]?.status === 'ready');
  await quiz.act('beginPlay');
  await quiz.act('openQuestion', { categoryId: quiz.board.state.categories[0].id, points: 200 });
  await until(() => quiz.board.state.current);

  assert.match(quiz.board.raw, /Dyr spørgsmål 200/);
  assert.doesNotMatch(quiz.board.raw, /Dyr spørgsmål [1345]00/, 'unopened questions');
  await quiz.act('markAnswer', { isRight: false });
  await until(() => quiz.board.state.current.stage === 'steal');
  assert.doesNotMatch(quiz.board.raw, /svar \d/, 'unrevealed answers');

  await quiz.act('revealAnswer');
  await until(() => quiz.board.state.current.answer);
  assert.equal(quiz.board.state.current.answer, 'Dyr svar 200');
  assert.doesNotMatch(quiz.board.raw, /birthYear|"age"|1987|2019|43|note|Hemmelig/);
});

test('only the phone of the quizmaster gets in, and it gets answers and ages', async (t) => {
  const quiz = await startQuiz(t);
  for (const url of ['/events/quizmaster', '/events/quizmaster?token=XXXXXX', `/events/quizmaster?token=${CODE}`]) {
    assert.equal((await fetch(quiz.base + url)).status, 401);
  }
  assert.equal((await quiz.post({ type: 'startRound' }, 'XXXXXX')).status, 401);
  await addPlayers(quiz);
  await quiz.act('chooseSample', { playerId: 'p1', title: 'Dyr' });
  const { state } = await listen(quizmasterUrl(quiz));
  assert.equal(state.players[0].age, 43);
  assert.equal(state.categories[0].questions[0].answer, 'Giraffen');
  assert.ok(state.sampleTitles.includes('Dyr'));
});

test('the generator gets the age and earlier questions, but no names or birth years', async (t) => {
  const quiz = await startQuiz(t);
  await addPlayers(quiz);
  await quiz.act('chooseSample', { playerId: 'p2', title: 'Dyr' });
  await quiz.act('chooseCategory', { playerId: 'p1', title: 'Biler' });
  const { details } = quiz.generator.calls[0];
  assert.deepEqual(Object.keys(details).sort(), ['age', 'avoid', 'category']);
  assert.equal(details.age, 43);
  assert.ok(details.avoid.includes('Hvor mange ben har en edderkop?'));
  assert.doesNotMatch(JSON.stringify(details), /Alma|1987/);
});

test('a bad question can be replaced, and a failure is shown to the quizmaster', async (t) => {
  const quiz = await startQuiz(t);
  await addPlayers(quiz);
  await quiz.act('chooseSample', { playerId: 'p1', title: 'Dyr' });
  const quizmaster = await listen(quizmasterUrl(quiz));
  const question = () => quizmaster.state.categories[0].questions[0];
  const target = { categoryId: quizmaster.state.categories[0].id, points: 100 };

  await quiz.act('replaceQuestion', target);
  quiz.generator.calls[0].reject(new GeneratorError('Øv'));
  await until(() => question().replaceError === 'Øv');
  await quiz.act('replaceQuestion', target);
  quiz.generator.calls[1].resolve({ points: 100, question: 'Nyt?', answer: 'Ja', note: '' });
  await until(() => question().question === 'Nyt?');
  assert.equal(question().replacing, false);
});

test('two players cannot have the same sample category', async (t) => {
  const quiz = await startQuiz(t);
  await addPlayers(quiz);
  await quiz.act('chooseSample', { playerId: 'p1', title: 'Dyr' });
  await quiz.act('chooseSample', { playerId: 'p1', title: 'Dyr' });
  assert.equal((await quiz.post({ type: 'chooseSample', playerId: 'p2', title: 'Dyr' })).status, 400);
});

test('a failed save refuses an action, but does not lose generated questions', async (t) => {
  const quiz = await startQuiz(t);
  await addPlayers(quiz);
  await quiz.act('chooseCategory', { playerId: 'p1', title: 'Dyr' });
  t.mock.method(console, 'error', () => {});
  mkdirSync(`${quiz.file}.tmp`); // Makes writing the temporary file fail.
  assert.equal((await quiz.post({ type: 'endGame' })).status, 500);
  assert.equal(quiz.board.state.phase, 'choosing');
  quiz.generator.calls[0].resolve(questionsFor('Dyr'));
  await until(() => quiz.board.state.categories[0].status === 'ready');
  rmdirSync(`${quiz.file}.tmp`);
  await quiz.act('chooseSample', { playerId: 'p2', title: 'Mad' });
  assert.equal(JSON.parse(readFileSync(quiz.file, 'utf8')).categories[0].status, 'ready');
});

test('the game survives a restart, and interrupted generation can be retried', async (t) => {
  const quiz = await startQuiz(t);
  await addPlayers(quiz);
  await quiz.act('chooseSample', { playerId: 'p1', title: 'Dyr' });
  await quiz.act('chooseCategory', { playerId: 'p2', title: 'Biler' });
  quiz.stop();
  const again = await startQuiz(t, { dir: quiz.dir, token: quiz.token });
  const { state } = await listen(quizmasterUrl(again));
  assert.deepEqual(state.players.map((p) => p.name), ['Alma', 'Bo']);
  assert.deepEqual(state.categories.map((c) => c.status), ['ready', 'failed']);
});

test('an unreadable saved game is kept, and a new one is started', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'quiz-'));
  writeFileSync(join(dir, 'game.json'), '{ oops');
  t.mock.method(console, 'error', () => {});
  const quiz = await startQuiz(t, { dir });
  assert.equal(quiz.board.state.phase, 'setup');
  const backup = readdirSync(dir).find((name) => name.includes('ubrugelig'));
  assert.equal(readFileSync(join(dir, backup), 'utf8'), '{ oops');
});

test('bad requests are refused without changing the game', async (t) => {
  const quiz = await startQuiz(t);
  const bodies = ['nonsense', 'null', '{}', '{"type":"constructor"}', '{"type":"addPlayer"}', '"x"', 'x'.repeat(20_000)];
  for (const body of bodies) {
    const response = await quiz.post(body);
    assert.equal(response.status, 400, body.slice(0, 30));
    assert.ok((await response.json()).error);
  }
  for (const path of ['/data/game.json', '/../package.json', '/src/index.js', '/constructor']) {
    assert.equal((await fetch(quiz.base + path)).status, 404);
  }
  assert.deepEqual(quiz.board.state.players, []);
});

test('undo goes through the server, and the board hides the answer again', async (t) => {
  const quiz = await startQuiz(t);
  await addPlayers(quiz);
  await quiz.act('chooseSample', { playerId: 'p1', title: 'Dyr' });
  await quiz.act('chooseSample', { playerId: 'p2', title: 'Mad' });
  await quiz.act('beginPlay');
  await quiz.act('openQuestion', { categoryId: quiz.board.state.categories[0].id, points: 100 });
  await quiz.act('markAnswer', { isRight: true });
  await until(() => quiz.board.state.current?.answer);
  const quizmaster = await listen(quizmasterUrl(quiz));
  assert.deepEqual(quizmaster.state.undo, { playerId: 'p1', isRight: true });
  await quiz.act('undoMark');
  await until(() => quiz.board.state.current.stage === 'answering');
  assert.equal(quiz.board.state.current.answer, null);
  assert.equal(quiz.board.state.players[0].score, 0);
  assert.equal((await quiz.post({ type: 'undoMark' })).status, 400);
});

test('a new phone disconnects the old one', async (t) => {
  const quiz = await startQuiz(t);
  const old = await fetch(quizmasterUrl(quiz));
  await quiz.act('startChangingPhone');
  await until(() => quiz.board.state.invitation);
  assert.equal((await quiz.pair({ ticket: 'wrong' })).status, 401);
  assert.equal((await quiz.post({ type: 'startRound' })).status, 400, 'the old phone still works');

  const { token } = await (await quiz.pair({ code: CODE.toLowerCase() })).json();
  await old.text(); // Only ends when the server closes the connection.
  assert.equal((await quiz.post({ type: 'startRound' })).status, 401);
  assert.equal((await quiz.post({ type: 'startRound' }, token)).status, 400);
  await until(() => quiz.board.state.invitation === null);
});

test('the board gets a QR code, but never the code or the token', async (t) => {
  const quiz = await startQuiz(t, { token: null });
  await until(() => quiz.board.state.invitation?.qr);
  assert.equal(quiz.board.state.invitation.address, `${ADDRESS}/quizmaster`);
  const { token } = await (await quiz.pair({ code: CODE })).json();
  await until(() => quiz.board.state.invitation === null);
  assert.ok(!quiz.board.raw.includes(CODE) && !quiz.board.raw.includes(token));
  assert.ok(!readFileSync(join(quiz.dir, 'phone.json'), 'utf8').includes(token), 'only a hash is saved');
});

test('bad pairing requests are refused', async (t) => {
  const quiz = await startQuiz(t, { token: null });
  for (const proof of [null, {}, 'x', { ticket: null }, { ticket: '' }, { code: ['ABC234'] }, { code: 'XXXXXX' }]) {
    assert.equal((await quiz.pair(proof)).status, 401, JSON.stringify(proof));
  }
});
