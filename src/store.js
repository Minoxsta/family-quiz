// Keeps the game in one JSON file, so it survives a restart.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function createStore(file) {
  return {
    // Returns null when there is no saved game. A file that can't be used is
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
        const game = JSON.parse(text);
        if (game?.version === 1) return game;
      } catch {
        // Not JSON: handled like an unknown version.
      }
      const backup = `${file}.ubrugelig-${Date.now()}`;
      renameSync(file, backup);
      console.error(`Det gemte spil kunne ikke læses. Det er flyttet til ${backup}`);
      return null;
    },

    // Writes a temporary file first, so a crash can't leave half a game behind.
    save(game) {
      mkdirSync(dirname(file), { recursive: true });
      const temporary = `${file}.tmp`;
      writeFileSync(temporary, JSON.stringify(game, null, 2), { mode: 0o600 });
      renameSync(temporary, file);
    },
  };
}
