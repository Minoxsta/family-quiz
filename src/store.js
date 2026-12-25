// Keeps the game, or the quizmaster's phone, in a JSON file that survives a restart.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function createStore(file) {
  return {
    // Returns null when nothing is saved. A file that can't be used is
    // moved aside rather than overwritten.
    load() {
      let text;
      try {
        text = readFileSync(file, 'utf8');
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
      try {
        const saved = JSON.parse(text);
        if (saved?.version === 1) return saved;
      } catch {
        // Not JSON: handled like an unknown version.
      }
      const backup = `${file}.ubrugelig-${Date.now()}`;
      renameSync(file, backup);
      console.error(`${file} kunne ikke læses. Filen er flyttet til ${backup}`);
      return null;
    },

    // Writes a temporary file first, so a crash can't leave half a file behind.
    save(value) {
      mkdirSync(dirname(file), { recursive: true });
      const temporary = `${file}.tmp`;
      writeFileSync(temporary, JSON.stringify(value, null, 2), { mode: 0o600 });
      renameSync(temporary, file);
    },
  };
}
