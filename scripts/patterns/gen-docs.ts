// Writes docs/pattern-detection.md from the pattern catalog, so the page and the code cannot drift:
//   npx vite-node scripts/patterns/gen-docs.ts
// lib/patterns/__tests__/docs.test.ts fails when the page is out of date.

import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderPatternDocs } from '../../lib/patterns/docs';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../docs/pattern-detection.md');
writeFileSync(out, renderPatternDocs());
console.log(`wrote ${out}`);
