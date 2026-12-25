# Design

Status: agreed design. All build steps are done, including a real family game with a phone. See "Next" at the end.

## Setup

- The board is on one shared screen (a computer or TV).
- A quizmaster who doesn't compete runs the game from their phone and sees the answers there.
- Everything players see is in Danish.
- Players have a name and a birth year, both stored only on the computer. The game works out the age as the current year minus the birth year, so it stays up to date between games. This can be one year too high before a player's birthday, which is close enough for choosing difficulty.
- The board never shows or receives ages or birth years. They are entered and edited on the quizmaster page.

## Rules

1. Each round, every player chooses a category in their own words. It gets 5 questions worth 100 to 500 points, matched to that player's age.
2. On their turn, a player chooses any remaining question from any category and answers aloud. The quizmaster marks it right or wrong.
3. Right: the player gets the points. Wrong: nobody loses points, and the question opens for steals.
4. **Steals:** players who want to try are marked as interested. The one with the fewest steal attempts in the whole game goes first, with ties drawn at random. Normal turns don't count as steal attempts. After a wrong steal, the next player is drawn the same way. Each player gets one try per question, including the player who chose it.
5. A right steal gives full points. When nobody is left or interested, the answer is revealed and the question is closed.
6. **Own category bonus:** a right answer in the category you chose gives 50% extra, including on steals.
7. The turn always passes to the player after the one who chose the question, whoever won a steal.
8. A round ends when the board is empty. The quizmaster then starts another round or ends the game. Highest score wins, and ties are shared.

9. **Undo:** the quizmaster can undo the last "Rigtigt" or "Forkert" until the next question is opened, also when the round or game has ended. Points, turn and steals go back to just before it. Only one step.

## Architecture

- Node 24 and plain browser JavaScript, with as few dependencies as possible.
- One small server on the home network, with two pages: the board and the quizmaster page.
- The server owns the game state and pushes updates to both pages with server-sent events.
- The board's data never includes unrevealed answers, ages or birth years. Only the quizmaster's phone gets answers (see "Connecting the phone").
- The game is saved to `data/` after every change, so it survives a restart.

## Connecting the phone

Agreed with the owner and tested with a real phone on 2026-12-25.

- When no phone is connected, the board shows a QR code. The first phone to scan it becomes the quizmaster, and the QR code disappears at once.
- Anyone in the room could scan it first. The quizmaster then takes over with the code in the terminal, which is new at every start and always works.
- There is one quizmaster's phone at a time. When another takes over, the old one loses access at once.
- The phone is remembered after a restart. "Skift telefon" on it shows a new QR code, and the old phone works until the new one has scanned.
- The QR code holds a one-time ticket after the `#`, so it isn't sent when the page is fetched. The phone exchanges it for a secret token. Only a hash of the token is saved, in `data/phone.json`.
- The browser keeps the token per address. If the computer has a new address, the board therefore shows a QR code again, until a phone connects.
- The server finds the address itself at every start (`src/address.js`). On WSL2 it asks Windows for its address and forwarded port, which takes several seconds, so it runs in the background. `QUIZ_PHONE_ADDRESS=192.0.2.10:3001` overrides it.
- Addresses are never committed. Examples use 192.0.2.x, which is reserved for documentation.

## Question generation

- Goes through a single module, so the source can be replaced later.
- Runs `claude -p` with the owner's own Claude Code login. No API key. Others who run the game use their own login.
- Tested flags: `--model opus --effort low --system-prompt ... --tools "" --safe-mode --strict-mcp-config --no-session-persistence --output-format json --json-schema ...`. Read `structured_output` from the result, and close stdin.
- Start it with an argument array, never through a shell, because the category is free text.
- Test on 2026-12-25: three categories generated at the same time took 9 to 11 seconds each.
- Only the category, calculated age and previously asked questions are sent, never names or birth years.
- Each question has points, question, answer and a quizmaster note on what else to accept.
- Difficulty is described to Claude as how many of ten ordinary people of the player's age, with no special interest in the category, would know the answer: from nine at 100 points down to three at 500. The first version was too hard above 200 points and the second (ten down to five) was too easy, so this is the middle.
- Validate that there are exactly 5 questions, one for each point value.
- The quizmaster can replace a bad question. If generation fails, show the error and allow a retry.
- Built-in sample categories allow development and tests without Claude.

## Build order

1. Rules as pure functions, with tests
2. Question generation and sample categories
3. Server, saved games and live updates
4. Board and quizmaster pages
5. Test with a real phone. On WSL2, the phone may not reach the server without changes to Windows networking.
6. README, then publish

## Phone access on WSL2

Tested and working: Windows forwards port 3001 to `127.0.0.1:3000` (`netsh interface portproxy`), and a Windows firewall rule allows port 3001 from the local subnet. The phone opens `http://<Windows LAN address>:3001/quizmaster`, which the server finds and puts in the QR code. The commands are in the [README](../README.md#wsl2-let-the-phone-in).

## Next

1. When WSL2 has no forwarded port, the message in the terminal (`src/index.js`) points to this file. Point it to the README instead, which has the commands.
