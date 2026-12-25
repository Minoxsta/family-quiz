import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { GeneratorError, createClaudeGenerator, validateQuestions } from '../src/generator.js';
import { MAX_CATEGORY_LENGTH, POINTS } from '../src/rules.js';
import { SAMPLE_CATEGORIES } from '../src/samples.js';
import { questionsFor } from './helpers.js';

const command = fileURLToPath(new URL('./fixtures/fake-claude.js', import.meta.url));
const generator = createClaudeGenerator({ command });
const details = (category) => ({ category, age: 40, avoid: ['Gammelt?'] });
const generatorError = (pattern) => (e) => e instanceof GeneratorError && pattern.test(e.message);

test('generates a whole category in point order', async () => {
  const questions = await generator.generateCategory(details('Dyr'));
  assert.deepEqual(questions.map((q) => q.points), POINTS);
  assert.equal(questions[0].question, 'Q100');
});

test('generates a single replacement question', async () => {
  assert.equal((await generator.generateQuestion(300, details('Dyr'))).points, 300);
});

test('passes free text through unharmed, without a shell or an API key', async (t) => {
  process.env.ANTHROPIC_API_KEY = 'test';
  t.after(() => delete process.env.ANTHROPIC_API_KEY);
  const category = '$(touch x); `id` "æøå" --model';
  const [{ note }] = await generator.generateCategory(details(category));
  const { prompt, hasApiKey } = JSON.parse(note);
  assert.ok(prompt.includes(JSON.stringify(category)));
  assert.match(prompt, /age: 40/);
  assert.match(prompt, /Gammelt\?/);
  assert.equal(hasApiKey, false);
});

test('reports failures in a way the quizmaster can act on', async () => {
  await assert.rejects(generator.generateCategory(details('fejler')), generatorError(/Not logged in/));
  await assert.rejects(generator.generateCategory(details('vrøvl')), generatorError(/fejl/));
  const missing = createClaudeGenerator({ command: '/no/such/claude' });
  await assert.rejects(missing.generateCategory(details('Dyr')), generatorError(/ikke installeret/));
  const impatient = createClaudeGenerator({ command, timeoutMs: 300 });
  await assert.rejects(impatient.generateCategory(details('hænger')), generatorError(/for længe/));
});

test('refuses output that is not one complete question per point value', () => {
  const good = questionsFor('Dyr');
  const bad = [
    undefined,
    {},
    { questions: good.slice(1) },
    { questions: [...good, good[0]] },
    { questions: [good[0], ...good.slice(0, 4)] },
    { questions: good.with(2, { ...good[2], answer: ' ' }) },
    { questions: good.with(2, { ...good[2], note: null }) },
    { questions: good.with(2, { ...good[2], question: 'x'.repeat(1000) }) },
  ];
  for (const output of bad) assert.throws(() => validateQuestions(output, POINTS), GeneratorError);
  assert.deepEqual(validateQuestions({ questions: good }, POINTS), good);
});

test('the sample categories are valid and unique', () => {
  for (const { title, questions } of SAMPLE_CATEGORIES) {
    assert.ok(title.length <= MAX_CATEGORY_LENGTH);
    assert.deepEqual(validateQuestions({ questions }, POINTS), questions);
  }
  assert.equal(new Set(SAMPLE_CATEGORIES.map((c) => c.title)).size, SAMPLE_CATEGORIES.length);
});
