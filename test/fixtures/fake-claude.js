#!/usr/bin/env node
// Stands in for the Claude Code CLI. The category in the prompt picks the behaviour.
const args = process.argv.slice(2);
const prompt = args[args.indexOf('-p') + 1];
const reply = (result) => console.log(JSON.stringify(result));

if (prompt.includes('"hænger"')) {
  setTimeout(() => {}, 60_000);
} else if (prompt.includes('"fejler"')) {
  reply({ is_error: true, result: 'Not logged in' });
  process.exitCode = 1;
} else if (prompt.includes('"vrøvl"')) {
  console.log('not json');
} else {
  const points = prompt.includes('Write 1 question') ? [300] : [500, 400, 300, 200, 100];
  // Echo what was received, so tests can check it.
  const received = JSON.stringify({ prompt, hasApiKey: 'ANTHROPIC_API_KEY' in process.env });
  reply({
    is_error: false,
    structured_output: {
      questions: points.map((p) => ({ points: p, question: ` Q${p} `, answer: 'A', note: received.slice(0, 400) })),
    },
  });
}
