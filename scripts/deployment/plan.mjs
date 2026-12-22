import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

function revision(ref) {
  return execFileSync('git', ['rev-parse', '--verify', ref + '^{commit}'], { encoding: 'utf8' }).trim();
}

const lanes = ['production', 'beta', 'acceptance'];
const current = Object.fromEntries(
  lanes.map((lane) => [lane, revision('refs/remotes/origin/deploy/' + lane)]),
);

for (const [lane, sha] of Object.entries(current)) {
  appendFileSync(process.env.GITHUB_OUTPUT, lane + '=' + sha + '\n');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, '- ' + lane + ' `' + sha + '`\n');
}
