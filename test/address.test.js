import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findPhoneAddress, localAddresses, parseAddress, windowsAddress } from '../src/address.js';

const portProxy = (...rows) =>
  ['', 'Lyt på ipv4:             Opret forbindelse til ipv4:', '', 'Adresse         Port        Adresse         Port',
    '--------------- ----------  --------------- ----------', ...rows, ''].join('\r\n');
const known = { windowsIps: ['192.0.2.10'], wslIps: ['198.51.100.5'], port: 3000 };

test('finds the Windows address and the port forwarded to the server', () => {
  const find = (...rows) => windowsAddress({ ...known, portProxy: portProxy(...rows) });
  assert.equal(find('0.0.0.0   8080   127.0.0.1   80', '0.0.0.0   3001   127.0.0.1   3000'), 'http://192.0.2.10:3001');
  assert.equal(find('*   3001   198.51.100.5   3000'), 'http://192.0.2.10:3001');
  assert.equal(find('192.0.2.10   3001   localhost   3000'), 'http://192.0.2.10:3001');
  assert.equal(find('127.0.0.1   3001   127.0.0.1   3000'), null, 'only open to Windows itself');
  assert.equal(find('0.0.0.0   3001   203.0.113.7   3000'), null, 'another computer');
  assert.equal(find(), null);
});

test('mirrored networking needs no forwarding', () => {
  assert.equal(windowsAddress({ ...known, wslIps: ['192.0.2.10'], portProxy: '' }), 'http://192.0.2.10:3000');
});

test('asks Windows on WSL, and gives up quietly', async () => {
  const run = async (command) =>
    command === 'netsh.exe' ? portProxy('0.0.0.0 3001 127.0.0.1 3000') : '192.0.2.10\r\n';
  const options = { port: 3000, wsl: true, localIps: ['198.51.100.5'] };
  assert.equal(await findPhoneAddress({ ...options, run }), 'http://192.0.2.10:3001');
  assert.equal(await findPhoneAddress({ ...options, run: async () => { throw new Error('ENOENT'); } }), null);
  assert.equal(await findPhoneAddress({ ...options, wsl: false }), 'http://198.51.100.5:3000');
  assert.equal(await findPhoneAddress({ ...options, wsl: false, localIps: [] }), null);
});

test('skips virtual and internal networks', () => {
  const entry = (address, internal = false) => [{ address, family: 'IPv4', internal }];
  assert.deepEqual(
    localAddresses({ lo: entry('127.0.0.1', true), docker0: entry('198.51.100.1'), eth0: entry('192.0.2.10') }),
    ['192.0.2.10'],
  );
});

test('reads an address chosen by the owner', () => {
  assert.equal(parseAddress('192.0.2.10:3001'), 'http://192.0.2.10:3001');
  assert.equal(parseAddress('https://quiz.example/x'), 'https://quiz.example');
  for (const bad of ['http://', 'a b', `${'x'.repeat(80)}.example`]) assert.equal(parseAddress(bad), null, bad);
});
