import { expect, test } from 'vitest';
import { acceptance, beta } from './policy.mjs';

const repo = 'owner/game';
const sha = 'a'.repeat(40);
const request = { pr: '44', revision: sha };
const pr = { number: 44, state: 'open', head: { sha, repo: { full_name: repo } }, base: { ref: 'main' } };
const green = {
  id: 1,
  event: 'pull_request',
  head_sha: sha,
  status: 'completed',
  conclusion: 'success',
  pull_requests: [{ number: 44 }],
};

function check(pull, runs, input = request) {
  return acceptance(input, repo, (path) => (path === 'pulls/44' ? pull : { workflow_runs: runs }));
}
test('Acceptance uses only the requested green head', () => {
  expect(check(pr, [green])).toEqual({ lane: 'acceptance', sha });
});
test.each([{ status: 'in_progress' }, { conclusion: 'failure' }, { conclusion: 'cancelled' }])(
  'a newer build blocks an earlier pass %o',
  (changes) => {
    expect(() => check(pr, [green, { ...green, id: 2, ...changes }])).toThrow();
  },
);
test.each([{ head_sha: 'other' }, { event: 'push' }, { pull_requests: [{ number: 43 }] }])(
  'unrelated CI cannot authorize deployment %o',
  (changes) => {
    expect(() => check(pr, [{ ...green, ...changes }])).toThrow();
  },
);
test.each([
  { state: 'closed' },
  { base: { ref: 'dev' } },
  { head: { ...pr.head, sha: 'other' } },
  { head: { ...pr.head, repo: { full_name: 'fork/game' } } },
])('rejects an ineligible PR %o', (changes) => {
  expect(() => check({ ...pr, ...changes }, [green])).toThrow();
});
test('requires an immutable full revision', () => {
  expect(() => check(pr, [green], { ...request, revision: 'main' })).toThrow();
});

const merged = {
  ...pr,
  state: 'closed',
  merged_at: '2026-12-22',
  merge_commit_sha: 'merge',
  head: { ...pr.head, ref: 'codex/iteration-34' },
};
function promote(pulls, run = green, tree = 'tested') {
  const responses = {
    'commits/merge/pulls': pulls,
    ['actions/workflows/ci.yml/runs?event=pull_request&head_sha=' + sha]: { workflow_runs: [run] },
    ['git/commits/' + sha]: { tree: { sha: 'tested' } },
    'git/commits/merge': { tree: { sha: tree } },
  };
  return beta('merge', repo, (path) => responses[path]);
}
test('only a merged iteration with the tested tree promotes the merge commit to Beta', () => {
  expect(promote([merged])).toEqual({ lane: 'beta', sha: 'merge' });
  expect(() => promote([merged], green, 'changed')).toThrow(/tree differs/);
  expect(() => promote([merged], { ...green, conclusion: 'failure' })).toThrow(/did not pass/);
});
test('direct pushes, unrelated merges and unmerged heads do not deploy', () => {
  expect(promote([])).toBeNull();
  expect(promote([{ ...merged, merged_at: null }])).toBeNull();
  expect(promote([{ ...merged, merge_commit_sha: 'other' }])).toBeNull();
  expect(promote([{ ...merged, head: { ...merged.head, ref: 'docs' } }])).toBeNull();
});
