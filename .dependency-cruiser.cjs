// Fail if the TypeScript parser cannot load, before dependency-cruiser falls back.
require('@swc/core');
module.exports = {
  forbidden: [
    {
      name: 'no-runtime-cycles',
      severity: 'error',
      from: {},
      to: {
        circular: true,
        dependencyTypesNot: ['type-only'],
        viaOnly: { dependencyTypesNot: ['type-only'] },
      },
    },
    { name: 'no-unresolved-imports', severity: 'error', from: {}, to: { couldNotResolve: true } },
    { name: 'no-test-imports', severity: 'error', from: { path: '^src/' }, to: { path: '^(tests|e2e)/' } },
    {
      name: 'presentation-view-types-only',
      severity: 'error',
      from: { path: '^src/presentation/' },
      to: { path: '^src/view/', dependencyTypesNot: ['type-only'] },
    },
    ...Object.entries({
      game: ['game'],
      application: ['game', 'application'],
      infrastructure: ['game', 'application', 'infrastructure'],
      presentation: ['game', 'application', 'presentation', 'view'],
      view: ['game', 'application', 'presentation', 'view'],
    }).map(([layer, allowed]) => ({
      name: layer + '-dependencies',
      severity: 'error',
      from: { path: '^src/' + layer + '/' },
      to: { path: '^src/', pathNot: '^src/(' + allowed.join('|') + ')/' },
    })),
  ],
  options: {
    parser: 'swc',
    tsPreCompilationDeps: true,
    doNotFollow: { path: 'node_modules' },
  },
};
