// Game rules as pure functions: every function takes a game and returns a new
// one, or throws a RuleError. No I/O, clock or hidden randomness in here.
// RuleError messages are shown on the quizmaster page, so they are in Danish.

export const POINTS = [100, 200, 300, 400, 500];
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const MAX_NAME_LENGTH = 20;
export const MAX_CATEGORY_LENGTH = 80;
const OWN_CATEGORY_FACTOR = 1.5;
const MAX_REMEMBERED_QUESTIONS = 300;

export class RuleError extends Error {}

function check(condition, message) {
  if (!condition) throw new RuleError(message);
}

function checkPhase(game, ...phases) {
  check(phases.includes(game.phase), 'Det kan man ikke på dette tidspunkt i spillet.');
}

// Lets the functions below edit a private copy instead of the caller's game.
function change(game, edit) {
  const copy = structuredClone(game);
  edit(copy);
  return copy;
}

export function createGame() {
  return {
    version: 1,
    // setup -> choosing -> playing -> roundOver -> choosing ... -> finished
    phase: 'setup',
    round: 0,
    nextId: 1,
    players: [],
    turnPlayerId: null,
    categories: [],
    current: null,
    askedQuestions: [],
    // What undoMark goes back to, or null.
    undo: null,
  };
}

// --- Lookups ---

export function findPlayer(game, playerId) {
  const player = game.players.find((p) => p.id === playerId);
  check(player, 'Spilleren findes ikke.');
  return player;
}

export function findCategory(game, categoryId) {
  const category = game.categories.find((c) => c.id === categoryId);
  check(category, 'Kategorien findes ikke.');
  return category;
}

export function findQuestion(game, categoryId, points) {
  const question = findCategory(game, categoryId).questions.find((q) => q.points === points);
  check(question, 'Spørgsmålet findes ikke.');
  return question;
}

export function ageOf(player, currentYear) {
  return currentYear - player.birthYear;
}

export function playersWhoCanSteal(game) {
  if (game.current?.stage !== 'steal') return [];
  return game.players.filter((p) => !game.current.triedIds.includes(p.id));
}

export function winners(game) {
  const best = Math.max(...game.players.map((p) => p.score));
  return game.players.filter((p) => p.score === best);
}

// --- Players ---

function validPlayer(game, { name, birthYear }, currentYear, ownId = null) {
  const cleanName = typeof name === 'string' ? name.trim() : '';
  check(cleanName.length > 0, 'Skriv et navn.');
  check(cleanName.length <= MAX_NAME_LENGTH, `Navnet må højst være ${MAX_NAME_LENGTH} tegn.`);
  const taken = game.players.some(
    (p) => p.id !== ownId && p.name.toLocaleLowerCase('da') === cleanName.toLocaleLowerCase('da'),
  );
  check(!taken, 'Der er allerede en spiller med det navn.');
  check(
    Number.isInteger(birthYear) && birthYear >= 1900 && birthYear <= currentYear,
    `Skriv et fødselsår mellem 1900 og ${currentYear}.`,
  );
  return { name: cleanName, birthYear };
}

export function addPlayer(game, details, currentYear) {
  checkPhase(game, 'setup');
  check(game.players.length < MAX_PLAYERS, `Der kan højst være ${MAX_PLAYERS} spillere.`);
  const valid = validPlayer(game, details, currentYear);
  return change(game, (g) => {
    g.players.push({ id: `p${g.nextId++}`, ...valid, score: 0, stealAttempts: 0 });
  });
}

export function editPlayer(game, playerId, details, currentYear) {
  findPlayer(game, playerId);
  const valid = validPlayer(game, details, currentYear, playerId);
  return change(game, (g) => Object.assign(findPlayer(g, playerId), valid));
}

export function removePlayer(game, playerId) {
  checkPhase(game, 'setup');
  findPlayer(game, playerId);
  return change(game, (g) => {
    g.players = g.players.filter((p) => p.id !== playerId);
  });
}

// --- Rounds ---

// The first round of a game draws who starts; later rounds keep the turn.
// `random` returns a number from 0 up to, but not including, 1.
export function startRound(game, random) {
  checkPhase(game, 'setup', 'roundOver');
  check(game.players.length >= MIN_PLAYERS, `Der skal være mindst ${MIN_PLAYERS} spillere.`);
  return change(game, (g) => {
    g.phase = 'choosing';
    g.round += 1;
    g.categories = [];
    g.current = null;
    g.undo = null;
    g.turnPlayerId ??= g.players[Math.floor(random() * g.players.length)].id;
  });
}

export function beginPlay(game) {
  checkPhase(game, 'choosing');
  const ready = game.players.every((p) =>
    game.categories.some((c) => c.ownerId === p.id && c.status === 'ready'),
  );
  check(ready, 'Alle spillere skal have en færdig kategori først.');
  return change(game, (g) => {
    g.phase = 'playing';
  });
}

export function endGame(game) {
  checkPhase(game, 'choosing', 'playing', 'roundOver');
  check(!game.current, 'Gør spørgsmålet færdigt først.');
  return change(game, (g) => {
    g.phase = 'finished';
    g.turnPlayerId = null;
  });
}

// Keeps the players and the questions they have already had.
export function newGame(game) {
  checkPhase(game, 'finished');
  return {
    ...createGame(),
    nextId: game.nextId,
    players: game.players.map((p) => ({ ...p, score: 0, stealAttempts: 0 })),
    askedQuestions: [...game.askedQuestions],
  };
}

// --- Categories ---

// Starts a category for a player, replacing any earlier choice this round.
// Its new id is what makes a late result for the earlier choice harmless.
export function chooseCategory(game, playerId, title) {
  checkPhase(game, 'choosing');
  findPlayer(game, playerId);
  const cleanTitle = typeof title === 'string' ? title.trim().replace(/\s+/g, ' ') : '';
  check(cleanTitle.length > 0, 'Skriv en kategori.');
  check(
    cleanTitle.length <= MAX_CATEGORY_LENGTH,
    `Kategorien må højst være ${MAX_CATEGORY_LENGTH} tegn.`,
  );
  return change(game, (g) => {
    const category = {
      id: `c${g.nextId++}`,
      ownerId: playerId,
      title: cleanTitle,
      status: 'generating',
      error: null,
      questions: [],
    };
    g.categories = g.players
      .map((p) => (p.id === playerId ? category : g.categories.find((c) => c.ownerId === p.id)))
      .filter(Boolean);
  });
}

export function categoryReady(game, categoryId, questions) {
  check(findCategory(game, categoryId).status === 'generating', 'Kategorien er allerede lavet.');
  const points = questions.map((q) => q.points).sort((a, b) => a - b);
  check(
    points.length === POINTS.length && points.every((p, i) => p === POINTS[i]),
    'Kategorien skal have ét spørgsmål for hver pointværdi.',
  );
  return change(game, (g) => {
    const category = findCategory(g, categoryId);
    category.status = 'ready';
    category.error = null;
    category.questions = questions
      .map((q) => newQuestion(q))
      .sort((a, b) => a.points - b.points);
  });
}

export function categoryFailed(game, categoryId, message) {
  check(findCategory(game, categoryId).status === 'generating', 'Kategorien er allerede lavet.');
  return change(game, (g) => {
    Object.assign(findCategory(g, categoryId), { status: 'failed', error: message });
  });
}

function newQuestion({ points, question, answer, note }) {
  return { points, question, answer, note, closed: false, replacing: false, replaceError: null };
}

// --- Replacing a bad question ---

// A question on the board can be replaced until somebody has tried to answer it.
function checkReplaceable(game, categoryId, points) {
  checkPhase(game, 'choosing', 'playing');
  const question = findQuestion(game, categoryId, points);
  const { current } = game;
  const isCurrent = current?.categoryId === categoryId && current.points === points;
  const untouched = !isCurrent || (current.stage === 'answering' && current.triedIds.length === 0);
  check(!question.closed && untouched, 'Spørgsmålet kan ikke skiftes ud længere.');
  return { question, isCurrent };
}

export function startReplacing(game, categoryId, points) {
  const { question } = checkReplaceable(game, categoryId, points);
  check(!question.replacing, 'Spørgsmålet er allerede ved at blive skiftet ud.');
  return change(game, (g) => {
    Object.assign(findQuestion(g, categoryId, points), { replacing: true, replaceError: null });
  });
}

export function replaceQuestion(game, categoryId, points, replacement) {
  const { question, isCurrent } = checkReplaceable(game, categoryId, points);
  check(question.replacing, 'Spørgsmålet er ikke ved at blive skiftet ud.');
  check(replacement.points === points, 'Det nye spørgsmål har en forkert pointværdi.');
  return change(game, (g) => {
    Object.assign(findQuestion(g, categoryId, points), newQuestion(replacement));
    // Remember the rejected question too, so it isn't generated again.
    remember(g, question.question);
    if (isCurrent) remember(g, replacement.question);
  });
}

export function replacingFailed(game, categoryId, points, message) {
  findQuestion(game, categoryId, points);
  return change(game, (g) => {
    Object.assign(findQuestion(g, categoryId, points), { replacing: false, replaceError: message });
  });
}

function remember(game, text) {
  if (game.askedQuestions.includes(text)) return;
  game.askedQuestions = [...game.askedQuestions, text].slice(-MAX_REMEMBERED_QUESTIONS);
}

// Work that was running when the server stopped will never finish.
export function failInterruptedWork(game, message) {
  return change(game, (g) => {
    for (const category of g.categories) {
      if (category.status === 'generating') {
        Object.assign(category, { status: 'failed', error: message });
      }
      for (const question of category.questions) {
        if (question.replacing) Object.assign(question, { replacing: false, replaceError: message });
      }
    }
  });
}

// --- Playing a question ---

export function openQuestion(game, categoryId, points) {
  checkPhase(game, 'playing');
  check(!game.current, 'Der er allerede et åbent spørgsmål.');
  const question = findQuestion(game, categoryId, points);
  check(!question.closed, 'Spørgsmålet er allerede brugt.');
  check(!question.replacing, 'Spørgsmålet er ved at blive skiftet ud.');
  return change(game, (g) => {
    g.undo = null;
    g.current = {
      categoryId,
      points,
      chooserId: g.turnPlayerId,
      // answering -> (steal -> answering)* -> revealed
      stage: 'answering',
      answeringId: g.turnPlayerId,
      triedIds: [],
      interestedIds: [],
      winnerId: null,
      award: 0,
      ownCategoryBonus: false,
    };
    remember(g, question.question);
  });
}

export function markAnswer(game, isRight) {
  check(game.current?.stage === 'answering', 'Der er ingen, der er ved at svare.');
  check(typeof isRight === 'boolean', 'Svaret skal være rigtigt eller forkert.');
  return change(game, (g) => {
    const { current } = g;
    const playerId = current.answeringId;
    g.undo = {
      isRight,
      current: structuredClone(current),
      turnPlayerId: g.turnPlayerId,
      players: g.players.map(({ id, score, stealAttempts }) => ({ id, score, stealAttempts })),
    };
    current.triedIds.push(playerId);
    current.answeringId = null;

    if (isRight) {
      current.ownCategoryBonus = findCategory(g, current.categoryId).ownerId === playerId;
      current.award = current.points * (current.ownCategoryBonus ? OWN_CATEGORY_FACTOR : 1);
      current.winnerId = playerId;
      current.stage = 'revealed';
      findPlayer(g, playerId).score += current.award;
      return;
    }
    current.interestedIds = current.interestedIds.filter((id) => id !== playerId);
    const everyoneTried = current.triedIds.length === g.players.length;
    current.stage = everyoneTried ? 'revealed' : 'steal';
  });
}

// Goes back to just before the last "right" or "wrong". That is possible until
// the next question is opened, also when the round or the game has ended.
// Names, categories and other questions keep any later changes.
export function undoMark(game) {
  check(game.undo, 'Der er ikke noget at fortryde.');
  return change(game, (g) => {
    const { current, turnPlayerId, players } = g.undo;
    for (const { id, ...before } of players) Object.assign(findPlayer(g, id), before);
    findQuestion(g, current.categoryId, current.points).closed = false;
    Object.assign(g, { phase: 'playing', current, turnPlayerId, undo: null });
  });
}

export function setInterested(game, playerId, isInterested) {
  check(game.current?.stage === 'steal', 'Der kan ikke stjæles lige nu.');
  findPlayer(game, playerId);
  check(!game.current.triedIds.includes(playerId), 'Spilleren har allerede svaret.');
  return change(game, (g) => {
    const others = g.current.interestedIds.filter((id) => id !== playerId);
    g.current.interestedIds = isInterested ? [...others, playerId] : others;
  });
}

// Fewest steal attempts in the whole game goes first; ties are drawn at random.
// `random` returns a number from 0 up to, but not including, 1.
export function drawStealer(game, random) {
  check(game.current?.stage === 'steal', 'Der kan ikke stjæles lige nu.');
  const interested = game.players.filter((p) => game.current.interestedIds.includes(p.id));
  check(interested.length > 0, 'Vælg mindst én, der vil stjæle.');
  const fewest = Math.min(...interested.map((p) => p.stealAttempts));
  const candidates = interested.filter((p) => p.stealAttempts === fewest);
  const drawn = candidates[Math.floor(random() * candidates.length)];
  return change(game, (g) => {
    g.current.stage = 'answering';
    g.current.answeringId = drawn.id;
    g.current.interestedIds = g.current.interestedIds.filter((id) => id !== drawn.id);
    findPlayer(g, drawn.id).stealAttempts += 1;
  });
}

export function revealAnswer(game) {
  check(game.current?.stage === 'steal', 'Svaret kan ikke vises lige nu.');
  return change(game, (g) => {
    g.current.stage = 'revealed';
    g.current.interestedIds = [];
  });
}

// Closes a revealed question and passes the turn on from the player who chose it.
export function closeQuestion(game) {
  check(game.current?.stage === 'revealed', 'Spørgsmålet er ikke færdigt endnu.');
  return change(game, (g) => {
    const { categoryId, points, chooserId } = g.current;
    findQuestion(g, categoryId, points).closed = true;
    const chooserIndex = g.players.findIndex((p) => p.id === chooserId);
    g.turnPlayerId = g.players[(chooserIndex + 1) % g.players.length].id;
    g.current = null;
    if (g.categories.every((c) => c.questions.every((q) => q.closed))) g.phase = 'roundOver';
  });
}
