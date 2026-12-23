import assert from 'node:assert/strict';

function matchesPullRequest(run, pr) {
  if (run.pull_requests.length) return run.pull_requests.some((link) => link.number === pr.number);
  // GitHub can clear the association after merge. Require the original source as well as the exact SHA.
  return (
    Boolean(pr.merged_at) &&
    run.head_repository?.full_name === pr.head.repo.full_name &&
    run.head_branch === pr.head.ref
  );
}

function assertGreen(pr, sha, repo, api) {
  assert.equal(pr.head.repo.full_name, repo, 'Only same-repository PRs can deploy');
  assert.equal(pr.base.ref, 'main');
  assert.equal(pr.head.sha, sha, 'PR head changed');
  const runs = api('actions/workflows/ci.yml/runs?event=pull_request&head_sha=' + sha).workflow_runs;
  const latest = runs
    .filter((run) => run.head_sha === sha && run.event === 'pull_request' && matchesPullRequest(run, pr))
    .sort((a, b) => b.id - a.id)[0];
  assert.equal(latest?.status, 'completed', 'No completed PR build for this head');
  assert.equal(latest.conclusion, 'success', 'PR build did not pass');
}

export function acceptance(input, repo, api) {
  assert.match(input.pr, /^[1-9]\d*$/);
  assert.match(input.revision, /^[a-f0-9]{40}$/);
  const pr = api('pulls/' + input.pr);
  assert.equal(pr.state, 'open');
  assertGreen(pr, input.revision, repo, api);
  return { lane: 'acceptance', sha: input.revision };
}

export function beta(merge, repo, api) {
  const associated = api('commits/' + merge + '/pulls');
  const pr = associated.find(
    (candidate) =>
      candidate.merged_at &&
      candidate.merge_commit_sha === merge &&
      candidate.base.ref === 'main' &&
      /^codex\/iteration-\d+(?:-|$)/.test(candidate.head.ref),
  );
  if (!pr) return null;
  assertGreen(pr, pr.head.sha, repo, api);
  const tree = (sha) => api('git/commits/' + sha).tree.sha;
  assert.equal(tree(merge), tree(pr.head.sha), 'Merged tree differs from the tested iteration');
  return { lane: 'beta', sha: merge };
}

export function manual(input, repo, api, revision) {
  if (input.action === 'acceptance') return acceptance(input, repo, api);
  if (input.action === 'release') {
    assert.match(input.revision, /^v\d+\.\d+\.\d+$/);
    return { lane: 'production', sha: revision('refs/tags/' + input.revision) };
  }
  const lane = /^rollback-(acceptance|beta|production)$/.exec(input.action)?.[1];
  assert.ok(lane, 'Unknown deployment action');
  assert.match(input.revision, /^[a-f0-9]{40}$/);
  const previous = revision('refs/tags/deploy-history/' + lane + '/' + input.revision);
  assert.equal(previous, input.revision, 'Rollback tag must match the deployed revision');
  return { lane, sha: previous };
}
