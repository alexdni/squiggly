# Pattern detection

> Pattern-level interpretation from EEG features - not a diagnosis.

Squiggly reads a recording against a reference cohort of healthy adults of the same age and reports
what it shows in two tiers. **Tier 1** are descriptive EEG findings: signs with a long record in
clinical EEG that say where and how the recording is unusual and nothing about why. **Tier 2** are
phenotype screens: combinations of tier 1 findings that group studies report in a condition. They
rest on differences between group averages and are labelled as screens.

A pattern says a recording is unusual for the person's age. It does not identify a disorder. A
pattern that was assessed and did not fire is not a negative finding, and the app never prints one
as "not detected".

This page is generated from `lib/patterns/catalog.ts` and `lib/patterns/references.ts`
(`npx vite-node scripts/patterns/gen-docs.ts`). Every reference was checked against its PubMed
record or publisher page; each is listed with what it shows, including where it limits the pattern.

## How false positives are controlled

A single z-score threshold does not control false positives: with a few thousand features per
recording, about 1 in 20 is beyond 2 standard deviations by chance. So:

- Every pattern has a continuous score (the share of channels meeting its rule, for example). The
  score is computed for every healthy recording of the cohort, and the firing threshold is the
  larger of the default in `lib/patterns/config.ts` and the cohort's
  97.5th percentile. The share of the cohort a pattern still fires in
  is stored with the reference model and shown next to every finding.
- Spectral deviations are reported as clusters across neighbouring electrodes and neighbouring 1 Hz
  bins, and a cluster counts as a finding only when at most 5% of healthy recordings
  have one as large anywhere.
- Rules are gated. A channel that accounts for 40% or more of the coherence pairs beyond 2 SD, was
  interpolated, or was rejected far more than the others is left out of every rule. Rules that
  drowsiness would also satisfy read the awake epochs of the eyes-closed condition only, and are
  held back when there is under a minute of them. Excess fast activity is held back when the
  temporal sites also carry 30-45 Hz power, the signature of scalp muscle.
- Slow activity at a lateral site that was there before denoising and is gone after it is reported
  as removed, not dropped in silence.
- Sharp waves and other epileptiform activity cannot be found from z-scores. They are listed as
  not assessed.

### Thresholds in use

The defaults are the starting values of the design brief. Where the cohort shows a default would
fire in more than 2.5% of healthy adults, the cohort percentile replaces it: excess fast activity
needs more channels than six, a side-to-side difference more than 2 SD, and drowsiness and a flat
alpha response are far more common in healthy adults at rest than the defaults assumed. The rule
sentences below state the defaults; this table states what is applied.

| Score | What it measures | Default | Cohort 50th / 90th / 97.5th percentile | Threshold in use |
| --- | --- | --- | --- | --- |
| `generalized_slowing` | share of channels with relative theta or delta 2 SD above the cohort, in the condition where it is lowest | 0.5 | 0 / 0 / 0.1938 | 0.5 |
| `lateralized_slowing.spectral` | same-side asymmetry z of the weaker of two neighbouring pairs, divided by 2 (or of one pair in both conditions, divided by 2.5) | 1 | 0.689 / 1.172 / 1.731 | 1.731 |
| `lateralized_slowing.events` | slow bursts on the dominant side, when they are 75% of the lateralized bursts and span two minutes | 3 | 0 / 0 / 0 | 3 |
| `slow_posterior_rhythm.hz` | Hz by which the posterior median alpha peak is below 8.5 | 0 | -1.7 / -0.7 / 0 | 0 |
| `slow_posterior_rhythm.z` | minus the second lowest alpha-peak z among O1, O2, Pz, P3, P4 | 2 | 0.23 / 1.4 / 2.11 | 2.11 |
| `reduced_alpha_reactivity` | minus the relative rise of posterior alpha from eyes open to eyes closed (awake epochs) | -0.3 | -3.76 / -0.6887 / -0.243 | -0.243 |
| `excess_beta` | channels with relative 15-20 Hz or 20-30 Hz power 2 SD above the cohort | 6 | 0 / 3 / 12.27 | 12.27 |
| `reduced_posterior_alpha` | posterior sites with both alpha bands 2 SD below the cohort | 3 | 0 / 0 / 0 | 3 |
| `alpha_coherence_low` | share of alpha coherence pairs 2 SD below the cohort | 0.15 | 0.01307 / 0.1176 / 0.2339 | 0.2339 |
| `vigilance_instability.fraction` | share of eyes-closed epochs without posterior alpha | 0.3 | 0.115 / 0.5423 / 0.7913 | 0.7913 |
| `vigilance_instability.onset` | seconds before the 2-minute mark that a 20 s lapse of alpha began | 0 | -120 / 104 / 120 | 120 |
| `cognitive_decline_like` | number of the six component findings present | 3 | 0 / 1 / 2 | 3 |
| `inattentive_like` | central theta/beta z, when a frontal-midline theta cluster is present | 2 | 0 / 0.831 / 1.895 | 2 |

An analysis computed on linked ears is compared with the cohort on linked ears (696
recordings of model v5: the datasets with mastoid electrodes, re-referenced to the
mean of TP9 and TP10, and one recorded against the two ears). That cohort has its own thresholds,
in `lib/patterns/cohort-calibration.linked-ears.json`, and the same test applies to it. The fire
rates on this page are those of the average-reference cohort.

The current calibration (model v4, 870 recordings) is in
`lib/patterns/cohort-calibration.json`; a test fails if any pattern fires in more than
5% of the cohort.

## Vigilance and the alpha peak

Drowsiness changes every eyes-closed measure, so the eyes-closed condition is staged per 2 s epoch
from the posterior alpha rhythm: alpha present, alpha dropped, or theta and delta dominant. When
part of the condition was drowsy and at least a minute of it was awake, the spectral z-scores are
also computed over the awake epochs alone and the patterns use those.

The alpha peak is searched for over 7 to 14 Hz above a fitted aperiodic background and must be a
local maximum of the smoothed spectrum. A channel without such a peak has none; it is not given
the edge of the search range.

- [Donoghue T, Haller M, Peterson EJ, et al. Parameterizing neural power spectra into periodic and aperiodic components. Nat Neurosci 2020;23(12):1655-1665.](https://doi.org/10.1038/s41593-020-00744-x)  
  Fixed-band measures confuse a rhythm (its centre frequency, power and width) with the aperiodic background; a peak has to be measured above that background.
- [Corcoran AW, Alday PM, Schlesewsky M, Bornkessel-Schlesewsky I. Toward a reliable, automated method of individual alpha frequency (IAF) quantification. Psychophysiology 2018;55(7):e13064.](https://doi.org/10.1111/psyp.13064)  
  Peak detection on a smoothed spectrum found an alpha peak in 61 of 63 healthy adults and outperformed detection on the unsmoothed spectrum in simulations.
- [Santamaria J, Chiappa KH. The EEG of drowsiness in normal adults. J Clin Neurophysiol 1987;4(4):327-82.](https://doi.org/10.1097/00004691-198710000-00002)  
  The standard description of drowsiness in the normal adult EEG. Cited for the staging; PubMed holds no abstract, so its wording was not checked.
- [Olbrich S, Mulert C, Karch S, et al. EEG-vigilance and BOLD effect during simultaneous EEG/fMRI measurement. Neuroimage 2009;45(2):319-32.](https://doi.org/10.1016/j.neuroimage.2008.11.014)  
  An algorithm staged vigilance per short EEG segment from spectral and topographic information, and the stages were borne out by heart rate and BOLD differences.

## Tier 1: descriptive EEG findings

### Diffuse excess of slow activity (`generalized_slowing`)

**Rule.** Relative theta or delta power 2 SD or more above the cohort at half or more of the channels, in every recorded condition, with eyes-closed data taken from awake epochs.

**Associated in the literature with.** Diffuse cerebral dysfunction of any cause (medication, metabolic or toxic states, neurodegeneration). Nonspecific as to cause, and normal in drowsiness.

**In the reference cohort.** Fires in 0.3% of 870 healthy adults (model v4).

**Evidence.**

- [Rayi A, Bonda KC, Asuncion RMD. Encephalopathic EEG Patterns. StatPearls (NBK564371).](https://pubmed.ncbi.nlm.nih.gov/33232041/)  
  Most encephalopathies slow the dominant rhythm and the background; the patterns are sensitive for encephalopathy but do not tell its cause (toxic, metabolic, infectious, degenerative).
- [Kaplan PW. The EEG in metabolic encephalopathy and coma. J Clin Neurophysiol 2004;21(5):307-18.](https://pubmed.ncbi.nlm.nih.gov/15592005/)  
  The EEG has little specificity for aetiology; it gives a rough guide to the degree of cortical and subcortical dysfunction.
- [Blume WT. Drug effects on EEG. J Clin Neurophysiol 2006;23(4):306-11.](https://doi.org/10.1097/01.wnp.0000229137.94384.fa)  
  Excess beta and a mild increase of theta are the most common EEG changes caused by medication; diffuse delta can also be drug-caused and can resolve fully.
- [Britton JW, Frey LC, Hopp JL, et al. The Abnormal EEG. In: Electroencephalography (EEG): An Introductory Text and Atlas of Normal and Abnormal Findings in Adults, Children, and Infants. American Epilepsy Society, 2016 (NBK390357).](https://www.ncbi.nlm.nih.gov/books/NBK390357/)  
  Atlas chapter on focal and generalized slowing as signs of focal and diffuse cerebral dysfunction. Cited as a standard text; its wording was not checked line by line.

### Lateralized slowing (`lateralized_slowing`)

**Rule.** Theta or delta larger over one hemisphere: two neighbouring electrode pairs 2 SD or more from the cohort on the same side (or one pair 2.5 SD in both conditions), with that side itself slow against the cohort; or three or more detected slow bursts, at least three quarters of them on one side, across two or more minutes of the recording.

**Associated in the literature with.** Dysfunction of the underlying region; the cause is not specified by the EEG. Temporal intermittent rhythmic delta in particular is associated with temporal lobe epilepsy. Worth clinical review when it replicates.

**In the reference cohort.** Fires in 2.8% of 870 healthy adults (model v4).

**Evidence.**

- [Britton JW, Frey LC, Hopp JL, et al. The Abnormal EEG. In: Electroencephalography (EEG): An Introductory Text and Atlas of Normal and Abnormal Findings in Adults, Children, and Infants. American Epilepsy Society, 2016 (NBK390357).](https://www.ncbi.nlm.nih.gov/books/NBK390357/)  
  Atlas chapter on focal and generalized slowing as signs of focal and diffuse cerebral dysfunction. Cited as a standard text; its wording was not checked line by line.
- [van Putten MJAM, Tavy DLJ. Continuous quantitative EEG monitoring in hemispheric stroke patients using the brain symmetry index. Stroke 2004;35(11):2489-92.](https://doi.org/10.1161/01.STR.0000144649.49861.1d)  
  In 21 patients with acute hemispheric stroke, a spectral left-right symmetry index followed the clinical stroke score (rho about 0.86). A small monitoring study, not a validation of screening.
- [Reiher J, Beaudry M, Leduc CP. Temporal intermittent rhythmic delta activity (TIRDA) in the diagnosis of complex partial epilepsy: sensitivity, specificity and predictive value. Can J Neurol Sci 1989;16(4):398-401.](https://doi.org/10.1017/s0317167100029450)  
  Trains of 1-4 Hz anterior temporal delta, more abundant in drowsiness, were reported as a specific interictal sign of complex partial epilepsy.
- [Di Gennaro G, Quarato PP, Onorati P, et al. Localizing significance of temporal intermittent rhythmic delta activity (TIRDA) in drug-resistant focal epilepsy. Clin Neurophysiol 2003;114(1):70-8.](https://doi.org/10.1016/s1388-2457(02)00332-2)  
  Temporal intermittent rhythmic delta was found in 52 of 129 presurgical patients (40%) and went with mesial temporal lobe epilepsy. A selected population on prolonged video-EEG.
- [Accolla EA, Kaplan PW, Maeder-Ingvar M, et al. Clinical correlates of frontal intermittent rhythmic delta activity (FIRDA). Clin Neurophysiol 2011;122(1):27-31.](https://doi.org/10.1016/j.clinph.2010.06.005)  
  Frontal intermittent rhythmic delta was seen in 36 of 559 EEGs (6%), with structural lesions and encephalopathy and no specific cause; occasionally in healthy people during hyperventilation.
- [Gullapalli D, Fountain NB. Clinical correlation of occipital intermittent rhythmic delta activity. J Clin Neurophysiol 2003;20(1):35-41.](https://doi.org/10.1097/00004691-200302000-00004)  
  Occipital intermittent rhythmic delta occurs almost only in children (76 of 77 aged 18 or under) and goes with epilepsy, absence seizures included, not with acute encephalopathy.

### Lateralized attenuation of slow activity (`lateralized_attenuation`)

**Rule.** The same side-to-side difference as lateralized slowing, where the larger side is within the cohort range and the smaller side is 2 SD or more below it.

**Associated in the literature with.** Reduced activity over one hemisphere, or something between the cortex and the electrode (a fluid collection, electrode or impedance differences). Check the electrodes first.

**In the reference cohort.** Fires in 0.1% of 870 healthy adults (model v4).

**Evidence.**

- [Britton JW, Frey LC, Hopp JL, et al. The Abnormal EEG. In: Electroencephalography (EEG): An Introductory Text and Atlas of Normal and Abnormal Findings in Adults, Children, and Infants. American Epilepsy Society, 2016 (NBK390357).](https://www.ncbi.nlm.nih.gov/books/NBK390357/)  
  Atlas chapter on focal and generalized slowing as signs of focal and diffuse cerebral dysfunction. Cited as a standard text; its wording was not checked line by line.
- [van Putten MJAM, Tavy DLJ. Continuous quantitative EEG monitoring in hemispheric stroke patients using the brain symmetry index. Stroke 2004;35(11):2489-92.](https://doi.org/10.1161/01.STR.0000144649.49861.1d)  
  In 21 patients with acute hemispheric stroke, a spectral left-right symmetry index followed the clinical stroke score (rho about 0.86). A small monitoring study, not a validation of screening.

### Slow posterior alpha rhythm (`slow_posterior_rhythm`)

**Rule.** The eyes-closed alpha peak, as the median of O1, O2, Pz, P3 and P4, below 8.5 Hz, or 2 SD or more below the cohort for the age at two or more of those sites, over awake epochs.

**Associated in the literature with.** Encephalopathy, cognitive decline and medication effects. The alpha rhythm also slows with age, which is why the comparison is age-adjusted; drowsiness slows it too.

**In the reference cohort.** Fires in 3.3% of 870 healthy adults (model v4).

**Evidence.**

- [Aurlien H, Gjerde IO, Aarseth JH, et al. EEG background activity described by a large computerized database. Clin Neurophysiol 2004;115(3):665-73.](https://doi.org/10.1016/j.clinph.2003.10.019)  
  In 4,651 consecutive clinical EEGs the alpha rhythm slowed with age from 45 on, independently of other pathology; raters differed in the exact values.
- [Scally B, Burke MR, Bunce D, Delvenne JF. Resting-state EEG power and connectivity are associated with alpha peak frequency slowing in healthy aging. Neurobiol Aging 2018;71:149-155.](https://doi.org/10.1016/j.neurobiolaging.2018.07.004)  
  Older adults (n=32) had a slower alpha peak than young adults (n=37), and their lower fixed-band alpha power and connectivity disappeared when measured at their own peak: an age-adjusted comparison is needed.
- [Klimesch W. EEG alpha and theta oscillations reflect cognitive and memory performance: a review and analysis. Brain Res Rev 1999;29(2-3):169-95.](https://doi.org/10.1016/s0165-0173(98)00056-3)  
  Alpha frequency varies widely between people and with age and memory performance; alpha power is lowered and theta raised in various neurological disorders.
- [Babiloni C, Arakaki X, Azami H, et al. Measures of resting state EEG rhythms for clinical trials in Alzheimer's disease: Recommendations of an expert panel. Alzheimers Dement 2021;17(9):1528-1553.](https://doi.org/10.1002/alz.12311)  
  Expert panel: Alzheimer's disease with mild cognitive impairment or dementia shows abnormal peak frequency, power and interrelatedness of posterior alpha, and widespread delta and theta, related to disease progression. Standardisation is still needed.
- [Donoghue T, Haller M, Peterson EJ, et al. Parameterizing neural power spectra into periodic and aperiodic components. Nat Neurosci 2020;23(12):1655-1665.](https://doi.org/10.1038/s41593-020-00744-x)  
  Fixed-band measures confuse a rhythm (its centre frequency, power and width) with the aperiodic background; a peak has to be measured above that background.
- [Corcoran AW, Alday PM, Schlesewsky M, Bornkessel-Schlesewsky I. Toward a reliable, automated method of individual alpha frequency (IAF) quantification. Psychophysiology 2018;55(7):e13064.](https://doi.org/10.1111/psyp.13064)  
  Peak detection on a smoothed spectrum found an alpha peak in 61 of 63 healthy adults and outperformed detection on the unsmoothed spectrum in simulations.

### Reduced alpha reactivity (`reduced_alpha_reactivity`)

**Rule.** Posterior alpha power rises by less than 30% from eyes open to eyes closed. Labelled state-related when the eyes-closed condition turned drowsy early.

**Associated in the literature with.** Drowsiness first. Otherwise reported at group level in Alzheimer's disease, mild cognitive impairment and Lewy body dementia.

**In the reference cohort.** Fires in 1.3% of 870 healthy adults (model v4).

**Evidence.**

- [Babiloni C, Lizio R, Vecchio F, et al. Reactivity of cortical alpha rhythms to eye opening in mild cognitive impairment and Alzheimer's disease: an EEG study. J Alzheimers Dis 2010;22(4):1047-64.](https://doi.org/10.3233/JAD-2010-100798)  
  Posterior alpha reactivity to eye opening was high in normal elderly, intermediate in amnesic mild cognitive impairment and low in mild Alzheimer's disease, at group level.
- [Schumacher J, Thomas AJ, Peraza LR, et al. EEG alpha reactivity and cholinergic system integrity in Lewy body dementia and Alzheimer's disease. Alzheimers Res Ther 2020;12(1):46.](https://doi.org/10.1186/s13195-020-00613-6)  
  Occipital alpha reactivity to eye opening was reduced in Alzheimer's disease and more so in Lewy body dementia against controls, and followed the volume of the cholinergic nucleus basalis (rho 0.42).
- [Tagliazucchi E, Laufs H. Decoding wakefulness levels from typical fMRI resting-state data reveals reliable drifts between wakefulness and sleep. Neuron 2014;82(3):695-708.](https://doi.org/10.1016/j.neuron.2014.03.020)  
  Across 1,147 resting-state datasets a third of the subjects lost wakefulness within three minutes: drowsiness at rest is common in healthy people and must be monitored, and is not a pathological sign in itself.

### Excess fast activity (`excess_beta`)

**Rule.** Relative power at 15-20 Hz or 20-30 Hz 2 SD or more above the cohort at six or more channels, frontal or central among them, and not explained by scalp muscle activity (no excess of 30-45 Hz power at the temporal sites).

**Associated in the literature with.** Sedative medication (benzodiazepines, barbiturates) most often; also reported in insomnia and hyperarousal. Scalp muscle activity gives a similar picture.

**In the reference cohort.** Fires in 2.4% of 870 healthy adults (model v4).

**Evidence.**

- [Greenblatt DJ, Ehrenberg BL, Gunderman J, et al. Pharmacokinetic and electroencephalographic study of intravenous diazepam, midazolam, and placebo. Clin Pharmacol Ther 1989;45(4):356-65.](https://doi.org/10.1038/clpt.1989.41)  
  Double-blind crossover in 11 volunteers: diazepam and midazolam raised the 13-30 Hz share of EEG amplitude by about a fifth, following the plasma concentration and fading within 6 to 8 hours.
- [Blume WT. Drug effects on EEG. J Clin Neurophysiol 2006;23(4):306-11.](https://doi.org/10.1097/01.wnp.0000229137.94384.fa)  
  Excess beta and a mild increase of theta are the most common EEG changes caused by medication; diffuse delta can also be drug-caused and can resolve fully.
- [Whitham EM, Pope KJ, Fitzgibbon SP, et al. Scalp electrical recording during paralysis: quantitative evidence that EEG frequencies above 20 Hz are contaminated by EMG. Clin Neurophysiol 2007;118(8):1877-88.](https://doi.org/10.1016/j.clinph.2007.04.027)  
  Limit: under neuromuscular blockade (2 subjects) scalp power above 20 Hz fell 10- to 200-fold, so most scalp activity above 20 Hz can be muscle.
- [Goncharova II, McFarland DJ, Vaughan TM, Wolpaw JR. EMG contamination of EEG: spectral and topographical characteristics. Clin Neurophysiol 2003;114(9):1580-93.](https://doi.org/10.1016/s1388-2457(03)00093-2)  
  Limit: frontalis and temporalis muscle activity is broadband with peaks in the beta range that resemble EEG beta; even weak contraction reaches the vertex above 12 Hz.

### Reduced posterior alpha (`reduced_posterior_alpha`)

**Rule.** Relative power in both alpha bands (8-10 and 10-12 Hz) 2 SD or more below the cohort at three or more posterior sites with eyes closed, over awake epochs.

**Associated in the literature with.** Most often the low-voltage EEG, a heritable normal variant found in 5 to 10% of adults; also associated with anxiety and alcohol use disorders, drowsiness, and at group level with cognitive decline. Not specific.

**In the reference cohort.** Fires in 0.0% of 870 healthy adults (model v4).

**Evidence.**

- [Anokhin A, Steinlein O, Fischer C, et al. A genetic study of the human low-voltage electroencephalogram. Hum Genet 1992;90(1-2):99-112.](https://doi.org/10.1007/BF00210751)  
  The low-voltage EEG (no rhythmic alpha, especially occipital) follows autosomal dominant inheritance in 77 families: a heritable normal variant.
- [Enoch MA, Rohrbaugh JW, Davis EZ, et al. Relationship of genetically transmitted alpha EEG traits to anxiety disorders and alcoholism. Am J Med Genet 1995;60(5):400-8.](https://doi.org/10.1002/ajmg.1320600510)  
  Low-voltage alpha was found in about 10% of unrelated subjects and 5% of those free of alcoholism and anxiety; 14 of 17 low-voltage subjects had an anxiety disorder.
- [Enoch MA, White KV, Harris CR, et al. Association of low-voltage alpha EEG with a subtype of alcohol use disorders. Alcohol Clin Exp Res 1999;23(8):1312-9.](https://pubmed.ncbi.nlm.nih.gov/10470973/)  
  Replication: the low-voltage alpha trait was about three times more likely in people with alcohol use disorders and in people with anxiety disorders.
- [Lejko N, Larabi DI, Herrmann CS, et al. Alpha Power and Functional Connectivity in Cognitive Decline: A Systematic Review and Meta-Analysis. J Alzheimers Dis 2020;78(3):1047-1088.](https://doi.org/10.3233/JAD-200962)  
  Global resting alpha power is lower in Alzheimer's disease than in mild cognitive impairment (effect size -0.30, 6 studies) and in mild cognitive impairment than in healthy older adults (-1.49, 5 studies, high heterogeneity). Alpha connectivity results in mild cognitive impairment were mixed: both lower and higher than controls across 68 studies.

### Widespread low alpha coherence (`alpha_coherence_low`)

**Rule.** Alpha coherence on the average reference 2 SD or more below the cohort in 15% or more of the channel pairs, after leaving out suspect electrodes.

**Associated in the literature with.** Reported in Alzheimer's disease in small studies, with mixed results in mild cognitive impairment. Weak as a single finding, and dependent on the reference.

**In the reference cohort.** Fires in 2.6% of 870 healthy adults (model v4).

**Evidence.**

- [Locatelli T, Cursi M, Liberati D, et al. EEG coherence in Alzheimer's disease. Electroencephalogr Clin Neurophysiol 1998;106(3):229-37.](https://doi.org/10.1016/s0013-4694(97)00129-6)  
  Alpha coherence was decreased in 10 patients against 10 controls, most over temporo-parieto-occipital areas and more with worse impairment. A very small sample on a linked-ears reference.
- [Lejko N, Larabi DI, Herrmann CS, et al. Alpha Power and Functional Connectivity in Cognitive Decline: A Systematic Review and Meta-Analysis. J Alzheimers Dis 2020;78(3):1047-1088.](https://doi.org/10.3233/JAD-200962)  
  Global resting alpha power is lower in Alzheimer's disease than in mild cognitive impairment (effect size -0.30, 6 studies) and in mild cognitive impairment than in healthy older adults (-1.49, 5 studies, high heterogeneity). Alpha connectivity results in mild cognitive impairment were mixed: both lower and higher than controls across 68 studies.
- [Nunez PL, Srinivasan R, Westdorp AF, et al. EEG coherency. I: Statistics, reference electrode, volume conduction, Laplacians, cortical imaging, and interpretation at multiple scales. Electroencephalogr Clin Neurophysiol 1997;103(5):499-515.](https://doi.org/10.1016/s0013-4694(97)00066-7)  
  Caveat: the reference electrode and volume conduction distort scalp coherence; coherence on different references measures partly different things, so values are comparable only on the same reference.
- [Scally B, Burke MR, Bunce D, Delvenne JF. Resting-state EEG power and connectivity are associated with alpha peak frequency slowing in healthy aging. Neurobiol Aging 2018;71:149-155.](https://doi.org/10.1016/j.neurobiolaging.2018.07.004)  
  Older adults (n=32) had a slower alpha peak than young adults (n=37), and their lower fixed-band alpha power and connectivity disappeared when measured at their own peak: an age-adjusted comparison is needed.

### Early or frequent drowsiness (`vigilance_instability`)

**Rule.** With eyes closed, a stretch of 20 s or more without posterior alpha starting within two minutes of eye closure, or posterior alpha present in less than 70% of the epochs.

**Associated in the literature with.** Insufficient sleep or sedation most often. Drifting towards sleep during a resting recording is common in healthy people, so this is a statement about the state of the recording before it is one about the person.

**In the reference cohort.** Fires in 2.5% of 870 healthy adults (model v4).

**Evidence.**

- [Santamaria J, Chiappa KH. The EEG of drowsiness in normal adults. J Clin Neurophysiol 1987;4(4):327-82.](https://doi.org/10.1097/00004691-198710000-00002)  
  The standard description of drowsiness in the normal adult EEG. Cited for the staging; PubMed holds no abstract, so its wording was not checked.
- [Hegerl U, Hensch T. The vigilance regulation model of affective disorders and ADHD. Neurosci Biobehav Rev 2014;44:45-57.](https://doi.org/10.1016/j.neubiorev.2012.10.008)  
  Model paper: EEG vigilance stages are read from posterior alpha, its dropout and the rise of slow activity; unstable vigilance is proposed for mania and ADHD and hyperstable vigilance for depression. A theoretical review.
- [Olbrich S, Mulert C, Karch S, et al. EEG-vigilance and BOLD effect during simultaneous EEG/fMRI measurement. Neuroimage 2009;45(2):319-32.](https://doi.org/10.1016/j.neuroimage.2008.11.014)  
  An algorithm staged vigilance per short EEG segment from spectral and topographic information, and the stages were borne out by heart rate and BOLD differences.
- [Tagliazucchi E, Laufs H. Decoding wakefulness levels from typical fMRI resting-state data reveals reliable drifts between wakefulness and sleep. Neuron 2014;82(3):695-708.](https://doi.org/10.1016/j.neuron.2014.03.020)  
  Across 1,147 resting-state datasets a third of the subjects lost wakefulness within three minutes: drowsiness at rest is common in healthy people and must be monitored, and is not a pathological sign in itself.

### Cluster of spectral deviations (`deviation_cluster`)

**Rule.** A 1 Hz spectral feature 2 SD or more from the cohort with at least two neighbours (the next electrode, or the next 1 Hz bin) beyond 1.5 SD in the same direction; clusters that touch are merged. Reported as a finding when few healthy cohort recordings have a cluster as large.

**Associated in the literature with.** None stated. A description of where and at what frequency the recording differs from people of the same age.

**In the reference cohort.** Fires in 2.2% of 870 healthy adults (model v4).

**Evidence.**

- [John ER, Prichep LS, Fridman J, Easton P. Neurometrics: computer-assisted differential diagnosis of brain dysfunctions. Science 1988;239(4836):162-9.](https://doi.org/10.1126/science.3336779)  
  Age-regression equations describe EEG features from age 6 to 90; healthy people show only chance deviations from them, and patients a high incidence that grows with severity.
- [Prichep LS. Use of normative databases and statistical methods in demonstrating clinical utility of QEEG: importance and cautions. Clin EEG Neurosci 2005;36(2):82-7.](https://doi.org/10.1177/155005940503600207)  
  A normative database needs broad age sampling, stated inclusion criteria, enough artifact-free data and demonstrated sensitivity and specificity.
- [Maris E, Oostenveld R. Nonparametric statistical testing of EEG- and MEG-data. J Neurosci Methods 2007;164(1):177-90.](https://doi.org/10.1016/j.jneumeth.2007.03.024)  
  Judging the size of a cluster of neighbouring deviations against the largest cluster expected by chance controls the false alarm rate over many comparisons. Designed for group comparisons; applied here to one recording against the cohort.
- [Nuwer M. Assessment of digital EEG, quantitative EEG, and EEG brain mapping: report of the American Academy of Neurology and the American Clinical Neurophysiology Society. Neurology 1997;49(1):277-92.](https://doi.org/10.1212/wnl.49.1.277)  
  Limit: quantitative EEG only as an adjunct to the traditional EEG read by a skilled physician, and investigational for attention disorders, depression and mild head injury. PubMed marks the report as retired.

## Tier 2: phenotype screens

### Screen: pattern reported in cognitive decline (`cognitive_decline_like`)

**Rule.** Three or more of: generalized slowing; slow posterior rhythm; low alpha/theta ratio over parietal or occipital sites; reduced alpha reactivity that is not state-related; widespread low alpha coherence; low signal complexity at five or more channels.

**Associated in the literature with.** The combination of posterior alpha and slow-wave changes that group studies report in mild cognitive impairment and Alzheimer's dementia. Findings in mild cognitive impairment are less consistent than in dementia. A screen, not a diagnosis: medication, drowsiness and other causes of slowing give the same picture.

**In the reference cohort.** Fires in 0.1% of 870 healthy adults (model v4).

**Evidence.**

- [Babiloni C, Arakaki X, Azami H, et al. Measures of resting state EEG rhythms for clinical trials in Alzheimer's disease: Recommendations of an expert panel. Alzheimers Dement 2021;17(9):1528-1553.](https://doi.org/10.1002/alz.12311)  
  Expert panel: Alzheimer's disease with mild cognitive impairment or dementia shows abnormal peak frequency, power and interrelatedness of posterior alpha, and widespread delta and theta, related to disease progression. Standardisation is still needed.
- [Lejko N, Larabi DI, Herrmann CS, et al. Alpha Power and Functional Connectivity in Cognitive Decline: A Systematic Review and Meta-Analysis. J Alzheimers Dis 2020;78(3):1047-1088.](https://doi.org/10.3233/JAD-200962)  
  Global resting alpha power is lower in Alzheimer's disease than in mild cognitive impairment (effect size -0.30, 6 studies) and in mild cognitive impairment than in healthy older adults (-1.49, 5 studies, high heterogeneity). Alpha connectivity results in mild cognitive impairment were mixed: both lower and higher than controls across 68 studies.
- [Jelic V, Johansson SE, Almkvist O, et al. Quantitative electroencephalography in mild cognitive impairment: longitudinal changes and possible prediction of Alzheimer's disease. Neurobiol Aging 2000;21(4):533-40.](https://doi.org/10.1016/s0197-4580(00)00153-6)  
  Baseline alpha and theta relative power and mean frequency classified 85% of 27 people with mild cognitive impairment by whether they later progressed. A small sample.
- [Abásolo D, Hornero R, Gómez C, et al. Analysis of EEG background activity in Alzheimer's disease patients with Lempel-Ziv complexity and central tendency measure. Med Eng Phys 2006;28(4):315-22.](https://doi.org/10.1016/j.medengphy.2005.07.004)  
  Lempel-Ziv complexity was lower at parietal and occipital electrodes in Alzheimer's disease (p < 0.01). Only 11 patients and 11 controls.
- [Dauwels J, Vialatte F, Cichocki A. Diagnosis of Alzheimer's disease from EEG signals: where are we standing? Curr Alzheimer Res 2010;7(6):487-505.](https://doi.org/10.2174/156720510792231720)  
  Review: the three major effects of Alzheimer's disease on the EEG are slowing, reduced complexity and perturbed synchrony; it also sets out the limits of diagnosing from the EEG.

### Screen: raised theta/beta ratio with frontal-midline theta (`inattentive_like`)

**Rule.** Central theta/beta ratio 2 SD or more above the cohort together with a cluster of excess 4-8 Hz power at Fz or Cz, over awake epochs, and only when the posterior alpha rhythm is not slow.

**Associated in the literature with.** A raised theta/beta ratio has been studied in ADHD, where it is not a reliable diagnostic measure: a slow alpha rhythm and the aperiodic background both raise it. A screen, not a diagnosis.

**In the reference cohort.** Fires in 2.1% of 870 healthy adults (model v4).

**Evidence.**

- [Arns M, Conners CK, Kraemer HC. A decade of EEG Theta/Beta Ratio Research in ADHD: a meta-analysis. J Atten Disord 2013;17(5):374-83.](https://doi.org/10.1177/1087054712460087)  
  Limit: nine studies give effect sizes of 0.75 (ages 6-13) and 0.62 (6-18), called overestimates because of heterogeneity; an excessive theta/beta ratio is not a reliable diagnostic measure of ADHD.
- [Snyder SM, Hall JR. A meta-analysis of quantitative EEG power associated with attention-deficit hyperactivity disorder. J Clin Neurophysiol 2006;23(5):440-55.](https://doi.org/10.1097/01.wnp.0000221363.12503.78)  
  The earlier meta-analysis (9 studies, 1,498 people) reported a pooled theta/beta effect size of 3.08, with the caution that drowsiness and medication must be controlled. Later studies did not reproduce an effect of that size.
- [Lansbergen MM, Arns M, van Dongen-Boomsma M, et al. The increase in theta/beta ratio on resting-state EEG in boys with attention-deficit/hyperactivity disorder is mediated by slow alpha peak frequency. Prog Neuropsychopharmacol Biol Psychiatry 2011;35(1):47-52.](https://doi.org/10.1016/j.pnpbp.2010.08.004)  
  In 49 boys with ADHD and 49 controls the ratio was higher with fixed bands but not with bands set from each child's own alpha peak: a slow alpha rhythm inflates a fixed-band theta/beta ratio.
- [Robertson MM, Furlong S, Voytek B, et al. EEG power spectral slope differs by ADHD status and stimulant medication exposure in early childhood. J Neurophysiol 2019;122(6):2427-2437.](https://doi.org/10.1152/jn.00388.2019)  
  Limit: medication-naive young children with ADHD had a steeper aperiodic slope, and the slope followed the theta/beta ratio, so the ratio may reflect aperiodic activity more than theta.
- [Strzelczyk D, Vetsch A, Langer N. Theta-Beta Ratio in Attention Deficit Hyperactivity Disorder: A Multiverse Analysis. eLife reviewed preprint RP111114, 2026.](https://elifesciences.org/reviewed-preprints/111114)  
  Limit: per the eLife assessment, a multiverse analysis finds that differences in aperiodic activity drive the apparent theta/beta difference between ADHD and controls. A reviewed preprint, not a version of record.
- [Loo SK, Makeig S. Clinical utility of EEG in attention-deficit/hyperactivity disorder: a research update. Neurotherapeutics 2012;9(3):569-87.](https://doi.org/10.1007/s13311-012-0131-z)  
  Limit: the theta/beta ratio needs more validation before diagnostic use in the clinic.

### Screen: excess fast activity without drowsiness (`hyperarousal_like`)

**Rule.** Excess fast activity with eyes closed that passes the muscle check, in a recording without early drowsiness.

**Associated in the literature with.** Group studies of insomnia report more beta power in wakefulness, read as hyperarousal. Sedative medication produces the same sign, so both readings are always given. A screen, not a diagnosis.

**In the reference cohort.** Fires in 2.3% of 870 healthy adults (model v4).

**Evidence.**

- [Zhao W, Van Someren EJW, Li C, et al. EEG spectral analysis in insomnia disorder: A systematic review and meta-analysis. Sleep Med Rev 2021;59:101457.](https://doi.org/10.1016/j.smrv.2021.101457)  
  24 studies, 977 participants: insomnia disorder shows increased beta power throughout wakefulness and sleep, with increased theta and gamma power in wakefulness.
- [Colombo MA, Ramautar JR, Wei Y, et al. Wake High-Density Electroencephalographic Spatiospectral Signatures of Insomnia. Sleep 2016;39(5):1015-27.](https://doi.org/10.5665/sleep.5744)  
  51 people with insomnia against 43 controls: more broad-beta power (16-40 Hz) over the whole scalp with eyes closed, and less upper-alpha power frontally with eyes open.
- [Riemann D, Spiegelhalder K, Feige B, et al. The hyperarousal model of insomnia: a review of the concept and its evidence. Sleep Med Rev 2010;14(1):19-31.](https://doi.org/10.1016/j.smrv.2009.04.002)  
  Review: autonomic, neuroendocrine, electrophysiological and imaging studies show increased arousal in primary insomnia by night and by day.
- [Greenblatt DJ, Ehrenberg BL, Gunderman J, et al. Pharmacokinetic and electroencephalographic study of intravenous diazepam, midazolam, and placebo. Clin Pharmacol Ther 1989;45(4):356-65.](https://doi.org/10.1038/clpt.1989.41)  
  Double-blind crossover in 11 volunteers: diazepam and midazolam raised the 13-30 Hz share of EEG amplitude by about a fifth, following the plasma concentration and fading within 6 to 8 hours.

## Not reported

These are kept out of the output on purpose. They are not evaluated.

### `depression_like`

Frontal alpha asymmetry does not separate people with depression from controls in the larger analyses. The asymmetry is still given as a number (asym.alpha2.F3-F4), without a label.

- [van der Vinne N, Vollebregt MA, van Putten MJAM, Arns M. Frontal alpha asymmetry as a diagnostic marker in depression: Fact or fiction? A meta-analysis. Neuroimage Clin 2017;16:79-87.](https://doi.org/10.1016/j.nicl.2017.07.006)  
  16 studies (1,883 people with major depression, 2,161 controls): a negligible, non-significant effect (d = -0.007), so frontal alpha asymmetry has limited diagnostic value.
- [Kołodziej A, Magnuski M, Ruban A, Brzezicka A. No relationship between frontal alpha asymmetry and depressive disorders in a multiverse analysis of five studies. eLife 2021;10:e60595.](https://doi.org/10.7554/eLife.60595)  
  Across five independent datasets only 13 of 270 analyses gave a significant result.
- [Thibodeau R, Jorgensen RS, Kim S. Depression, anxiety, and resting frontal EEG asymmetry: a meta-analytic review. J Abnorm Psychol 2006;115(4):715-29.](https://doi.org/10.1037/0021-843X.115.4.715)  
  The earlier meta-analysis found moderate effects linking frontal asymmetry with depression and anxiety, with inconsistent findings and larger effects in shorter recordings; the later, larger analyses above did not bear it out.

### `anxiety_like`

No single resting EEG marker has adequate support. What the recording shows is described by the excess fast activity and reduced posterior alpha findings.

- [Enoch MA, Rohrbaugh JW, Davis EZ, et al. Relationship of genetically transmitted alpha EEG traits to anxiety disorders and alcoholism. Am J Med Genet 1995;60(5):400-8.](https://doi.org/10.1002/ajmg.1320600510)  
  Low-voltage alpha was found in about 10% of unrelated subjects and 5% of those free of alcoholism and anxiety; 14 of 17 low-voltage subjects had an anxiety disorder.
- [Whitham EM, Pope KJ, Fitzgibbon SP, et al. Scalp electrical recording during paralysis: quantitative evidence that EEG frequencies above 20 Hz are contaminated by EMG. Clin Neurophysiol 2007;118(8):1877-88.](https://doi.org/10.1016/j.clinph.2007.04.027)  
  Limit: under neuromuscular blockade (2 subjects) scalp power above 20 Hz fell 10- to 200-fold, so most scalp activity above 20 Hz can be muscle.

### `microstate_patterns`

Microstate values are reliable within a person, but the published differences are between group averages and of medium size, and eyes-open values repeat poorly. They are reported as numbers with their z-scores only.

- [Khanna A, Pascual-Leone A, Farzan F. Reliability of resting-state microstate features in electroencephalography. PLoS One 2014;9(12):e114163.](https://doi.org/10.1371/journal.pone.0114163)  
  In 10 healthy subjects over 3 sessions, features from shared maps were reliable (Cronbach alpha above 0.8, also with 19 electrodes); maps fitted per recording were not.
- [Kleinert T, Koenig T, Nash K, Wascher E. On the Reliability of the EEG Microstate Approach. Brain Topogr 2024;37(2):271-286.](https://doi.org/10.1007/s10548-023-00982-9)  
  In 583 people, duration, occurrence and coverage were reliable short term (ICC 0.87-0.92) and less so long term (0.67-0.85); transitions had poor retest reliability.
- [Rieger K, Diaz Hernandez L, Baenninger A, Koenig T. 15 Years of Microstate Research in Schizophrenia - Where Are We? A Meta-Analysis. Front Psychiatry 2016;7:22.](https://doi.org/10.3389/fpsyt.2016.00022)  
  Medium-size group effects in schizophrenia (class C more frequent, class D shorter): differences between group averages, not a way to classify one person.
