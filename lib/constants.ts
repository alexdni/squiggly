// Application Constants

import type { ReferenceKind } from './eeg-labels';

// File Upload
export const MAX_UPLOAD_SIZE = 209715200; // 200 MB in bytes
export const ALLOWED_FILE_EXTENSIONS = ['.edf', '.EDF', '.bdf', '.BDF', '.csv', '.CSV'];

// EEG Configuration
export const EXPECTED_CHANNELS_19 = 19;
export const EXPECTED_CHANNELS_21 = 21;
export const EXPECTED_CHANNELS_24 = 24;  // 10-10 montage (common 24-channel setup)

export const MONTAGE_10_20_19CH = [
  'Fp1', 'Fp2', 'F7', 'F3', 'Fz', 'F4', 'F8',
  'T7', 'C3', 'Cz', 'C4', 'T8',
  'P7', 'P3', 'Pz', 'P4', 'P8',
  'O1', 'O2'
];

export const MONTAGE_10_20_21CH = [
  'Fp1', 'Fp2', 'F7', 'F3', 'Fz', 'F4', 'F8',
  'T7', 'C3', 'Cz', 'C4', 'T8',
  'P7', 'P3', 'Pz', 'P4', 'P8',
  'O1', 'O2',
  'A1', 'A2'  // Ear references
];

// 10-10 system extended montage (24 channels - common clinical setup)
// Includes the 19-channel 10-20 base plus additional 10-10 positions
export const MONTAGE_10_10_24CH = [
  // Standard 10-20 positions
  'Fp1', 'Fp2', 'F7', 'F3', 'Fz', 'F4', 'F8',
  'T7', 'C3', 'Cz', 'C4', 'T8',
  'P7', 'P3', 'Pz', 'P4', 'P8',
  'O1', 'O2',
  // Additional 10-10 positions (common extensions)
  'FC1', 'FC2', 'CP1', 'CP2', 'Oz'
];

// Alternative 10-10 24-channel montage variations
export const MONTAGE_10_10_24CH_ALT1 = [
  // With frontocentral and centroparietal positions
  'Fp1', 'Fp2', 'F7', 'F3', 'Fz', 'F4', 'F8',
  'FC5', 'FC1', 'FC2', 'FC6',
  'T7', 'C3', 'Cz', 'C4', 'T8',
  'CP5', 'CP1', 'CP2', 'CP6',
  'P7', 'P3', 'Pz', 'P4', 'P8',
  'O1', 'O2'
];

export const MONTAGE_10_10_24CH_ALT2 = [
  // With ear references and Oz
  'Fp1', 'Fp2', 'F7', 'F3', 'Fz', 'F4', 'F8',
  'T7', 'C3', 'Cz', 'C4', 'T8',
  'P7', 'P3', 'Pz', 'P4', 'P8',
  'O1', 'Oz', 'O2',
  'A1', 'A2',
  'FC1', 'FC2'
];

// Legacy export for backwards compatibility
export const MONTAGE_10_20 = MONTAGE_10_20_19CH;

// Additional standard channels (10-10 system, old nomenclature, etc.)
export const ADDITIONAL_EEG_CHANNELS = [
  'T3', 'T4', 'T5', 'T6',  // Old nomenclature for T7, T8, P7, P8
  'Fpz', 'AFz', 'FCz', 'CPz', 'POz', 'Oz', 'Iz',  // Midline 10-10
  'AF3', 'AF4', 'AF7', 'AF8',  // Anterior frontal
  'FC1', 'FC2', 'FC3', 'FC4', 'FC5', 'FC6',  // Frontocentral
  'FT7', 'FT8', 'FT9', 'FT10',  // Frontotemporal
  'CP1', 'CP2', 'CP3', 'CP4', 'CP5', 'CP6',  // Centroparietal
  'TP7', 'TP8', 'TP9', 'TP10',  // Temporoparietal
  'PO3', 'PO4', 'PO7', 'PO8',  // Parieto-occipital
];

// All valid EEG channels (combined standard montages)
export const ALL_EEG_CHANNELS = [
  ...MONTAGE_10_20_21CH,
  ...ADDITIONAL_EEG_CHANNELS
];

// Auxiliary channels that should be processed but not as EEG
export const AUX_CHANNELS = {
  ecg: ['ecg', 'ECG', 'EKG', 'ekg'],
  eog: ['EOG', 'eog', 'HEOG', 'VEOG'],
};

// Channels to explicitly exclude (accelerometer, gyroscope, BioSemi aux, etc.)
export const EXCLUDED_CHANNEL_PATTERNS = [
  /^a[XYZ]$/i,    // Accelerometer: aX, aY, aZ
  /^g[XYZ]$/i,    // Gyroscope: gX, gY, gZ
  /^acc/i,        // acc, Acc, ACC
  /^gyro/i,       // gyro, Gyro, GYRO
  /^mag/i,        // Magnetometer
  /^temp/i,       // Temperature
  /^batt/i,       // Battery
  /^z-/i,         // Impedance measurements: z-Cz, z-F3, etc.
  /^EXG\d/i,      // BioSemi external channels: EXG1-EXG8
  /^Rail/i,       // BioSemi rail channels: Rail_Pos, Rail_Neg, Rail+, Rail-
  /^GSR/i,        // Galvanic skin response
  /^Erg/i,        // Ergometer
  /^Resp/i,       // Respiration
  /^Plet/i,       // Plethysmograph
  /^Status$/i,    // BioSemi status/trigger channel
  /^Trigger$/i,   // Trigger channel
  /^SAT$/i,       // Saturation channel
  /^Imp/i,        // Impedance channels: Impe_Fp1, Imp_Fp1, Impedance, etc.
  /mpe_/i,        // Truncated impedance labels (BDF 16-byte limit): mpe_FT10, mpe_TP10
];

// EO/EC Annotation Labels
export const EO_LABELS = ['EO', 'eo', 'eyes open', 'Eyes Open', 'EYES OPEN'];
export const EC_LABELS = ['EC', 'ec', 'eyes closed', 'Eyes Closed', 'EYES CLOSED'];

// EEG Bands
export const DEFAULT_BANDS = [
  { name: 'delta', low: 1, high: 4 },
  { name: 'theta', low: 4, high: 8 },
  { name: 'alpha1', low: 8, high: 10 },
  { name: 'alpha2', low: 10, high: 12 },
  { name: 'smr', low: 12, high: 15 },
  { name: 'beta2', low: 15, high: 20 },
  { name: 'hibeta', low: 20, high: 30 },
  { name: 'lowgamma', low: 30, high: 45 },
];

// Coherence Pairs
export const COHERENCE_PAIRS = [
  // Interhemispheric
  { ch1: 'Fp1', ch2: 'Fp2', type: 'interhemispheric' as const },
  { ch1: 'F3', ch2: 'F4', type: 'interhemispheric' as const },
  { ch1: 'C3', ch2: 'C4', type: 'interhemispheric' as const },
  { ch1: 'P3', ch2: 'P4', type: 'interhemispheric' as const },
  { ch1: 'O1', ch2: 'O2', type: 'interhemispheric' as const },
  { ch1: 'T7', ch2: 'T8', type: 'interhemispheric' as const },
  // Long-range
  { ch1: 'F3', ch2: 'P3', type: 'long_range' as const },
  { ch1: 'F3', ch2: 'O1', type: 'long_range' as const },
  { ch1: 'F4', ch2: 'P4', type: 'long_range' as const },
  { ch1: 'F4', ch2: 'O2', type: 'long_range' as const },
  { ch1: 'Fz', ch2: 'Pz', type: 'long_range' as const },
  { ch1: 'Cz', ch2: 'Pz', type: 'long_range' as const },
];

// Regional Channel Groups
export const REGIONAL_CHANNELS = {
  frontal: ['Fp1', 'Fp2', 'F7', 'F3', 'Fz', 'F4', 'F8'],
  central: ['C3', 'Cz', 'C4'],
  parietal: ['P7', 'P3', 'Pz', 'P4', 'P8'],
  occipital: ['O1', 'O2'],
  temporal: ['T7', 'T8'],
};

/** Nothing above this frequency is used anywhere in an analysis: it is the low-pass ceiling. */
export const ANALYSIS_MAX_HZ = 45;

// Preprocessing Defaults
// Read by lib/server/eeg/pipeline.ts (resolvePreprocessing). `artifact_mode: 'pipeline'` runs the biofeedback-core
// artifact profile; 'manual' only excludes user-marked artifact annotations.
export const ARTIFACT_PROFILES = [
  'gedai',
  'full',
  'conservative',
  'aggressive',
  'rejectionOnly',
  'legacy',
] as const;

/** GEDAI denoising strength: mild, balanced, strong. */
export const GEDAI_STRENGTHS = ['auto-', 'auto', 'auto+'] as const;
export type GedaiStrength = (typeof GEDAI_STRENGTHS)[number];
/**
 * Model-fit guard: when GEDAI would remove more than this median share of the signal per second,
 * its result is discarded and the `full` profile runs instead. On the 102 analysable 19-channel
 * recordings in storage (December 2026) the alpha lost from already-clean EEG grew steadily with
 * this score, passing 1 dB at the median above 0.4.
 */
export const GEDAI_MAX_MEDIAN_ENOVA = 0.4;
/** GEDAI needs at least this many EEG channels; with fewer the `full` profile runs instead. */
export const GEDAI_MIN_CHANNELS = 4;

export const ANALYSIS_REFERENCES = ['average', 'linked_ears', 'as_recorded'] as const;
export type AnalysisReference = (typeof ANALYSIS_REFERENCES)[number];
export const ANALYSIS_REFERENCE_LABELS: Record<AnalysisReference, string> = {
  average: 'Average',
  linked_ears: 'Linked ears',
  as_recorded: 'As recorded',
};

export const DEFAULT_PREPROCESSING_CONFIG = {
  artifact_mode: 'pipeline' as 'pipeline' | 'manual',
  profile: 'gedai' as (typeof ARTIFACT_PROFILES)[number],
  /** how much the `gedai` profile removes */
  gedai_strength: 'auto' as GedaiStrength,
  /** post-cleaning peak-to-peak ceiling per epoch, µV */
  rejection_threshold_uv: 160,
  /** ASR cutoff in standard deviations (lower = more aggressive); null = the profile's default */
  asr_k: null as number | null,
  line_freq: 60 as 50 | 60,
  high_pass_hz: 1,
  low_pass_hz: ANALYSIS_MAX_HZ,
  /** feature epoch length, seconds */
  epoch_duration: 2,
  /** subtract detected periodic artifacts (harmonic combs) from the raw EEG before cleaning */
  remove_periodic_artifacts: false,
  /** reference the metrics are computed on, applied after cleaning */
  reference: 'average' as AnalysisReference,
  /** the recording's own reference: 'auto' reads the channel labels, otherwise what the analyst stated */
  recorded_reference: 'auto' as 'auto' | ReferenceKind,
};

// Feature Extraction Defaults
export const DEFAULT_FEATURE_CONFIG = {
  bands: DEFAULT_BANDS,
  coherence_pairs: COHERENCE_PAIRS,
  compute_lzc: true,
  compute_asymmetry: true,
};

// Rule Engine Defaults
export const DEFAULT_RULE_CONFIG = {
  enabled: true,
  percentile_high: 90,
  percentile_low: 10,
};

// Default Analysis Config
export const DEFAULT_ANALYSIS_CONFIG = {
  preprocessing: DEFAULT_PREPROCESSING_CONFIG,
  features: DEFAULT_FEATURE_CONFIG,
  rules: DEFAULT_RULE_CONFIG,
};

// Storage Buckets
export const STORAGE_BUCKETS = {
  recordings: 'recordings',
  visuals: 'visuals',
  exports: 'exports',
};

// Queue Configuration
export const QUEUE_CONFIG = {
  max_retries: 3,
  retry_delay: 5000,
  timeout: 600000, // 10 minutes
};

// Risk Pattern Configurations
export const RISK_PATTERNS = [
  'adhd_like',
  'anxiety_like',
  'depression_like',
  'sleep_dysregulation',
  'hyper_arousal',
] as const;

// Export Types
export const EXPORT_TYPES = ['pdf', 'json', 'png', 'zip'] as const;

// Status Messages
export const STATUS_MESSAGES = {
  pending: 'Analysis queued',
  processing: 'Processing EEG data',
  completed: 'Analysis complete',
  failed: 'Analysis failed',
};

// Color Schemes for Bands
export const BAND_COLORS = {
  delta: '#7C3AED',
  theta: '#3B82F6',
  alpha1: '#06B6D4',
  alpha2: '#14B8A6',
  smr: '#10B981',
  beta2: '#F59E0B',
  hibeta: '#F97316',
  lowgamma: '#EF4444',
};
