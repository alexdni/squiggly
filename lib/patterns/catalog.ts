// What each pattern is called, what the literature associates it with, and the sources for that.
// Tier 1 findings are EEG signs with a long clinical record; they say nothing about cause. Tier 2
// screens rest on differences between group averages and are labelled as screens. What the
// evidence does not carry is listed in NOT_REPORTED and is not evaluated at all.

import { REFS as R } from './references';
import type { PatternId, PatternReference } from './types';

export const DISCLAIMER = 'Pattern-level interpretation from EEG features - not a diagnosis.';

export interface PatternMeta {
  tier: 1 | 2;
  label: string;
  /** what the rule looks for, in a sentence */
  rule: string;
  associated_with: string;
  references: PatternReference[];
}

export const CATALOG: Record<PatternId, PatternMeta> = {
  generalized_slowing: {
    tier: 1,
    label: 'Diffuse excess of slow activity',
    rule: 'Relative theta or delta power 2 SD or more above the cohort at half or more of the channels, in every recorded condition, with eyes-closed data taken from awake epochs.',
    associated_with:
      'Diffuse cerebral dysfunction of any cause (medication, metabolic or toxic states, neurodegeneration). Nonspecific as to cause, and normal in drowsiness.',
    references: [R.rayi2026, R.kaplan2004, R.blume2006, R.britton2016],
  },
  lateralized_slowing: {
    tier: 1,
    label: 'Lateralized slowing',
    rule: 'Theta or delta larger over one hemisphere: two neighbouring electrode pairs 2 SD or more from the cohort on the same side (or one pair 2.5 SD in both conditions), with that side itself slow against the cohort; or three or more detected slow bursts, at least three quarters of them on one side, across two or more minutes of the recording.',
    associated_with:
      'Dysfunction of the underlying region; the cause is not specified by the EEG. Temporal intermittent rhythmic delta in particular is associated with temporal lobe epilepsy. Worth clinical review when it replicates.',
    references: [R.britton2016, R.vanPutten2004, R.reiher1989, R.diGennaro2003, R.accolla2011, R.gullapalli2003],
  },
  lateralized_attenuation: {
    tier: 1,
    label: 'Lateralized attenuation of slow activity',
    rule: 'The same side-to-side difference as lateralized slowing, where the larger side is within the cohort range and the smaller side is 2 SD or more below it.',
    associated_with:
      'Reduced activity over one hemisphere, or something between the cortex and the electrode (a fluid collection, electrode or impedance differences). Check the electrodes first.',
    references: [R.britton2016, R.vanPutten2004],
  },
  slow_posterior_rhythm: {
    tier: 1,
    label: 'Slow posterior alpha rhythm',
    rule: 'The eyes-closed alpha peak, as the median of O1, O2, Pz, P3 and P4, below 8.5 Hz, or 2 SD or more below the cohort for the age at two or more of those sites, over awake epochs.',
    associated_with:
      'Encephalopathy, cognitive decline and medication effects. The alpha rhythm also slows with age, which is why the comparison is age-adjusted; drowsiness slows it too.',
    references: [R.aurlien2004, R.scally2018, R.klimesch1999, R.babiloni2021, R.donoghue2020, R.corcoran2018],
  },
  reduced_alpha_reactivity: {
    tier: 1,
    label: 'Reduced alpha reactivity',
    rule: 'Posterior alpha power rises by less than 30% from eyes open to eyes closed. Labelled state-related when the eyes-closed condition turned drowsy early.',
    associated_with:
      "Drowsiness first. Otherwise reported at group level in Alzheimer's disease, mild cognitive impairment and Lewy body dementia.",
    references: [R.babiloni2010, R.schumacher2020, R.tagliazucchi2014],
  },
  excess_beta: {
    tier: 1,
    label: 'Excess fast activity',
    rule: 'Relative power at 15-20 Hz or 20-30 Hz 2 SD or more above the cohort at six or more channels, frontal or central among them, and not explained by scalp muscle activity (no excess of 30-45 Hz power at the temporal sites).',
    associated_with:
      'Sedative medication (benzodiazepines, barbiturates) most often; also reported in insomnia and hyperarousal. Scalp muscle activity gives a similar picture.',
    references: [R.greenblatt1989, R.blume2006, R.whitham2007, R.goncharova2003],
  },
  reduced_posterior_alpha: {
    tier: 1,
    label: 'Reduced posterior alpha',
    rule: 'Relative power in both alpha bands (8-10 and 10-12 Hz) 2 SD or more below the cohort at three or more posterior sites with eyes closed, over awake epochs.',
    associated_with:
      'Most often the low-voltage EEG, a heritable normal variant found in 5 to 10% of adults; also associated with anxiety and alcohol use disorders, drowsiness, and at group level with cognitive decline. Not specific.',
    references: [R.anokhin1992, R.enoch1995, R.enoch1999, R.lejko2020],
  },
  alpha_coherence_low: {
    tier: 1,
    label: 'Widespread low alpha coherence',
    rule: 'Alpha coherence on the average reference 2 SD or more below the cohort in 15% or more of the channel pairs, after leaving out suspect electrodes.',
    associated_with:
      "Reported in Alzheimer's disease in small studies, with mixed results in mild cognitive impairment. Weak as a single finding, and dependent on the reference.",
    references: [R.locatelli1998, R.lejko2020, R.nunez1997, R.scally2018],
  },
  vigilance_instability: {
    tier: 1,
    label: 'Early or frequent drowsiness',
    rule: 'With eyes closed, a stretch of 20 s or more without posterior alpha starting within two minutes of eye closure, or posterior alpha present in less than 70% of the epochs.',
    associated_with:
      'Insufficient sleep or sedation most often. Drifting towards sleep during a resting recording is common in healthy people, so this is a statement about the state of the recording before it is one about the person.',
    references: [R.santamaria1987, R.hegerl2014, R.olbrich2009, R.tagliazucchi2014],
  },
  deviation_cluster: {
    tier: 1,
    label: 'Cluster of spectral deviations',
    rule: 'A 1 Hz spectral feature 2 SD or more from the cohort with at least two neighbours (the next electrode, or the next 1 Hz bin) beyond 1.5 SD in the same direction; clusters that touch are merged. Reported as a finding when few healthy cohort recordings have a cluster as large.',
    associated_with: 'None stated. A description of where and at what frequency the recording differs from people of the same age.',
    references: [R.john1988, R.prichep2005, R.maris2007, R.nuwer1997],
  },
  cognitive_decline_like: {
    tier: 2,
    label: 'Screen: pattern reported in cognitive decline',
    rule: 'Three or more of: generalized slowing; slow posterior rhythm; low alpha/theta ratio over parietal or occipital sites; reduced alpha reactivity that is not state-related; widespread low alpha coherence; low signal complexity at five or more channels.',
    associated_with:
      "The combination of posterior alpha and slow-wave changes that group studies report in mild cognitive impairment and Alzheimer's dementia. Findings in mild cognitive impairment are less consistent than in dementia. A screen, not a diagnosis: medication, drowsiness and other causes of slowing give the same picture.",
    references: [R.babiloni2021, R.lejko2020, R.jelic2000, R.abasolo2006, R.dauwels2010],
  },
  inattentive_like: {
    tier: 2,
    label: 'Screen: raised theta/beta ratio with frontal-midline theta',
    rule: 'Central theta/beta ratio 2 SD or more above the cohort together with a cluster of excess 4-8 Hz power at Fz or Cz, over awake epochs, and only when the posterior alpha rhythm is not slow.',
    associated_with:
      'A raised theta/beta ratio has been studied in ADHD, where it is not a reliable diagnostic measure: a slow alpha rhythm and the aperiodic background both raise it. A screen, not a diagnosis.',
    references: [R.arns2013, R.snyder2006, R.lansbergen2011, R.robertson2019, R.strzelczyk2026, R.loo2012],
  },
  hyperarousal_like: {
    tier: 2,
    label: 'Screen: excess fast activity without drowsiness',
    rule: 'Excess fast activity with eyes closed that passes the muscle check, in a recording without early drowsiness.',
    associated_with:
      'Group studies of insomnia report more beta power in wakefulness, read as hyperarousal. Sedative medication produces the same sign, so both readings are always given. A screen, not a diagnosis.',
    references: [R.zhao2021, R.colombo2016, R.riemann2010, R.greenblatt1989],
  },
};

/** Patterns kept out of the output, with the reason. They are not evaluated. */
export const NOT_REPORTED: { id: string; reason: string; references: PatternReference[] }[] = [
  {
    id: 'depression_like',
    reason:
      'Frontal alpha asymmetry does not separate people with depression from controls in the larger analyses. The asymmetry is still given as a number (asym.alpha2.F3-F4), without a label.',
    references: [R.vanDerVinne2017, R.kolodziej2021, R.thibodeau2006],
  },
  {
    id: 'anxiety_like',
    reason:
      'No single resting EEG marker has adequate support. What the recording shows is described by the excess fast activity and reduced posterior alpha findings.',
    references: [R.enoch1995, R.whitham2007],
  },
  {
    id: 'microstate_patterns',
    reason:
      'Microstate values are reliable within a person, but the published differences are between group averages and of medium size, and eyes-open values repeat poorly. They are reported as numbers with their z-scores only.',
    references: [R.khanna2014, R.kleinert2024, R.rieger2016],
  },
];
