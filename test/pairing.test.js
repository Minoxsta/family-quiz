import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPairing } from '../src/pairing.js';

const ADDRESS = 'http://192.0.2.10:3001';
const HOST = '192.0.2.10:3001';

// `saved` plays the part of the file, so it can be passed on to a "restart".
function start(saved = { phone: null }) {
  const events = [];
  const pairing = createPairing({
    code: 'ABC234',
    store: { load: () => saved.phone, save: (phone) => (saved.phone = phone) },
    onChange: () => events.push('change'),
    onNewPhone: () => events.push('new phone'),
  });
  return { pairing, saved, events };
}

test('the board says so while the address is unknown, or if it is not found', () => {
  const { pairing } = start();
  assert.deepEqual(pairing.invitation(), { isSearching: true, address: null, qr: null });
  pairing.setAddress(null);
  assert.deepEqual(pairing.invitation(), { isSearching: false, address: null, qr: null });
  pairing.setAddress(ADDRESS);
  assert.ok(pairing.invitation().qr.path);
});

test('a phone is remembered after a restart', () => {
  const { pairing, saved, events } = start();
  const token = pairing.claim({ code: ' abc234 ' }, HOST);
  assert.ok(events.includes('new phone'));
  const again = start(saved).pairing;
  again.setAddress(ADDRESS);
  assert.ok(again.isPhone(token));
  assert.ok(!again.isPhone('x') && !again.isPhone(null) && !again.isPhone(''));
  assert.equal(again.invitation(), null);
});

test('a new address invites again, until the remembered phone connects', () => {
  const { pairing, saved } = start();
  const token = pairing.claim({ code: 'ABC234' }, HOST);
  const again = start(saved).pairing;
  again.setAddress('http://192.0.2.99:3001');
  assert.ok(again.invitation());
  assert.ok(again.isPhone(token));
  again.phoneConnected();
  assert.equal(again.invitation(), null);
});

test('changing phones can be cancelled, and is not ended by the old phone reconnecting', () => {
  const { pairing } = start();
  const token = pairing.claim({ code: 'ABC234' }, HOST);
  pairing.setAddress(ADDRESS);
  pairing.startChanging();
  pairing.phoneConnected();
  assert.ok(pairing.isChanging && pairing.invitation());
  pairing.stopChanging();
  assert.ok(!pairing.isChanging && pairing.invitation() === null);
  assert.ok(pairing.isPhone(token));
});

test('a failed save keeps the old phone', () => {
  const { pairing, saved } = start();
  const token = pairing.claim({ code: 'ABC234' }, HOST);
  Object.defineProperty(saved, 'phone', { set() { throw new Error('disk'); } });
  assert.throws(() => pairing.claim({ code: 'ABC234' }, HOST), /disk/);
  assert.ok(pairing.isPhone(token));
});
