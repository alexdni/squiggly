import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { CHANNELS_10_20 } from '@/lib/eeg-labels';
import { labelOpacity } from '../electrodeLabels';
import { ELECTRODES, electrodesNearSlice } from '../electrodes';
import { mriTile } from '../mriSlices';
import { buildGrid, overlayAlpha, panelLayout, voxelCell } from '../sliceRender';

const coords: number[][] = [];
for (let x = -75; x <= 75; x += 5) for (let y = -90; y <= 70; y += 5) for (let z = -70; z <= 85; z += 5) coords.push([x, y, z]);
const grid = buildGrid(coords);
const names = (plane: 'axial' | 'coronal' | 'sagittal', at: number) => electrodesNearSlice(plane, at).map((e) => e.name).sort();

describe('electrode labels', () => {
  it('covers the 19 channels, odd numbers on the left (negative x)', () => {
    expect(Object.keys(ELECTRODES).sort()).toEqual([...CHANNELS_10_20].sort());
    for (const [name, [x]] of Object.entries(ELECTRODES)) {
      const n = Number(name.slice(-1));
      expect(Math.sign(x), name).toBe(Number.isNaN(n) ? 0 : n % 2 ? -1 : 1);
    }
  });

  it('labels the channels near a slice, without mirror-image pairs on top of each other', () => {
    expect(names('sagittal', 0)).toEqual(['Cz', 'Fz', 'Pz']);
    expect(names('coronal', -15)).toEqual(['C3', 'C4', 'Cz', 'T7', 'T8']);
    for (let x = -75; x <= 75; x += 5) {
      const near = names('sagittal', x);
      expect(near.includes('O1') && near.includes('O2')).toBe(false);
    }
  });

  it.each(['axial', 'coronal', 'sagittal'] as const)('%s: electrodes and voxels share one placement, inside the panel', (plane) => {
    const { fit, ox, oy, toPanel } = panelLayout(grid, plane, 360);
    const at = voxelCell(grid, plane, [-25, 40, 35])!;
    const p = toPanel([-25, 40, 35]);
    expect(p.x).toBeCloseTo(ox + (at.col + 0.5) * fit, 6);
    expect(p.y).toBeCloseTo(oy + (at.row + 0.5) * fit, 6);
    for (const mni of Object.values(ELECTRODES)) {
      const e = toPanel(mni);
      expect(e.x).toBeGreaterThan(10);
      expect(e.x).toBeLessThan(350);
      expect(e.y).toBeGreaterThan(16); // the name is drawn above the dot
      expect(e.y).toBeLessThan(358);
    }
  });

  it('3D: near side shown, far side hidden, midline kept from the side', () => {
    const left = new Vector3(3.5, 0, 0);
    expect(labelOpacity(new Vector3(1, 0, 0), left)).toBe(1);
    expect(labelOpacity(new Vector3(0, 1, 0), left)).toBe(1);
    expect(labelOpacity(new Vector3(-1, 0, 0), left)).toBe(0);
  });
});

describe('MRI backdrop', () => {
  it('picks the tile of the slice plane', () => {
    expect(mriTile('axial', -70)).toMatchObject({ sx: 0, sy: 0, topLeft: [-95, 95, -70], bottomRight: [95, -125, -70] });
    expect(mriTile('coronal', -45)).toMatchObject({ sx: 191, sy: 188, topLeft: [-95, -45, 112] });
    expect(mriTile('sagittal', 75)).toMatchObject({ sx: 6 * 221, sy: 3 * 188, topLeft: [75, -125, 112] });
  });

  it('shows the anatomy where there is little activity, outside the mask and without data', () => {
    expect(overlayAlpha(0.2, true, false)).toBe(0);
    expect(overlayAlpha(NaN, true, false)).toBe(0);
    expect(overlayAlpha(1, false, false)).toBe(0);
    expect(overlayAlpha(1, true, false)).toBeCloseTo(0.9);
    expect(overlayAlpha(1, true, true)).toBeLessThan(overlayAlpha(0.4, true, false));
  });
});
