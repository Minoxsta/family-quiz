import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as rules from '../src/rules.js';
import { YEAR, categoryOf, chooseAll, gameInPlay, gameWithPlayers, player, questionsFor } from './helpers.js';

const first = () => 0;
const last = () => 0.999;
const ruleError = (pattern) => (error) => error instanceof rules.RuleError && pattern.test(error.message);

function openOwn(game, ownerId, points = 100) {
  return rules.openQuestion(game, categoryOf(game, ownerId), points);
}
function wantToSteal(game, ...ids) {
  return ids.reduce((g, id) => rules.setInterested(g, id, true), game);
}

test('players need a unique name and a sensible birth year', () => {
  const game = gameWithPlayers(['Alma']);
  const add = (name, birthYear) => () => rules.addPlayer(game, { name, birthYear }, YEAR);
  assert.throws(add('  ', 1990), ruleError(/navn/));
  assert.throws(add('alma', 1990), ruleError(/allerede/));
  assert.throws(add('Bo', 1899), ruleError(/fødselsår/));
  assert.throws(add('Bo', YEAR + 1), ruleError(/fødselsår/));
  assert.throws(add('Bo', '1990'), ruleError(/fødselsår/));
  assert.equal(add(' Bo ', YEAR)().players[1].name, 'Bo');
});

test('age is the current year minus the birth year', () => {
  assert.equal(rules.ageOf({ birthYear: 1990 }, 2030), 40);
});

test('players can be edited at any time but only added or removed before the game', () => {
  let game = gameInPlay();
  game = rules.editPlayer(game, 'p1', { name: 'Asta', birthYear: 2000 }, YEAR);
  assert.equal(player(game, 'p1').name, 'Asta');
  assert.throws(() => rules.removePlayer(game, 'p1'), rules.RuleError);
  assert.throws(() => rules.addPlayer(game, { name: 'Dan', birthYear: 2000 }, YEAR), rules.RuleError);
});

test('a round needs at least two players and a ready category for each', () => {
  assert.throws(() => rules.startRound(gameWithPlayers(['Alma']), first), ruleError(/mindst 2/));
  let game = rules.startRound(gameWithPlayers(), first);
  assert.throws(() => rules.beginPlay(game), ruleError(/Alle spillere/));
  game = rules.chooseCategory(chooseAll(game), 'p2', 'Noget andet');
  assert.throws(() => rules.beginPlay(game), ruleError(/Alle spillere/));
});

test('a category must have exactly one question for each point value', () => {
  const game = rules.chooseCategory(rules.startRound(gameWithPlayers(), first), 'p1', 'Dyr');
  const id = categoryOf(game, 'p1');
  const questions = questionsFor('Dyr');
  assert.throws(() => rules.categoryReady(game, id, questions.slice(1)), rules.RuleError);
  assert.throws(() => rules.categoryReady(game, id, [questions[0], ...questions.slice(0, 4)]), rules.RuleError);
  const ready = rules.categoryReady(game, id, questions.toReversed());
  assert.deepEqual(ready.categories[0].questions.map((q) => q.points), rules.POINTS);
});

test('choosing again makes a late result for the first choice fail', () => {
  const once = rules.chooseCategory(rules.startRound(gameWithPlayers(), first), 'p1', 'Dyr');
  const twice = rules.chooseCategory(once, 'p1', 'Biler');
  assert.equal(twice.categories.length, 1);
  assert.throws(() => rules.categoryReady(twice, categoryOf(once, 'p1'), questionsFor('Dyr')), rules.RuleError);
});

test('a failed category can be tried again', () => {
  let game = rules.chooseCategory(rules.startRound(gameWithPlayers(), first), 'p1', 'Dyr');
  game = rules.categoryFailed(game, categoryOf(game, 'p1'), 'Øv');
  assert.equal(game.categories[0].status, 'failed');
  game = rules.chooseCategory(game, 'p1', 'Dyr');
  assert.equal(game.categories[0].status, 'generating');
});

test('a right answer in another category gives the plain points', () => {
  const game = rules.markAnswer(openOwn(gameInPlay(), 'p2', 300), true);
  assert.equal(player(game, 'p1').score, 300);
  assert.equal(game.current.stage, 'revealed');
});

test('a right answer in your own category gives 50% extra', () => {
  const game = rules.markAnswer(openOwn(gameInPlay(), 'p1', 300), true);
  assert.equal(player(game, 'p1').score, 450);
  assert.equal(game.current.ownCategoryBonus, true);
});

test('the own category bonus also applies to steals, with full points', () => {
  let game = rules.markAnswer(openOwn(gameInPlay(), 'p2', 500), false);
  game = rules.markAnswer(rules.drawStealer(wantToSteal(game, 'p2'), first), true);
  assert.deepEqual(game.players.map((p) => p.score), [0, 750, 0]);
});

test('a wrong answer costs nothing and opens the question for steals', () => {
  const game = rules.markAnswer(openOwn(gameInPlay(), 'p1'), false);
  assert.equal(player(game, 'p1').score, 0);
  assert.equal(game.current.stage, 'steal');
  assert.deepEqual(rules.playersWhoCanSteal(game).map((p) => p.id), ['p2', 'p3']);
  assert.throws(() => rules.setInterested(game, 'p1', true), ruleError(/allerede svaret/));
});

test('the interested player with fewest steal attempts goes first', () => {
  let game = rules.markAnswer(openOwn(gameInPlay(), 'p1'), false);
  game = wantToSteal(game, 'p2', 'p3');
  game.players[1].stealAttempts = 2;
  game.players[2].stealAttempts = 1;
  for (const random of [first, last]) {
    assert.equal(rules.drawStealer(game, random).current.answeringId, 'p3');
  }
  game = rules.setInterested(game, 'p3', false);
  assert.equal(rules.drawStealer(game, first).current.answeringId, 'p2');
});

test('ties between stealers are drawn at random', () => {
  const game = wantToSteal(rules.markAnswer(openOwn(gameInPlay(), 'p1'), false), 'p3', 'p2');
  assert.equal(rules.drawStealer(game, first).current.answeringId, 'p2');
  assert.equal(rules.drawStealer(game, last).current.answeringId, 'p3');
});

test('only steals count as steal attempts', () => {
  let game = rules.markAnswer(openOwn(gameInPlay(), 'p1'), false);
  game = rules.drawStealer(wantToSteal(game, 'p2', 'p3'), first);
  assert.deepEqual(game.players.map((p) => p.stealAttempts), [0, 1, 0]);
});

test('after a wrong steal the others are still interested, and all wrong reveals the answer', () => {
  let game = rules.markAnswer(openOwn(gameInPlay(), 'p1'), false);
  game = rules.markAnswer(rules.drawStealer(wantToSteal(game, 'p2', 'p3'), first), false);
  assert.equal(game.current.stage, 'steal');
  assert.deepEqual(game.current.interestedIds, ['p3']);
  game = rules.markAnswer(rules.drawStealer(game, first), false);
  assert.equal(game.current.stage, 'revealed');
  assert.equal(game.current.winnerId, null);
});

test('the answer can be revealed when nobody is interested, but a draw needs somebody', () => {
  const game = rules.markAnswer(openOwn(gameInPlay(), 'p1'), false);
  assert.throws(() => rules.drawStealer(game, first), ruleError(/mindst én/));
  assert.equal(rules.revealAnswer(game).current.stage, 'revealed');
});

test('the turn passes to the player after the chooser, whoever won the steal', () => {
  let game = rules.markAnswer(openOwn(gameInPlay(), 'p1'), false);
  game = rules.markAnswer(rules.drawStealer(wantToSteal(game, 'p3'), first), true);
  game = rules.closeQuestion(game);
  assert.equal(game.turnPlayerId, 'p2');
});

test('actions out of order are refused', () => {
  const game = gameInPlay();
  assert.throws(() => rules.markAnswer(game, true), rules.RuleError);
  assert.throws(() => rules.closeQuestion(game), rules.RuleError);
  const open = openOwn(game, 'p1');
  assert.throws(() => openOwn(open, 'p2'), rules.RuleError);
  assert.throws(() => rules.revealAnswer(open), rules.RuleError);
  assert.throws(() => rules.endGame(open), rules.RuleError);
  const closed = rules.closeQuestion(rules.markAnswer(open, true));
  assert.throws(() => openOwn(closed, 'p1'), ruleError(/allerede brugt/));
});

test('the starting player is drawn at random, and the order after that stays the same', () => {
  for (const [value, order] of [[0, ['p1', 'p2', 'p3']], [0.5, ['p2', 'p3', 'p1']], [0.999, ['p3', 'p1', 'p2']]]) {
    let game = gameInPlay(undefined, () => value);
    for (const [i, id] of order.entries()) {
      assert.equal(game.turnPlayerId, id);
      game = rules.closeQuestion(rules.markAnswer(openOwn(game, 'p1', rules.POINTS[i]), true));
    }
    assert.equal(game.turnPlayerId, order[0]);
  }
});

test('a round ends when the board is empty, and scores and turn carry into the next', () => {
  // Bo starts and 15 questions are played, so the turn is back at Bo.
  let game = gameInPlay(undefined, () => 0.5);
  for (const ownerId of ['p1', 'p2', 'p3']) {
    for (const points of rules.POINTS) {
      assert.equal(game.phase, 'playing');
      game = rules.closeQuestion(rules.markAnswer(openOwn(game, ownerId, points), true));
    }
  }
  assert.equal(game.phase, 'roundOver');
  const scores = game.players.map((p) => p.score);
  for (const random of [first, last]) {
    assert.equal(rules.startRound(game, random).turnPlayerId, 'p2', 'round 2 does not draw again');
  }
  game = rules.startRound(game, first);
  assert.equal(game.round, 2);
  assert.deepEqual(game.categories, []);
  assert.deepEqual(game.players.map((p) => p.score), scores);
});

test('highest score wins and ties are shared', () => {
  const game = rules.endGame(gameInPlay());
  game.players[0].score = 400;
  game.players[2].score = 400;
  assert.deepEqual(rules.winners(game).map((p) => p.id), ['p1', 'p3']);
});

test('a new game keeps players and asked questions but resets the scores', () => {
  let game = rules.closeQuestion(rules.markAnswer(openOwn(gameInPlay(), 'p1'), true));
  game = rules.newGame(rules.endGame(game));
  assert.equal(game.phase, 'setup');
  assert.deepEqual(game.players.map((p) => p.score), [0, 0, 0]);
  assert.deepEqual(game.askedQuestions, ['Alma spørgsmål 100']);
});

test('a new game with the same players draws the starting player again', () => {
  const game = rules.newGame(rules.endGame(gameInPlay()));
  assert.equal(game.turnPlayerId, null);
  assert.equal(rules.startRound(game, first).turnPlayerId, 'p1');
  assert.equal(rules.startRound(game, last).turnPlayerId, 'p3');
});

test('a question can be replaced until somebody has answered it', () => {
  let game = openOwn(gameInPlay(), 'p1');
  const id = categoryOf(game, 'p1');
  const replacement = { points: 100, question: 'Nyt?', answer: 'Ja', note: '' };
  game = rules.startReplacing(game, id, 100);
  const replaced = rules.replaceQuestion(game, id, 100, replacement);
  assert.equal(rules.findQuestion(replaced, id, 100).question, 'Nyt?');
  assert.deepEqual(replaced.askedQuestions, ['Alma spørgsmål 100', 'Nyt?']);

  const answered = rules.markAnswer(game, false);
  assert.throws(() => rules.replaceQuestion(answered, id, 100, replacement), ruleError(/længere/));
  assert.throws(() => rules.startReplacing(answered, id, 100), ruleError(/længere/));
});

test('work interrupted by a restart is marked as failed', () => {
  let game = rules.startReplacing(chooseAll(rules.startRound(gameWithPlayers(), first)), 'c4', 100);
  game = rules.failInterruptedWork(rules.chooseCategory(game, 'p2', 'Dyr'), 'Genstartet');
  assert.equal(rules.findQuestion(game, 'c4', 100).replaceError, 'Genstartet');
  assert.equal(game.categories[1].status, 'failed');
});

test('rules never change the game they are given', () => {
  const game = gameInPlay();
  const before = structuredClone(game);
  rules.markAnswer(openOwn(game, 'p1'), true);
  assert.deepEqual(game, before);
});

test('undo restores points, turn and steals from before the last mark', () => {
  const opened = openOwn(gameInPlay(), 'p1');
  assert.throws(() => rules.undoMark(opened), ruleError(/fortryde/));
  for (const isRight of [true, false]) {
    const undone = rules.undoMark(rules.markAnswer(opened, isRight));
    assert.deepEqual(undone, opened);
    assert.throws(() => rules.undoMark(undone), ruleError(/fortryde/), 'only one step');
  }

  let game = rules.setInterested(rules.markAnswer(opened, false), 'p2', true);
  game = rules.drawStealer(game, () => 0);
  assert.deepEqual(rules.undoMark(game), opened, 'also after a stealer was drawn');

  const closed = rules.undoMark(rules.closeQuestion(rules.markAnswer(game, true)));
  assert.equal(player(closed, 'p2').score, 0);
  assert.equal(player(closed, 'p2').stealAttempts, 1, 'the steal itself still counts');
  assert.equal(closed.current.answeringId, 'p2');
  assert.equal(closed.turnPlayerId, 'p1');
  assert.equal(rules.findQuestion(closed, categoryOf(closed, 'p1'), 100).closed, false);
});

test('undo keeps later name changes, and ends when the next question is opened', () => {
  let game = rules.closeQuestion(rules.markAnswer(openOwn(gameInPlay(), 'p1'), true));
  const renamed = rules.undoMark(rules.editPlayer(game, 'p1', { name: 'Asta', birthYear: 1981 }, YEAR));
  assert.equal(player(renamed, 'p1').name, 'Asta');
  assert.equal(rules.undoMark(rules.endGame(game)).phase, 'playing');
  game = openOwn(game, 'p2');
  assert.throws(() => rules.undoMark(game), ruleError(/fortryde/));
});
