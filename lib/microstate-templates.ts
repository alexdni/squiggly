// The microstate template maps every recording is fitted with. Safe to import in the browser
// (the page draws them).
//
// Derived from the healthy reference cohort (scripts/norms/microstate_check.py): 508,200 maps at
// field-strength peaks from 1,694 eyes-open and eyes-closed recordings of healthy adults, cleaned
// by this app's own pipeline, 2-20 Hz, average reference, clustered into four classes with
// polarity ignored. Two halves of the cohort give the same maps (spatial correlation 0.99 or
// more per class). The classes are named after the published maps they match: against the
// meta-microstate maps of Koenig et al. 2023 (Brain Topography) reduced to these 19 channels, the
// correlations are A 0.995, B 0.966, C 0.975, D 0.959. The published maps themselves are not
// used or stored here.
//
// A new template set changes every microstate number: give it a new id and fit the reference
// cohort again (scripts/norms/README.md).

import { CHANNELS_10_20 } from '@/lib/eeg-labels';

export interface MicrostateTemplates {
  /** class names */
  classes: readonly string[];
  /** one map per class over MICROSTATE_CHANNELS; only the shape matters, not the size or sign */
  maps: readonly (readonly number[])[];
}

/** Fp1 Fp2 F7 F3 Fz F4 F8 T7 C3 Cz C4 T8 P7 P3 Pz P4 P8 O1 O2 */
export const MICROSTATE_CHANNELS: readonly string[] = CHANNELS_10_20;
export const MICROSTATE_TEMPLATE_ID = 'cohort-2026-12-k4';
/** Below this much clean data the page says the numbers are less steady. */
export const MICROSTATE_SHORT_SECONDS = 120;

export const MICROSTATE_TEMPLATES: MicrostateTemplates = {
  classes: ['A', 'B', 'C', 'D'],
  maps: [
  // A
  [-0.1380, -0.2664, 0.0371, -0.0700, -0.1836, -0.2949, -0.3093, 0.2349, 0.1498, -0.0349, -0.2224, -0.2474, 0.4249, 0.3380, 0.1340, -0.0255, -0.0666, 0.4006, 0.1395],
  // B
  [-0.2015, -0.0494, -0.2999, -0.2567, -0.1336, 0.0154, 0.1241, -0.3019, -0.2522, -0.0337, 0.2112, 0.2978, -0.1897, -0.1280, 0.0767, 0.3428, 0.4460, 0.0106, 0.3221],
  // C
  [0.3268, 0.3142, 0.3010, 0.1858, 0.1579, 0.1656, 0.2593, 0.1656, -0.0659, -0.1619, -0.1039, 0.1150, -0.0584, -0.2811, -0.3816, -0.3226, -0.1273, -0.2359, -0.2526],
  // D
  [0.2244, 0.2166, 0.1476, 0.2662, 0.2834, 0.2483, 0.1170, -0.0001, 0.1374, 0.1692, 0.0928, -0.0616, -0.2512, -0.1308, -0.0742, -0.2046, -0.3588, -0.3948, -0.4269],
  ],
};

/** Where each map's two poles sit. */
export const MICROSTATE_TEMPLATE_NOTES: Record<string, string> = {
  A: 'left back against right front',
  B: 'right back against left front',
  C: 'forehead against parietal',
  D: 'frontal midline against occipital',
};
