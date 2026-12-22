import { acceptance, beta } from './policy.mjs';
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

function revision(ref) {
  return execFileSync('git', ['rev-parse', '--verify', ref + '^{commit}'], { encoding: 'utf8' }).trim();
}

const lanes = ['production', 'beta', 'acceptance'];
const current = Object.fromEntries(
  lanes.map((lane) => [lane, revision('refs/remotes/origin/deploy/' + lane)]),
);

const repo = process.env.GITHUB_REPOSITORY;
function api(path) {
  return JSON.parse(execFileSync('gh', ['api', 'repos/' + repo + '/' + path], { encoding: 'utf8' }));
}
const main = revision('refs/remotes/origin/main');
if (main !== process.env.GITHUB_SHA) throw new Error('Stale workflow run. Main has moved.');
const selection =
  process.env.GITHUB_EVENT_NAME === 'push'
    ? beta(main, repo, api)
    : acceptance(JSON.parse(process.env.INPUTS), repo, api);
if (!selection) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, 'No iteration PR merged. Deployment skipped.\n');
  process.exit(0);
}
const { lane, sha } = selection;
const target = { ...current, [lane]: sha };
appendFileSync(
  process.env.GITHUB_OUTPUT,
  'lane=' + lane + '\nprevious=' + current[lane] + '\nrevision=' + sha + '\n',
);
for (const [lane, sha] of Object.entries(target)) {
  appendFileSync(process.env.GITHUB_OUTPUT, lane + '=' + sha + '\n');
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, '- ' + lane + ' `' + sha + '`\n');
}
