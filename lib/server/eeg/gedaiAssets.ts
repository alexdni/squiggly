import 'server-only';
// The leadfield template GEDAI denoising needs. The files ship inside the private
// biofeedback-core package (assets/gedai), so they are read from node_modules at run time and are
// never bundled or sent to the browser. GEDAI_ASSETS_DIR overrides the location.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseGedaiAssets, type GedaiAssets } from '@divergentneuro/biofeedback-core';

const g = globalThis as typeof globalThis & { __gedaiAssets?: GedaiAssets };

const assetsDir = () =>
  process.env.GEDAI_ASSETS_DIR ||
  path.join(process.cwd(), 'node_modules/@divergentneuro/biofeedback-core/assets/gedai');

/** Parsed once per process (about 6 MB of files). Throws if the files are missing. */
export function loadGedaiAssets(): GedaiAssets {
  if (g.__gedaiAssets) return g.__gedaiAssets;
  const dir = assetsDir();
  const bytes = (name: string): ArrayBuffer => {
    const b = readFileSync(path.join(dir, name));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  };
  g.__gedaiAssets = parseGedaiAssets({
    names: JSON.parse(readFileSync(path.join(dir, 'leadfield_343_names.json'), 'utf8')) as string[],
    gram: bytes('leadfield_343.f64'),
    gainAv: bytes('leadfield_343_gain_av.f32'),
    geom: bytes('leadfield_343_proj_geom.f64'),
  });
  return g.__gedaiAssets;
}
