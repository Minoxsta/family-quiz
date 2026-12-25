// Holds the one running game: applies the quizmaster's actions, saves every
// change, and starts question generation in the background.

import { GeneratorError } from './generator.js';
import * as rules from './rules.js';
import { SAMPLE_CATEGORIES } from './samples.js';

export function createSession({ store, generator, onChange, random = Math.random, now = () => new Date() }) {
  const currentYear = () => now().getFullYear();
  const saved = store.load();
  let game = saved
    ? rules.failInterruptedWork(saved, 'Serveren blev genstartet. Prøv igen.')
    : rules.createGame();

  function update(next) {
    // Save first: if that fails, the game stays as the pages show it.
    store.save(next);
    game = next;
    onChange();
  }

  // Applies a background result, unless the game has moved on from it.
  function applyLate(change) {
    let next;
    try {
      next = change(game);
    } catch (error) {
      if (!(error instanceof rules.RuleError)) console.error(error);
      return;
    }
    try {
      update(next);
    } catch (error) {
      // Nobody can repeat this step, so keep it; the next change saves it too.
      console.error(error);
      game = next;
      onChange();
    }
  }

  function failureMessage(error) {
    if (error instanceof GeneratorError) return error.message;
    console.error(error);
    return 'Der skete en uventet fejl. Prøv igen.';
  }

  function generationDetails(category) {
    const onBoard = game.categories.flatMap((c) => c.questions.map((q) => q.question));
    return {
      category: category.title,
      age: rules.ageOf(rules.findPlayer(game, category.ownerId), currentYear()),
      avoid: [...new Set([...game.askedQuestions, ...onBoard])],
    };
  }

  async function generateCategory(playerId) {
    const category = game.categories.find((c) => c.ownerId === playerId);
    try {
      const questions = await generator.generateCategory(generationDetails(category));
      applyLate((g) => rules.categoryReady(g, category.id, questions));
    } catch (error) {
      const message = failureMessage(error);
      applyLate((g) => rules.categoryFailed(g, category.id, message));
    }
  }

  async function generateReplacement(categoryId, points) {
    try {
      const details = generationDetails(rules.findCategory(game, categoryId));
      const question = await generator.generateQuestion(points, details);
      applyLate((g) => rules.replaceQuestion(g, categoryId, points, question));
    } catch (error) {
      const message = failureMessage(error);
      applyLate((g) => rules.replacingFailed(g, categoryId, points, message));
    }
  }

  const actions = {
    addPlayer: (a) => update(rules.addPlayer(game, a, currentYear())),
    editPlayer: (a) => update(rules.editPlayer(game, a.playerId, a, currentYear())),
    removePlayer: (a) => update(rules.removePlayer(game, a.playerId)),
    startRound: () => update(rules.startRound(game, random)),
    chooseCategory(a) {
      update(rules.chooseCategory(game, a.playerId, a.title));
      generateCategory(a.playerId);
    },
    chooseSample(a) {
      const sample = SAMPLE_CATEGORIES.find((s) => s.title === a.title);
      if (!sample) throw new rules.RuleError('Den færdige kategori findes ikke.');
      const isTaken = game.categories.some((c) => c.title === sample.title && c.ownerId !== a.playerId);
      if (isTaken) throw new rules.RuleError('En anden spiller har allerede den kategori.');
      const chosen = rules.chooseCategory(game, a.playerId, sample.title);
      const { id } = chosen.categories.find((c) => c.ownerId === a.playerId);
      update(rules.categoryReady(chosen, id, sample.questions));
    },
    beginPlay: () => update(rules.beginPlay(game)),
    replaceQuestion(a) {
      update(rules.startReplacing(game, a.categoryId, a.points));
      generateReplacement(a.categoryId, a.points);
    },
    openQuestion: (a) => update(rules.openQuestion(game, a.categoryId, a.points)),
    markAnswer: (a) => update(rules.markAnswer(game, a.isRight)),
    undoMark: () => update(rules.undoMark(game)),
    setInterested: (a) => update(rules.setInterested(game, a.playerId, a.isInterested === true)),
    drawStealer: () => update(rules.drawStealer(game, random)),
    revealAnswer: () => update(rules.revealAnswer(game)),
    closeQuestion: () => update(rules.closeQuestion(game)),
    endGame: () => update(rules.endGame(game)),
    newGame: () => update(rules.newGame(game)),
  };

  return {
    get game() {
      return game;
    },
    currentYear,
    act(action) {
      if (!Object.hasOwn(actions, action?.type)) throw new rules.RuleError('Ukendt handling.');
      actions[action.type](action);
    },
  };
}
