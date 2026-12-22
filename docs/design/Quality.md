# Quality checks

Use the Node version in `.nvmrc` and install dependencies with `npm ci`. Run `npm run lint` and `npm run format:check` locally before every commit. After editing, rerun both checks.

## Required checks

`npm run analyze` runs the checks below in order. The pull request workflow runs them before the test suites. For the whole workflow locally, install Chromium with `npx playwright install chromium` and run `npm run verify`.

| Command | What it checks |
| --- | --- |
| `npm run lint` | ESLint checks imports and unused variables. In production TypeScript it also checks promises, unsafe assignments and returns, unnecessary assertions, and switch coverage. A default branch can handle remaining variants. Modified cyclomatic complexity is capped at 20 and cognitive complexity at 37 per function. |
| `npm run format:check` | Prettier checks formatting. Use `npm run format` to apply it. |
| `npm run typecheck` | TypeScript checks the whole project, then compiles game and application code without browser libraries. |
| `npm run check:indexes` | A second TypeScript pass enables `noUncheckedIndexedAccess` and compares diagnostic counts per file with [the baseline](../../tools/index-diagnostics.json). |
| `npm run deadcode` | Knip checks unused files, exports and dependencies, including the separate lint workspace and deployment script. Review entry points before removing anything. |
| `npm run architecture` | Dependency-cruiser uses SWC to parse TypeScript. It rejects unresolved imports, runtime cycles, production imports from tests, and forbidden dependencies between layers. Presentation may import view types only. |
| `npm run lint:css` | Stylelint checks CSS correctness. Descending specificity is excluded because selectors span independently rendered screens. |

### Reducing indexed access errors

New files start at zero. Fix the affected lookup or narrow its type, then run `npm run check:indexes -- --update` and review the baseline diff. This command refuses increases. Run `npm run analyze` again before committing. The comparison counts errors per file, so one fix can mask one new issue in the same file. Inspect individual diagnostics with `npx tsc --noEmit --noUncheckedIndexedAccess`. When the baseline is empty, move the option into tsconfig.json and remove the extra pass.

## Reports on demand

These figures describe the Iteration 33 rollout. Regenerate them when reviewing future changes.

| Command | Initial finding |
| --- | --- |
| `npm run diagram` | Writes a grouped Mermaid graph to `architecture.mmd`. The graph includes type imports. The initial scan covered all 96 TypeScript source files and 601 dependencies. |
| `npm run complexity` | 41 functions scored above 15. Start with `carveRandomPaths` in `src/game/side-paths.ts` at 37. Preserve the order of random draws during any extraction. |
| `npm run duplication` | jscpd found 242 duplicated lines (1.34%). Of 23 matches, 22 were CSS. The remaining match covers checkpoint projection and trap discovery in two local game service save paths. Each path updates state differently. See `reports/duplication/`. |
| `npm run mutate` | Stryker runs Vitest against mutations in `src/game/dice.ts`. Tests caught 29 of 30 (96.67%). The survivor cleared an exception message. Tests require the RangeError and allow wording changes. Open `reports/mutation/mutation.html` for details. |

## Hosted analysis

Keep the checks reproducible locally. The [SonarQube JavaScript, TypeScript and CSS analyzer](https://docs.sonarsource.com/sonarqube-community-build/analyzing-source-code/languages/javascript-typescript-css) overlaps with local linting. A server would be useful if the team needs historical trends and shared issue tracking. [CodeQL's JavaScript and TypeScript queries](https://docs.github.com/en/code-security/reference/code-scanning/codeql/codeql-queries/javascript-typescript-built-in-queries) would complement these checks when server endpoints introduce new data flows. Revisit CodeQL before accepting network commands. Neither service is configured by this change.
