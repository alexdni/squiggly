import type { Plane } from './sliceRender';

// Backdrop of the slice view: the fsaverage template MRI (the head model the kernel was built on), cut
// at the voxel grid's 5 mm planes by scripts/sloreta/build-mri-slices.py, 1 mm per pixel.

const COLUMNS = 8;
const STEP = 5;
const RANGE = { x: [-95, 95], y: [-125, 95], z: [-75, 112] } as const;
const SHEETS: Record<Plane, { url: string; first: number; count: number; col: 'x' | 'y'; row: 'y' | 'z' }> = {
  axial: { url: '/models/mri-axial.webp', first: -70, count: 32, col: 'x', row: 'y' },
  coronal: { url: '/models/mri-coronal.webp', first: -90, count: 33, col: 'x', row: 'z' },
  sagittal: { url: '/models/mri-sagittal.webp', first: -75, count: 31, col: 'y', row: 'z' },
};

export interface MriTile {
  /** pixels in the sheet */
  sx: number;
  sy: number;
  width: number;
  height: number;
  /** MNI points at the centres of the tile's top-left and bottom-right pixels */
  topLeft: [number, number, number];
  bottomRight: [number, number, number];
}

/** The tile nearest to a slice coordinate. */
export function mriTile(plane: Plane, coord: number): MriTile {
  const { first, count, col, row } = SHEETS[plane];
  const i = Math.max(0, Math.min(count - 1, Math.round((coord - first) / STEP)));
  const width = RANGE[col][1] - RANGE[col][0] + 1;
  const height = RANGE[row][1] - RANGE[row][0] + 1;
  const at = first + i * STEP;
  const point = (c: number, r: number): [number, number, number] =>
    plane === 'axial' ? [c, r, at] : plane === 'coronal' ? [c, at, r] : [at, c, r];
  return {
    sx: (i % COLUMNS) * width,
    sy: Math.floor(i / COLUMNS) * height,
    width,
    height,
    topLeft: point(RANGE[col][0], RANGE[row][1]),
    bottomRight: point(RANGE[col][1], RANGE[row][0]),
  };
}

const sheets = new Map<Plane, Promise<HTMLImageElement>>();

/** The sheet of a plane, fetched once per page. */
export function loadMriSheet(plane: Plane): Promise<HTMLImageElement> {
  let sheet = sheets.get(plane);
  if (!sheet) {
    sheet = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => {
        sheets.delete(plane); // the next mount tries again
        reject(new Error(`could not load ${SHEETS[plane].url}`));
      };
      img.src = SHEETS[plane].url;
    });
    sheets.set(plane, sheet);
  }
  return sheet;
}
