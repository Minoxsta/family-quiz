# Family quiz game

Jeopardy-style quiz for one family, played on one shared screen. Read [docs/design.md](docs/design.md) before changing anything.

- Everything players see is in Danish. Code, comments and docs are in English.
- The repo is public: never commit real names, ages, birth years, email addresses, credentials or saved games. Use invented players in tests and examples.
- Answers must never be sent to the shared screen before they are revealed. Ages and birth years must never be sent to it at all.
- Game rules are pure functions with tests, separate from server and UI.
