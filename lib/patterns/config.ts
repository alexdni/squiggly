// Every threshold of the pattern layer, in one place. These are the starting defaults; the
// reference model carries cohort-calibrated values (`NormModel.patterns`, written by
// scripts/norms/fit-norms.ts) that replace a default wherever the cohort shows the default would
// fire in more than 2.5% of healthy adults.

export const PATTERN_CONFIG = {
  /** share of the reference cohort a pattern may fire in: the thresholds are set at this percentile of its score */
  cohortPercentile: 0.975,
  /** a calibrated pattern that still fires in more of the cohort than this fails the calibration test */
  maxCohortFireRate: 0.05,

  cluster: {
    /** a cluster starts at a feature this far from the cohort ... */
    seedZ: 2.0,
    /** ... with at least `minNeighbours` adjacent features (next electrode, or next 1 Hz bin) beyond this, same sign */
    neighbourZ: 1.5,
    minNeighbours: 2,
    /** clusters listed per analysis, largest peak first */
    maxListed: 12,
    /**
     * A cluster is a finding when at most this share of healthy recordings have one as large in the
     * same family: half of 2.5%, because two families (relative and absolute power) are looked at.
     */
    maxCohortRate: 0.0125,
  },

  channelGate: {
    /** coherence pairs this far from the cohort are counted per channel */
    coherenceZ: 2,
    /** a channel in this share of them is suspect: one bad electrode, not a brain finding */
    pairShare: 0.4,
    /** fewer flagged pairs than this say nothing about any one channel */
    minFlaggedPairs: 10,
    /** or a channel rejected in this share of the recording, and this many times the median channel */
    rejectionShare: 0.25,
    rejectionFactor: 3,
  },

  /** a slow-band deviation this large before denoising and below `after` once cleaned is reported as removed */
  denoise: { before: 2, after: 1, sites: ['F7', 'F8', 'T7', 'T8', 'P7', 'P8'], bands: ['delta', 'theta'] },

  generalizedSlowing: { z: 2, fraction: 0.5 },
  lateralizedSlowing: {
    /** two adjacent pairs beyond this, same side ... */
    adjacentZ: 2,
    /** ... or one pair beyond this in both conditions */
    bothConditionsZ: 2.5,
    /** the larger side must itself be slow against the cohort by this much */
    excessZ: 1,
    /** else, the smaller side this far below the cohort is an attenuation, not slowing */
    attenuationZ: -2,
    events: { min: 3, sideShare: 0.75, minutes: 2 },
  },
  slowPosteriorRhythm: { hz: 8.5, z: -2, sites: 2 },
  reactivity: { minChange: 0.3 },
  excessBeta: { z: 2, channels: 6, emgZ: 2 },
  reducedPosteriorAlpha: { z: -2, sites: 3 },
  alphaCoherenceLow: { z: -2, fraction: 0.15 },
  vigilance: { onsetSec: 120, awakeFraction: 0.7 },
  cognitive: { components: 3, ratioZ: -2, lzcZ: -2, lzcChannels: 5 },
  inattentive: { tbrZ: 2 },
} as const;

/**
 * The default firing threshold of each calibrated score (a pattern fires at score ≥ threshold).
 * Scores are oriented so that larger is further from typical.
 */
export const DEFAULT_THRESHOLDS: Record<string, number> = {
  generalized_slowing: PATTERN_CONFIG.generalizedSlowing.fraction,
  /** largest same-side deviation, as a multiple of the rule's own z threshold */
  'lateralized_slowing.spectral': 1,
  'lateralized_slowing.events': PATTERN_CONFIG.lateralizedSlowing.events.min,
  /** Hz below the 8.5 Hz floor */
  'slow_posterior_rhythm.hz': 0,
  /** minus the second lowest posterior alpha-peak z */
  'slow_posterior_rhythm.z': -PATTERN_CONFIG.slowPosteriorRhythm.z,
  /** minus the relative change of posterior alpha from eyes open to eyes closed */
  reduced_alpha_reactivity: -PATTERN_CONFIG.reactivity.minChange,
  excess_beta: PATTERN_CONFIG.excessBeta.channels,
  reduced_posterior_alpha: PATTERN_CONFIG.reducedPosteriorAlpha.sites,
  alpha_coherence_low: PATTERN_CONFIG.alphaCoherenceLow.fraction,
  /** share of the eyes-closed epochs without alpha */
  'vigilance_instability.fraction': Number((1 - PATTERN_CONFIG.vigilance.awakeFraction).toFixed(4)),
  /** seconds before the 120 s mark that drowsiness set in */
  'vigilance_instability.onset': 0,
  cognitive_decline_like: PATTERN_CONFIG.cognitive.components,
  inattentive_like: PATTERN_CONFIG.inattentive.tbrZ,
};
