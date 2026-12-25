import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { MAX_QR_BYTES, qrMatrix, qrPath } from '../src/qr.js';

// The longest text for each version. These were checked with the jsQR decoder,
// together with random texts of every length. After changing qr.js, check again
// with a decoder before updating them.
const VERIFIED = [
  [17, '2c6461bb026ab39e'],
  [32, '1592dd1eed5ec949'],
  [53, '77bfe888e5e2c60b'],
  [78, 'a905889c3609b702'],
  [106, '25d4258d54fda8c8'],
];

test('QR codes match the ones checked with a decoder', () => {
  VERIFIED.forEach(([length, expected], i) => {
    const rows = qrMatrix('a'.repeat(length));
    assert.equal(rows.length, 21 + 4 * i);
    const bits = rows.flat().map(Number).join('');
    assert.equal(createHash('sha256').update(bits).digest('hex').slice(0, 16), expected, `${length} bytes`);
  });
});

test('there is a quiet zone, and too long text is refused', () => {
  assert.equal(qrPath('a').size, 21 + 8);
  assert.match(qrPath('a').path, /^M4 4h1v1h-1z/);
  assert.throws(() => qrMatrix('a'.repeat(MAX_QR_BYTES + 1)), RangeError);
});
