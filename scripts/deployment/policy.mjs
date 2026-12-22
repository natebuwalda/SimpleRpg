import assert from 'node:assert/strict';

export function assertGreen(pr, sha, repo, runs) {
  assert.equal(pr.head.repo.full_name, repo, 'Only same-repository PRs can deploy');
  assert.equal(pr.base.ref, 'main');
  assert.equal(pr.head.sha, sha, 'PR head changed');
  const latest = runs
    .filter(
      (run) =>
        run.head_sha === sha &&
        run.event === 'pull_request' &&
        run.pull_requests.some((link) => link.number === pr.number),
    )
    .sort((a, b) => b.id - a.id)[0];
  assert.equal(latest?.status, 'completed', 'No completed PR build for this head');
  assert.equal(latest.conclusion, 'success', 'PR build did not pass');
}

export function acceptance(input, repo, api) {
  assert.match(input.pr, /^[1-9]\d*$/);
  assert.match(input.revision, /^[a-f0-9]{40}$/);
  const pr = api('pulls/' + input.pr);
  assert.equal(pr.state, 'open');
  assertGreen(
    pr,
    input.revision,
    repo,
    api('actions/workflows/ci.yml/runs?event=pull_request&head_sha=' + input.revision).workflow_runs,
  );
  return { lane: 'acceptance', sha: input.revision };
}
