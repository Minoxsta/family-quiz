// The shared screen. It only displays; the quizmaster's phone controls the game.

import { connect, formatPoints, html, listNames, render } from './shared.js';

const app = document.getElementById('app');
const offline = document.getElementById('offline');

connect('/events/board', {
  onState(game) {
    render(app, page(game));
    fitTexts();
  },
  onConnected: (connected) => (offline.hidden = connected),
});

window.addEventListener('resize', fitTexts);

// Shrinks text marked with data-fit until it fits its box, because nobody can
// scroll on the shared screen.
function fitTexts() {
  for (const element of app.querySelectorAll('[data-fit]')) {
    element.style.fontSize = '';
    const largest = parseFloat(getComputedStyle(element).fontSize);
    for (let size = largest; isOverflowing(element) && size > largest * 0.25; ) {
      size *= 0.94;
      element.style.fontSize = `${size}px`;
    }
  }
}

function isOverflowing(element) {
  return element.scrollHeight > element.clientHeight + 1 || element.scrollWidth > element.clientWidth + 1;
}

const nameOf = (game, playerId) => game.players.find((p) => p.id === playerId)?.name;
// Each player has a colour, which their category shares.
const colorOf = (game, playerId) => `color-${game.players.findIndex((p) => p.id === playerId)}`;

function page(game) {
  if (game.invitation) return html`<main data-key="invitation">${invitation(game.invitation)}</main>`;
  const screens = {
    setup: welcome,
    choosing,
    playing: game.current ? question : grid,
    roundOver: (g) => standings(g, `Runde ${g.round} er slut`),
    finished: (g) => standings(g, winnerText(g)),
  };
  const showScores = game.phase === 'playing' || (game.phase === 'choosing' && game.round > 1);
  return html`
    <main data-key="${game.phase}-${game.current ? 'question' : 'overview'}">${screens[game.phase](game)}</main>
    ${showScores && scores(game)}`;
}

// Covers the board until the quizmaster's phone is connected.
function invitation({ isSearching, address, qr }) {
  const lead = isSearching ? 'Finder adressen til telefonen …' : 'Quizmasteren: Se i vinduet, hvor spillet blev startet.';
  return html`
    <section class="center invitation">
      <h1>Familiequizzen</h1>
      ${qr
        ? html`
          <svg viewBox="0 0 ${qr.size} ${qr.size}" role="img" aria-label="QR-kode til quizmasterens telefon">
            <rect width="${qr.size}" height="${qr.size}" fill="#fff"/><path d="${qr.path}" fill="#000"/>
          </svg>
          <p>Scan koden med quizmasterens telefon</p>
          <p class="lead">Kun quizmasteren! Telefonen styrer spillet og viser svarene.</p>
          <p class="help">Virker det ikke? Åbn ${address}, og skriv koden fra vinduet, hvor spillet blev startet.</p>`
        : html`<p class="lead">${lead}</p>`}
    </section>`;
}

function welcome(game) {
  return html`
    <section class="center">
      <h1>Familiequizzen</h1>
      <ul class="names">${game.players.map((p) => html`<li class="${colorOf(game, p.id)}">${p.name}</li>`)}</ul>
      <p class="lead">${game.players.length ? 'Gør jer klar!' : 'Quizmasteren tilføjer spillerne.'}</p>
    </section>`;
}

const CATEGORY_STATUS = {
  generating: 'Spørgsmålene er på vej …',
  failed: 'Venter på quizmasteren',
  ready: 'Klar',
};

function choosing(game) {
  return html`
    <section class="center">
      <h1>Runde ${game.round}: Vælg en kategori</h1>
      <ul class="choices">${game.players.map((p) => {
        const category = game.categories.find((c) => c.ownerId === p.id);
        return html`
          <li class="${colorOf(game, p.id)} ${category?.status ?? ''}">
            <strong>${p.name}</strong>
            <span>${category ? category.title : 'Vælger …'}</span>
            <em>${category && CATEGORY_STATUS[category.status]}</em>
          </li>`;
      })}</ul>
    </section>`;
}

function grid(game) {
  return html`
    <p class="turn ${colorOf(game, game.turnPlayerId)}"><strong>${nameOf(game, game.turnPlayerId)}</strong> vælger</p>
    <div class="grid columns-${game.categories.length}">${game.categories.map((category) => html`
      <section class="${colorOf(game, category.ownerId)}">
        <h2 data-fit>${category.title}</h2>
        ${category.questions.map((q) => html`<div class="tile ${q.closed ? 'closed' : ''}">${q.closed ? '' : q.points}</div>`)}
      </section>`)}
    </div>`;
}

function question(game) {
  const { current } = game;
  const category = game.categories.find((c) => c.id === current.categoryId);
  return html`
    <section class="question ${colorOf(game, category.ownerId)}">
      <header><span>${category.title}</span><span>${current.points}</span></header>
      <p class="text" data-fit>${current.question}</p>
      <div class="status" data-fit data-key="${current.stage}-${current.triedIds.length}">${status(game)}</div>
    </section>`;
}

function status(game) {
  const { current } = game;
  if (current.stage === 'answering') {
    return html`<p class="${colorOf(game, current.answeringId)}">
      <strong>${nameOf(game, current.answeringId)}</strong> ${current.triedIds.length ? 'prøver at stjæle' : 'svarer'}</p>`;
  }
  if (current.stage === 'steal') {
    const others = game.players.filter((p) => !current.triedIds.includes(p.id));
    return html`
      <p>${nameOf(game, current.triedIds.at(-1))} svarede forkert. Hvem vil stjæle?</p>
      <ul class="names">${others.map((p) => html`
        <li class="${colorOf(game, p.id)} ${current.interestedIds.includes(p.id) ? '' : 'undecided'}">${p.name}</li>`)}
      </ul>`;
  }
  return html`
    <p class="answer">${current.answer}</p>
    ${current.winnerId
      ? html`<p class="${colorOf(game, current.winnerId)}"><strong>${nameOf(game, current.winnerId)}</strong>
          får ${formatPoints(current.award)} point${current.ownCategoryBonus && ' med bonus for egen kategori'}</p>`
      : html`<p>Ingen point denne gang</p>`}`;
}

function winnerText(game) {
  const names = game.winnerIds.map((id) => nameOf(game, id));
  return names.length === 1 ? `${names[0]} vinder!` : `${listNames(names)} deler sejren!`;
}

function standings(game, title) {
  const sorted = game.players.toSorted((a, b) => b.score - a.score);
  return html`
    <section class="center">
      <h1>${title}</h1>
      <ol class="standings">${sorted.map((p) => html`
        <li class="${colorOf(game, p.id)}"><strong>${p.name}</strong><span>${formatPoints(p.score)}</span></li>`)}
      </ol>
    </section>`;
}

function scores(game) {
  const activeId = game.current ? game.current.answeringId : game.turnPlayerId;
  return html`
    <footer>${game.players.map((p) => html`
      <div class="${colorOf(game, p.id)} ${game.phase === 'playing' && p.id === activeId ? 'active' : ''}">
        <span>${p.name}</span><strong>${formatPoints(p.score)}</strong>
      </div>`)}
    </footer>`;
}
