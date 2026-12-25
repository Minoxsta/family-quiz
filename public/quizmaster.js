// The quizmaster's phone: sets up the game, sees the answers and judges them.
// Buttons and forms name their action in data-action, with data-details as JSON.

import { connect, formatPoints, html, listNames, render } from './shared.js';

const TOKEN_KEY = 'quiz-token';
// Ignores the second tap of a double tap, which would hit whatever came next.
const TAP_PAUSE_MS = 400;
const REQUEST_TIMEOUT_MS = 8000;

const app = document.getElementById('app');
const offline = document.getElementById('offline');
const errorBox = document.getElementById('error');
let token = localStorage.getItem(TOKEN_KEY);
let blockedUntil = 0;
let disconnect = () => {};

window.addEventListener('hashchange', open);
open();

// The QR code on the board opens this page with a one-time ticket after the #.
async function open() {
  const ticket = location.hash.slice(1);
  if (ticket) {
    history.replaceState(null, '', location.pathname);
    const problem = await pair({ ticket });
    if (!problem) return;
    if (!token) return showLogin(`${problem} Er du quizmasteren, så skriv koden fra computeren.`);
  }
  if (token) start();
  else showLogin();
}

// Makes this the quizmaster's phone. Returns a message if that failed.
async function pair(proof) {
  try {
    const response = await fetch('/api/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(proof),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const result = await response.json();
    if (!response.ok) return result.error;
    token = result.token;
    localStorage.setItem(TOKEN_KEY, token);
    start();
    return null;
  } catch {
    return 'Der er ikke forbindelse til spillet.';
  }
}

function start() {
  disconnect();
  disconnect = connect(`/events/quizmaster?token=${encodeURIComponent(token)}`, {
    onState: (game) => render(app, page(game)),
    onConnected: (connected) => (offline.hidden = connected),
    onRefused() {
      offline.hidden = true;
      token = null;
      localStorage.removeItem(TOKEN_KEY);
      showLogin('Telefonen er ikke længere quizmasterens. Skriv koden fra computeren for at tage over igen.');
    },
  });
}

function showLogin(message) {
  render(app, html`
    <main data-key="login">
      <h1>Quizmaster</h1>
      <p>Scan QR-koden på tavlen, eller skriv koden fra vinduet, hvor spillet blev startet.</p>
      <form id="login">
        <label>Koden fra computeren
          <input name="code" required maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" class="code">
        </label>
        ${message && html`<p class="problem">${message}</p>`}
        <button class="primary">Fortsæt</button>
      </form>
    </main>`);
}

function showError(message) {
  errorBox.textContent = message ?? '';
  errorBox.hidden = !message;
}

async function send(type, details) {
  if (Date.now() < blockedUntil) return false;
  blockedUntil = Infinity;
  try {
    const response = await fetch('/api/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Quiz-Token': token },
      body: JSON.stringify({ ...details, type }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    showError(response.ok ? null : (await response.json()).error);
    return response.ok;
  } catch {
    showError('Der er ikke forbindelse til spillet. Prøv igen.');
    return false;
  } finally {
    blockedUntil = Date.now() + TAP_PAUSE_MS;
  }
}

app.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  if (button.dataset.confirm && !confirm(button.dataset.confirm)) return;
  send(button.dataset.action, JSON.parse(button.dataset.details || '{}'));
});

app.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  const fields = Object.fromEntries(new FormData(form));
  if (form.id === 'login') {
    const problem = await pair({ code: fields.code });
    if (problem) showLogin(`${problem} Der kommer en ny kode, hver gang spillet startes på computeren.`);
    return;
  }
  if (fields.birthYear !== undefined) fields.birthYear = Number(fields.birthYear);
  const details = JSON.parse(form.dataset.details || '{}');
  if (await send(form.dataset.action, { ...details, ...fields })) {
    document.activeElement?.blur();
    form.reset();
  }
});

// --- Pages ---

const nameOf = (game, playerId) => game.players.find((p) => p.id === playerId)?.name;

function action(type, label, { details = {}, style = '', disabled = false, confirm = null } = {}) {
  return html`<button type="button" class="${style}" data-action="${type}" data-details="${JSON.stringify(details)}"
    ${confirm && html`data-confirm="${confirm}"`} ${disabled && html`disabled`}>${label}</button>`;
}

function page(game) {
  const screens = {
    setup,
    choosing,
    playing: game.current ? question : pick,
    roundOver,
    finished,
  };
  const key = [game.phase, game.current?.stage, game.current?.triedIds.length].join('-');
  return html`<main data-key="${key}">${game.isChangingPhone && changingPhone()}${screens[game.phase](game)}${game.undo && undoButton(game)}</main>
    ${game.phase !== 'setup' && !game.current && extras(game)}`;
}

function undoButton(game) {
  const { playerId, isRight } = game.undo;
  return action('undoMark', `Fortryd “${isRight ? 'Rigtigt' : 'Forkert'}” til ${nameOf(game, playerId)}`, { style: 'quiet' });
}

function changePhoneButton(game) {
  return !game.isChangingPhone && action('startChangingPhone', 'Skift telefon', { style: 'quiet' });
}

function changingPhone() {
  return html`
    <section class="card" data-key="changing-phone">
      <p>Scan QR-koden på tavlen med den nye telefon. Denne telefon virker, indtil den nye er tilsluttet.</p>
      ${action('stopChangingPhone', 'Behold denne telefon', { style: 'quiet' })}
    </section>`;
}

function playerFields(game, player = {}) {
  return html`
    <label>Navn <input name="name" required maxlength="20" autocomplete="off" value="${player.name}"></label>
    <label>Fødselsår <input name="birthYear" type="number" inputmode="numeric" required
      min="1900" max="${game.currentYear}" value="${player.birthYear}"></label>`;
}

function editPlayer(game, player) {
  const details = { playerId: player.id };
  return html`
    <details class="card" data-key="${player.id}">
      <summary><strong>${player.name}</strong> <span>${player.age} år</span></summary>
      <form data-action="editPlayer" data-details="${JSON.stringify(details)}">
        ${playerFields(game, player)}
        <button>Gem</button>
        ${game.phase === 'setup' && action('removePlayer', 'Fjern', { details, style: 'quiet' })}
      </form>
    </details>`;
}

function setup(game) {
  return html`
    <h1>Hvem er med?</h1>
    ${game.players.map((p) => editPlayer(game, p))}
    ${game.players.length < 8 && html`
      <form class="card" data-key="add" data-action="addPlayer">
        ${playerFields(game)}
        <button>Tilføj spiller</button>
      </form>`}
    ${changePhoneButton(game)}
    <div class="bottom">${action('startRound', 'Start runde 1', { style: 'primary', disabled: game.players.length < 2 })}</div>`;
}

function choosing(game) {
  const readyCount = game.categories.filter((c) => c.status === 'ready').length;
  const missing = game.players.length - readyCount;
  return html`
    <h1>Runde ${game.round}: Kategorier</h1>
    ${game.players.map((p) => categoryCard(game, p))}
    <div class="bottom">${action('beginPlay', missing ? `Mangler ${missing} af ${game.players.length} kategorier` : 'Vis tavlen', { style: 'primary', disabled: missing > 0 })}</div>`;
}

function categoryCard(game, player) {
  const category = game.categories.find((c) => c.ownerId === player.id);
  const details = JSON.stringify({ playerId: player.id });
  const takenTitles = game.categories.filter((c) => c.ownerId !== player.id).map((c) => c.title);
  const freeSamples = game.sampleTitles.filter((title) => !takenTitles.includes(title));
  const forms = html`
    <form class="row" data-action="chooseCategory" data-details="${details}">
      <label>Kategori <input name="title" required maxlength="80" autocomplete="off" value="${category?.title}"></label>
      <button>Lav spørgsmål</button>
    </form>
    <form class="row" data-action="chooseSample" data-details="${details}">
      <label>Eller en færdig kategori
        <select name="title">${freeSamples.map((title) => html`<option>${title}</option>`)}</select>
      </label>
      <button class="quiet">Brug</button>
    </form>`;

  return html`
    <section class="card" data-key="${player.id}-${category?.status}">
      <h2>${player.name}</h2>
      ${!category && forms}
      ${category?.status === 'generating' && html`<p>Laver spørgsmål om <strong>${category.title}</strong> …</p>`}
      ${category?.status === 'failed' && html`<p class="problem">${category.error}</p>${forms}`}
      ${category?.status === 'ready' && html`
        <p><strong>${category.title}</strong> er klar.</p>
        ${questionList(category)}
        <details><summary>Vælg en anden kategori</summary>${forms}</details>`}
    </section>`;
}

function questionList(category) {
  return html`
    <details data-key="questions-${category.id}">
      <summary>Se spørgsmål og svar</summary>
      <ul class="questions">${category.questions.filter((q) => !q.closed).map((q) => html`
        <li data-key="${q.points}"><p><strong>${q.points}</strong> ${q.question}</p>
          <p class="answer">${q.answer}</p>
          ${replaceButton(category, q)}
        </li>`)}
      </ul>
    </details>`;
}

function replaceButton(category, q) {
  return html`
    ${q.replaceError && html`<p class="problem">${q.replaceError}</p>`}
    ${action('replaceQuestion', q.replacing ? 'Laver et nyt spørgsmål …' : 'Skift spørgsmålet ud', {
      details: { categoryId: category.id, points: q.points },
      style: 'quiet',
      disabled: q.replacing,
    })}`;
}

function pick(game) {
  return html`
    <h1>${nameOf(game, game.turnPlayerId)} vælger</h1>
    ${game.categories.map((c) => html`
      <section class="card" data-key="${c.id}">
        <h2>${c.title} <span>${nameOf(game, c.ownerId)}</span></h2>
        <div class="points">${c.questions.map((q) => action('openQuestion', q.points, {
          details: { categoryId: c.id, points: q.points },
          disabled: q.closed || q.replacing,
        }))}</div>
        ${c.questions.some((q) => !q.closed) && questionList(c)}
      </section>`)}`;
}

function question(game) {
  const { current } = game;
  const category = game.categories.find((c) => c.id === current.categoryId);
  const q = category.questions.find((x) => x.points === current.points);
  return html`
    <p class="kicker">${category.title}, ${current.points} point</p>
    <p class="question">${q.question}</p>
    <div class="card key">
      <p class="answer">${q.answer}</p>
      ${q.note && html`<p>${q.note}</p>`}
    </div>
    ${current.stage === 'answering' && judge(game, category, q)}
    ${current.stage === 'steal' && steal(game)}
    ${current.stage === 'revealed' && result(game)}`;
}

function judge(game, category, q) {
  const { current } = game;
  const isSteal = current.triedIds.length > 0;
  return html`
    ${!isSteal && replaceButton(category, q)}
    <div class="bottom">
      <p><strong>${nameOf(game, current.answeringId)}</strong> ${isSteal ? 'prøver at stjæle' : 'svarer'}</p>
      <div class="pair">
        ${action('markAnswer', 'Forkert', { details: { isRight: false }, style: 'wrong' })}
        ${action('markAnswer', 'Rigtigt', { details: { isRight: true }, style: 'right' })}
      </div>
    </div>`;
}

function steal(game) {
  const { interestedIds, triedIds } = game.current;
  const others = game.players.filter((p) => !triedIds.includes(p.id));
  return html`
    <h2>Hvem vil stjæle?</h2>
    <div class="toggles">${others.map((p) => {
      const isInterested = interestedIds.includes(p.id);
      return html`<button type="button" aria-pressed="${String(isInterested)}" data-action="setInterested"
        data-details="${JSON.stringify({ playerId: p.id, isInterested: !isInterested })}">${p.name}
        <small>Forsøg: ${p.stealAttempts}</small></button>`;
    })}</div>
    <div class="bottom pair">
      ${action('revealAnswer', 'Ingen, vis svaret', { style: 'quiet' })}
      ${action('drawStealer', interestedIds.length > 1 ? 'Find den næste' : 'Lad dem prøve', { style: 'primary', disabled: interestedIds.length === 0 })}
    </div>`;
}

function result(game) {
  const { winnerId, award, ownCategoryBonus } = game.current;
  return html`
    <p>${winnerId
      ? html`<strong>${nameOf(game, winnerId)}</strong> fik ${formatPoints(award)} point${ownCategoryBonus && ' med bonus for egen kategori'}.`
      : 'Ingen fik point.'}</p>
    <div class="bottom">${action('closeQuestion', 'Tilbage til tavlen', { style: 'primary' })}</div>`;
}

function roundOver(game) {
  return html`
    <h1>Runde ${game.round} er slut</h1>
    ${scoreList(game)}
    <div class="bottom pair">
      ${action('endGame', 'Slut spillet', { style: 'quiet' })}
      ${action('startRound', `Start runde ${game.round + 1}`, { style: 'primary' })}
    </div>`;
}

function finished(game) {
  const names = game.winnerIds.map((id) => nameOf(game, id));
  return html`
    <h1>${names.length === 1 ? `${names[0]} vinder!` : `${listNames(names)} deler sejren!`}</h1>
    ${scoreList(game)}
    <div class="bottom">${action('newGame', 'Nyt spil med samme spillere', { style: 'primary' })}</div>`;
}

function scoreList(game) {
  return html`<ul class="scores">${game.players.toSorted((a, b) => b.score - a.score).map((p) => html`
    <li><span>${p.name}</span><strong>${formatPoints(p.score)}</strong></li>`)}</ul>`;
}

function extras(game) {
  const canEnd = game.phase === 'choosing' || game.phase === 'playing';
  return html`
    <details class="extras" data-key="extras">
      <summary>Stilling og spillere</summary>
      ${canEnd && scoreList(game)}
      ${game.players.map((p) => editPlayer(game, p))}
      ${changePhoneButton(game)}
      ${canEnd && action('endGame', 'Slut spillet nu', { style: 'quiet', confirm: 'Vil du slutte spillet nu og finde vinderen?' })}
    </details>`;
}
