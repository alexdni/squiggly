// Bundles the reference-cohort scripts into .norms/ (ignored). The private engine stays external.
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// see periodic-stub.ts
const skipPeriodicDetection = {
  name: 'skip-periodic-detection',
  setup(b) {
    b.onResolve({ filter: /features\/periodicArtifacts$/ }, () => ({ path: path.join(root, 'scripts/norms/periodic-stub.ts') }));
  },
};

for (const name of ['run-cohort', 'run-microstates', 'fit-norms', 'load-db']) {
  await build({
    entryPoints: [path.join(root, `scripts/norms/${name}.ts`)],
    outfile: path.join(root, `.norms/${name}.mjs`),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    external: ['@divergentneuro/biofeedback-core'],
    alias: { 'server-only': path.join(root, 'test/server-only-stub.ts') },
    tsconfig: path.join(root, 'tsconfig.json'),
    logLevel: 'warning',
    plugins: name === 'run-cohort' ? [skipPeriodicDetection] : [],
  });
}
console.log('built .norms/');
