import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const baselineFile = 'tools/index-diagnostics.json';
const baseline = JSON.parse(readFileSync(baselineFile, 'utf8'));
const result = spawnSync(
  process.execPath,
  ['node_modules/typescript/bin/tsc', '--noEmit', '--noUncheckedIndexedAccess', '--pretty', 'false'],
  { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 },
);
if (result.error) throw result.error;
// Count each diagnostic once. The compiler indents continuation lines.
const counts = new Map();
const diagnostics = result.stdout.split(/\r?\n/).filter((line) => line && !/^\s/.test(line));
for (const line of diagnostics) {
  const match = /^(.+?)\(\d+,\d+\): error TS\d+:/.exec(line);
  if (!match) throw new Error(line);
  const file = match[1].replaceAll('\\', '/');
  counts.set(file, (counts.get(file) ?? 0) + 1);
}
if (result.stderr || (result.status !== 0 && !(result.status === 1 && counts.size))) {
  throw new Error(result.stderr || 'Unexpected TypeScript exit code ' + result.status);
}
const current = Object.fromEntries(counts);
console.log(diagnostics.length + ' indexed access diagnostics in ' + counts.size + ' files.');
for (const file of new Set([...counts.keys(), ...Object.keys(baseline)])) {
  const total = current[file] ?? 0;
  const previous = baseline[file] ?? 0;
  if (total > previous) {
    console.error(file + ' increased from ' + previous + ' to ' + total);
    console.error(diagnostics.filter((line) => line.replaceAll('\\', '/').startsWith(file + '(')).join('\n'));
    process.exitCode = 1;
  } else if (total < previous && !process.argv.includes('--update')) {
    console.error(file + ' improved. Run npm run check:indexes -- --update to lower the baseline.');
    process.exitCode = 1;
  }
}
if (!process.exitCode && process.argv.includes('--update'))
  writeFileSync(baselineFile, JSON.stringify(current, Object.keys(current).sort(), 2) + '\n');
