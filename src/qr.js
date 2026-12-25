// A small QR encoder for short addresses: byte mode, error correction level L
// and versions 1 to 5, which all fit in one block. Always uses mask 0; any mask
// is valid, and the code is shown large on a clean screen.

// Codewords for data and error correction, for versions 1 to 5.
const VERSIONS = [[19, 7], [34, 10], [55, 15], [80, 20], [108, 26]];
// Error correction level L with mask 0, including its own check bits.
const FORMAT_BITS = 0b111011111000100;

export const MAX_QR_BYTES = VERSIONS.at(-1)[0] - 2;

function multiply(a, b) {
  let product = 0;
  for (let bit = 7; bit >= 0; bit -= 1) {
    product = (product << 1) ^ ((product >> 7) * 0x11d);
    if ((b >> bit) & 1) product ^= a;
  }
  return product;
}

function errorCorrection(data, count) {
  // The generator polynomial without its leading 1, highest power first.
  const generator = Array(count).fill(0);
  generator[count - 1] = 1;
  let root = 1;
  for (let i = 0; i < count; i += 1) {
    for (let j = 0; j < count; j += 1) {
      generator[j] = multiply(generator[j], root) ^ (generator[j + 1] ?? 0);
    }
    root = multiply(root, 2);
  }
  const remainder = Array(count).fill(0);
  for (const byte of data) {
    const factor = byte ^ remainder.shift();
    remainder.push(0);
    generator.forEach((g, i) => (remainder[i] ^= multiply(g, factor)));
  }
  return remainder;
}

function encode(bytes, [dataCount, checkCount]) {
  const bits = [0b0100, bytes.length >> 4, bytes.length & 15, ...[...bytes].flatMap((b) => [b >> 4, b & 15]), 0];
  const data = [];
  for (let i = 0; i < bits.length; i += 2) data.push((bits[i] << 4) | bits[i + 1]);
  for (let pad = 0xec; data.length < dataCount; pad ^= 0xec ^ 0x11) data.push(pad);
  return [...data, ...errorCorrection(data, checkCount)];
}

// Returns rows of booleans, where true is a dark module. No quiet zone.
export function qrMatrix(text) {
  const bytes = new TextEncoder().encode(text);
  const version = VERSIONS.findIndex(([dataCount]) => bytes.length <= dataCount - 2) + 1;
  if (version === 0) throw new RangeError(`A QR code can hold at most ${MAX_QR_BYTES} bytes`);
  const codewords = encode(bytes, VERSIONS[version - 1]);
  const size = 17 + 4 * version;
  // null is a module that isn't part of a fixed pattern.
  const rows = Array.from({ length: size }, () => Array(size).fill(null));
  const set = (x, y, dark) => {
    if (x >= 0 && y >= 0 && x < size && y < size) rows[y][x] = Boolean(dark);
  };

  for (let i = 0; i < size; i += 1) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  const square = (centreX, centreY, radius, isDark) => {
    for (let dy = -radius; dy <= radius; dy += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        set(centreX + dx, centreY + dy, isDark(Math.max(Math.abs(dx), Math.abs(dy))));
      }
    }
  };
  for (const [x, y] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    square(x, y, 4, (ring) => ring !== 2 && ring !== 4);
  }
  if (version > 1) square(size - 7, size - 7, 2, (ring) => ring !== 1);

  for (let i = 0; i < 15; i += 1) {
    const dark = (FORMAT_BITS >> i) & 1;
    if (i < 6) set(8, i, dark);
    else if (i < 8) set(8, i + 1, dark);
    else if (i === 8) set(7, 8, dark);
    else set(14 - i, 8, dark);
    if (i < 8) set(size - 1 - i, 8, dark);
    else set(8, size - 15 + i, dark);
  }
  set(8, size - 8, true);

  let next = 0;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    const goesUp = ((right + 1) & 2) === 0;
    for (let step = 0; step < size; step += 1) {
      const y = goesUp ? size - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (rows[y][x] !== null) continue;
        const bit = (codewords[next >> 3] >> (7 - (next & 7))) & 1;
        next += 1;
        set(x, y, bit ^ Number((x + y) % 2 === 0));
      }
    }
  }
  return rows;
}

// The dark modules as one SVG path, with room for the quiet zone around them.
export function qrPath(text) {
  const rows = qrMatrix(text);
  const path = rows
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x + 4} ${y + 4}h1v1h-1z` : '')))
    .join('');
  return { size: rows.length + 8, path };
}
