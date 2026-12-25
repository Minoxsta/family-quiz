// Decides which phone is the quizmaster's. There is only one at a time.
//
// An invitation is a one-time ticket, shown as a QR code on the board. The first
// phone to use it gets a secret token, and the invitation disappears. The code
// in the terminal does the same, also when there is no invitation.

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { qrPath } from './qr.js';

const hash = (text) => createHash('sha256').update(String(text ?? '')).digest();
const isSame = (a, b) => timingSafeEqual(hash(a), hash(b));

export function createPairing({ code, store, onChange, onNewPhone }) {
  // { version, tokenHash, host }: the token itself is only kept on the phone.
  let phone = store.load();
  let ticket = phone ? null : newTicket();
  let isChanging = false;
  let hasBeenSeen = false;
  // undefined while looking for the address, null if it can't be found.
  let address;

  function newTicket() {
    return randomBytes(12).toString('base64url');
  }

  function setTicket(next, changing = false) {
    ticket = next;
    isChanging = changing;
    onChange();
  }

  return {
    setAddress(found) {
      address = found;
      // The phone keeps its token per address, so it can't use it at a new one.
      const hasMoved = phone && found && new URL(found).host !== phone.host;
      if (hasMoved && !hasBeenSeen) ticket ??= newTicket();
      onChange();
    },

    // Returns a token for the phone, or null if the ticket or code is wrong.
    claim({ ticket: givenTicket, code: givenCode }, host) {
      const hasTicket = ticket !== null && typeof givenTicket === 'string' && isSame(givenTicket, ticket);
      const hasCode = typeof givenCode === 'string' && isSame(givenCode.trim().toUpperCase(), code);
      if (!hasTicket && !hasCode) return null;
      const token = randomBytes(32).toString('base64url');
      const next = { version: 1, tokenHash: hash(token).toString('hex'), host };
      store.save(next); // Save first: if that fails, the old phone still works.
      phone = next;
      hasBeenSeen = false;
      onNewPhone();
      setTicket(null);
      return token;
    },

    isPhone(token) {
      return Boolean(phone && token) && timingSafeEqual(hash(token), Buffer.from(phone.tokenHash, 'hex'));
    },

    // The remembered phone still works, so it needs no invitation after all.
    phoneConnected() {
      hasBeenSeen = true;
      if (ticket && !isChanging) setTicket(null);
    },

    // The old phone keeps working until a new one has taken over.
    startChanging: () => setTicket(newTicket(), true),
    stopChanging: () => setTicket(null),
    get isChanging() {
      return isChanging;
    },

    // What the board shows, or null when no phone is invited.
    invitation() {
      if (!ticket) return null;
      return {
        isSearching: address === undefined,
        address: address ? `${address}/quizmaster` : null,
        // The part after # is never sent in the page request or logged.
        qr: address ? qrPath(`${address}/quizmaster#${ticket}`) : null,
      };
    },
  };
}
