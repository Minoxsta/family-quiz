import * as rules from '../src/rules.js';

export const YEAR = 2030;

export function questionsFor(label) {
  return rules.POINTS.map((points) => ({
    points,
    question: `${label} spørgsmål ${points}`,
    answer: `${label} svar ${points}`,
    note: `${label} note ${points}`,
  }));
}

// Players are p1, p2, ... and their categories are named after them.
export function gameWithPlayers(names = ['Alma', 'Bo', 'Cleo']) {
  return names.reduce(
    (game, name, i) => rules.addPlayer(game, { name, birthYear: 1981 + i * 11 }, YEAR),
    rules.createGame(),
  );
}

export function chooseAll(game) {
  for (const { id, name } of game.players) {
    game = rules.chooseCategory(game, id, `Kategori ${name}`);
    const category = game.categories.find((c) => c.ownerId === id);
    game = rules.categoryReady(game, category.id, questionsFor(name));
  }
  return game;
}

// p1 starts unless `random` draws somebody else.
export function gameInPlay(names, random = () => 0) {
  return rules.beginPlay(chooseAll(rules.startRound(gameWithPlayers(names), random)));
}

export const categoryOf = (game, playerId) =>
  game.categories.find((c) => c.ownerId === playerId).id;

export const player = (game, playerId) => game.players.find((p) => p.id === playerId);
