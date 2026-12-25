// What each page is allowed to know. The board is a shared screen, so its view
// lists every field explicitly: nothing reaches it just by being in the game.

import { ageOf, winners } from './rules.js';

export function boardView(game, invitation = null) {
  return {
    invitation,
    phase: game.phase,
    round: game.round,
    turnPlayerId: game.turnPlayerId,
    players: game.players.map(({ id, name, score }) => ({ id, name, score })),
    categories: game.categories.map(({ id, ownerId, title, status, questions }) => ({
      id,
      ownerId,
      title,
      status,
      questions: questions.map(({ points, closed }) => ({ points, closed })),
    })),
    current: game.current && boardQuestion(game),
    winnerIds: game.phase === 'finished' ? winners(game).map((p) => p.id) : [],
  };
}

function boardQuestion({ categories, current }) {
  const category = categories.find((c) => c.id === current.categoryId);
  const { question, answer } = category.questions.find((q) => q.points === current.points);
  return {
    categoryId: category.id,
    points: current.points,
    question,
    answer: current.stage === 'revealed' ? answer : null,
    stage: current.stage,
    answeringId: current.answeringId,
    triedIds: current.triedIds,
    interestedIds: current.interestedIds,
    winnerId: current.winnerId,
    award: current.award,
    ownCategoryBonus: current.ownCategoryBonus,
  };
}

export function quizmasterView(game, currentYear, sampleTitles, isChangingPhone = false) {
  const { askedQuestions, nextId, version, undo, ...rest } = game;
  return {
    ...rest,
    undo: undo ? { playerId: undo.current.answeringId, isRight: undo.isRight } : null,
    isChangingPhone,
    players: game.players.map((p) => ({ ...p, age: ageOf(p, currentYear) })),
    winnerIds: game.phase === 'finished' ? winners(game).map((p) => p.id) : [],
    currentYear,
    sampleTitles,
  };
}
