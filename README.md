# Family quiz

A Jeopardy-style quiz to play at home on one shared screen. Each player picks a category in their own words, and Claude writes questions that match their age.

**The game is in Danish**, including the questions. Only the code and documentation are in English.

![The board in a game with three invented players](docs/board.png)

## How it works

You need 2 to 8 players and a quizmaster who doesn't compete. The board is on a computer or TV. The quizmaster runs the game from a phone, which also shows the answers.

- **Categories:** each round, every player chooses a category. It gets five questions worth 100 to 500 points.
- **Turns:** the starting player is drawn at random in each new game. The player whose turn it is picks any question on the board and answers aloud. The quizmaster marks it right or wrong. A wrong answer costs nothing.
- **Steals:** after a wrong answer, the others can try for full points. If several want to, the one with the fewest steal attempts so far goes first. Ties are drawn at random, and each player gets one try per question.
- **Own category bonus:** a right answer in your own category gives 50% extra, also on a steal.
- **Winning:** a round ends when the board is empty. Play as many rounds as you like; the highest score wins.

The quizmaster can undo the last right or wrong mark until the next question is opened.

## Requirements

- [Node.js](https://nodejs.org) 24 or newer. There are no npm packages to install.
- A phone on the same home network as the computer.
- For generated questions: [Claude Code](https://code.claude.com/docs), installed and logged in with your own account. The questions count towards your Claude usage.

Without Claude Code, you can play with the eight built-in sample categories. They aren't matched to age, and their questions can't be replaced during the game.

The game has been tested with a real phone on WSL2.

## Start the game

```sh
git clone https://github.com/Minoxsta/family-quiz.git
cd family-quiz
npm start
```

Then open <http://localhost:3000> on the shared screen. To use another port, run `PORT=3005 npm start`.

In VS Code, you can instead open Run and Debug (Ctrl+Shift+D) and choose:

- **Start the quiz**
- **Phone test (separate test game)**, which keeps its data in `/tmp/quiz-phone-test`. It also uses port 3000, so stop the real game first.
- **Run the tests**

## Connect the phone

Scan the QR code on the board with the quizmaster's phone. The first phone to scan it controls the game and sees the answers, so let the quizmaster do it.

- **If scanning doesn't work,** or someone else got there first, open the address shown in the terminal on the phone and type the six-character code from the terminal. The code is new each time the game starts.
- **To change phones,** tap "Skift telefon" on the quizmaster's phone and scan the new QR code with the other one. During a game, the button is under "Stilling og spillere", between questions.
- **If the address is missing or wrong,** set it yourself:

  ```sh
  QUIZ_PHONE_ADDRESS=192.0.2.10:3001 npm start
  ```

  Replace the example with your computer's address on the home network and the port the phone should use. That is 3000, unless you changed it or forward another port as described below.

The phone is remembered after a restart. The connection is plain HTTP and the board has no login, so only play on a network you trust.

## WSL2: let the phone in

By default, other devices can't reach a server inside WSL2. Windows has to forward a port and let it through the firewall. You only need to set this up once.

Run these in PowerShell **as administrator**:

```powershell
netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=3001 connectaddress=127.0.0.1 connectport=3000
New-NetFirewallRule -DisplayName "Family quiz" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3001 -RemoteAddress LocalSubnet
```

Restart the game afterwards. It finds the Windows address and the forwarded port itself, which can take several seconds.

Microsoft's example forwards to the WSL address, which can change. `127.0.0.1` avoids that by using WSL's `localhostForwarding` setting, which is on by default.

To remove both again:

```powershell
netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=3001
Remove-NetFirewallRule -DisplayName "Family quiz"
```

These commands are for WSL's default network mode (NAT). Mirrored mode needs no port forwarding, but has its own firewall settings.

Microsoft's documentation: [WSL networking](https://learn.microsoft.com/en-us/windows/wsl/networking), [WSL settings](https://learn.microsoft.com/en-us/windows/wsl/wsl-config), [netsh portproxy](https://learn.microsoft.com/en-us/windows-server/networking/technologies/netsh/netsh-interface-portproxy), [New-NetFirewallRule](https://learn.microsoft.com/en-us/powershell/module/netsecurity/new-netfirewallrule).

## Your data

**On your computer:** the game is saved in `data/` after every change, so you can stop with Ctrl+C and continue later. The folder holds the players' names and birth years, and Git ignores it. To erase everything, stop the game and delete the folder. Set `QUIZ_DATA_DIR` to save somewhere else.

**Sent to Claude:** when a question is generated, Claude gets the category as typed, the player's age, and earlier questions to avoid repeats. The game doesn't send names or birth years, so don't type them in a category. A sample category sends nothing, unless you replace one of its questions.

**On the shared screen:** answers appear only when they are revealed. Ages and birth years never do.

## Development

```sh
npm test
```

The tests don't need Claude Code. [docs/design.md](docs/design.md) explains the rules and design decisions.

## License

[MIT](LICENSE)
