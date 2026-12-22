import type { Plane } from './sliceRender';

// Where the 19 channels of the 10-20 system sit on the template head, for orientation labels on the
// source maps. MNI millimetres: MNE's standard_1020 positions projected onto the fsaverage scalp, the
// head model the kernel was built on. Not this person's measured electrode positions.
export const ELECTRODES: Record<string, [number, number, number]> = {
  Fp1: [-30, 85, -7],
  Fp2: [30, 85, -7],
  F7: [-70, 43, -11],
  F3: [-51, 54, 43],
  Fz: [0, 61, 69],
  F4: [53, 55, 41],
  F8: [72, 44, -12],
  T7: [-83, -16, -9],
  C3: [-68, -11, 66],
  Cz: [0, -9, 103],
  C4: [69, -10, 65],
  T8: [85, -15, -9],
  P7: [-76, -75, -3],
  P3: [-54, -80, 57],
  Pz: [0, -81, 82],
  P4: [57, -80, 58],
  P8: [76, -74, -2],
  O1: [-31, -117, 9],
  O2: [31, -116, 9],
};

/**
 * Electrodes further than this from a slice are not labelled on it. Just short of the lateral
 * offset of Fp1/Fp2 and O1/O2, whose labels would otherwise land on top of each other in a
 * midline sagittal cut.
 */
export const SLICE_REACH_MM = 30;

export interface SliceElectrode {
  name: string;
  mni: [number, number, number];
  /** distance from the slice plane, mm */
  distance: number;
}

/** Electrodes close enough to a slice to be labelled on it, nearest first. */
export function electrodesNearSlice(plane: Plane, coord: number): SliceElectrode[] {
  const axis = plane === 'sagittal' ? 0 : plane === 'coronal' ? 1 : 2;
  return Object.entries(ELECTRODES)
    .map(([name, mni]) => ({ name, mni, distance: Math.abs(mni[axis] - coord) }))
    .filter((e) => e.distance < SLICE_REACH_MM)
    .sort((a, b) => a.distance - b.distance);
}
