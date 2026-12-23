# Deploying Simple RPG

Use one PR from `codex/iteration-<number>` or `codex/iteration-<number>-<description>` to `main`. Keep the branch current with main before testing. CI checks the head commit. Failed browser runs retain traces and screenshots for seven days.

## Test on Acceptance

1. Wait for **PR build** to pass. Copy the full 40-character head SHA from the PR.
2. Open **Actions → Deploy game builds → Run workflow**. Select `main`, choose `acceptance`, and enter the PR number and SHA.
3. Check the job summary and [Acceptance](https://natebuwalda.github.io/SimpleRpg/acceptance/). Further pushes leave this build in place. Repeat the manual action to test a newer green commit.

The workflow checks the open PR, repository, base, exact head and latest matching CI result. Only the main workflow publishes. Keep the GitHub Pages environment restricted to main.

## Promote or release

- After acceptance approval, merge the PR. The push to main promotes the merged revision to [Beta](https://natebuwalda.github.io/SimpleRpg/beta/) if its Git tree matches the green PR head. The merge is the approval signal. Keep the branch until promotion finishes. A direct push or unrelated PR skips publication.
- For an explicitly approved [Production](https://natebuwalda.github.io/SimpleRpg/) release, choose `release` on main and enter the existing version tag, such as `v0.1.0`. Leave the PR field blank.

## Verification and recovery

The workflow resolves `deploy/acceptance`, `deploy/beta` and `deploy/production` to commits and substitutes only the requested target. Beta applies its own save-key patch. All three builds share one Pages artifact. Preflight checks the two unchanged entry scripts against the live site. Chromium checks the three editions, creates and resumes isolated saves, and compares the published entry scripts with the artifact. No personal browser data is used.

After verification, the workflow updates the target branch and records a permanent `deploy-history/<environment>/<sha>` tag in one Git push. The job needs permission to write these refs. Avoid editing them by hand.

For rollback, select `rollback-acceptance`, `rollback-beta` or `rollback-production` on main, enter the full SHA from that environment's history tag, and leave the PR blank. Rollback restores game code only. It cannot undo saved progress or migrations.

A failure before publication leaves the site alone. If live verification or recording fails, Pages may already serve the new build while the references still identify the last verified revision. Inspect the failed step and retry it for a transient error. To restore the previous version, roll back that same environment to its last verified SHA before deploying another environment.
