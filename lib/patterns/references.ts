// The literature behind each pattern. Every entry was checked against its PubMed record (or the
// publisher's page where there is none) on 2026-12-19; `finding` states what the source shows,
// including where it limits the pattern. Sources that argue against a pattern are listed on
// purpose: a reader should see how strong the evidence is, not only that there is some.

import type { PatternReference } from './types';

const ref = (citation: string, url: string, finding: string): PatternReference => ({ citation, url, finding });

export const REFS = {
  rayi2026: ref(
    'Rayi A, Bonda KC, Asuncion RMD. Encephalopathic EEG Patterns. StatPearls (NBK564371).',
    'https://pubmed.ncbi.nlm.nih.gov/33232041/',
    'Most encephalopathies slow the dominant rhythm and the background; the patterns are sensitive for encephalopathy but do not tell its cause (toxic, metabolic, infectious, degenerative).'
  ),
  kaplan2004: ref(
    'Kaplan PW. The EEG in metabolic encephalopathy and coma. J Clin Neurophysiol 2004;21(5):307-18.',
    'https://pubmed.ncbi.nlm.nih.gov/15592005/',
    'The EEG has little specificity for aetiology; it gives a rough guide to the degree of cortical and subcortical dysfunction.'
  ),
  blume2006: ref(
    'Blume WT. Drug effects on EEG. J Clin Neurophysiol 2006;23(4):306-11.',
    'https://doi.org/10.1097/01.wnp.0000229137.94384.fa',
    'Excess beta and a mild increase of theta are the most common EEG changes caused by medication; diffuse delta can also be drug-caused and can resolve fully.'
  ),
  emmady2025: ref(
    'Emmady PD, Asuncion RMD, Anilkumar AC. EEG Abnormal Waveforms. StatPearls (NBK557655).',
    'https://pubmed.ncbi.nlm.nih.gov/32491587/',
    'Review of epileptiform and non-epileptiform abnormal waveforms, stressing that artifacts and benign variants must be told from true abnormalities.'
  ),
  britton2016: ref(
    'Britton JW, Frey LC, Hopp JL, et al. The Abnormal EEG. In: Electroencephalography (EEG): An Introductory Text and Atlas of Normal and Abnormal Findings in Adults, Children, and Infants. American Epilepsy Society, 2016 (NBK390357).',
    'https://www.ncbi.nlm.nih.gov/books/NBK390357/',
    'Atlas chapter on focal and generalized slowing as signs of focal and diffuse cerebral dysfunction. Cited as a standard text; its wording was not checked line by line.'
  ),
  vanPutten2004: ref(
    'van Putten MJAM, Tavy DLJ. Continuous quantitative EEG monitoring in hemispheric stroke patients using the brain symmetry index. Stroke 2004;35(11):2489-92.',
    'https://doi.org/10.1161/01.STR.0000144649.49861.1d',
    'In 21 patients with acute hemispheric stroke, a spectral left-right symmetry index followed the clinical stroke score (rho about 0.86). A small monitoring study, not a validation of screening.'
  ),
  diGennaro2003: ref(
    'Di Gennaro G, Quarato PP, Onorati P, et al. Localizing significance of temporal intermittent rhythmic delta activity (TIRDA) in drug-resistant focal epilepsy. Clin Neurophysiol 2003;114(1):70-8.',
    'https://doi.org/10.1016/s1388-2457(02)00332-2',
    'Temporal intermittent rhythmic delta was found in 52 of 129 presurgical patients (40%) and went with mesial temporal lobe epilepsy. A selected population on prolonged video-EEG.'
  ),
  reiher1989: ref(
    'Reiher J, Beaudry M, Leduc CP. Temporal intermittent rhythmic delta activity (TIRDA) in the diagnosis of complex partial epilepsy: sensitivity, specificity and predictive value. Can J Neurol Sci 1989;16(4):398-401.',
    'https://doi.org/10.1017/s0317167100029450',
    'Trains of 1-4 Hz anterior temporal delta, more abundant in drowsiness, were reported as a specific interictal sign of complex partial epilepsy.'
  ),
  aurlien2004: ref(
    'Aurlien H, Gjerde IO, Aarseth JH, et al. EEG background activity described by a large computerized database. Clin Neurophysiol 2004;115(3):665-73.',
    'https://doi.org/10.1016/j.clinph.2003.10.019',
    'In 4,651 consecutive clinical EEGs the alpha rhythm slowed with age from 45 on, independently of other pathology; raters differed in the exact values.'
  ),
  scally2018: ref(
    'Scally B, Burke MR, Bunce D, Delvenne JF. Resting-state EEG power and connectivity are associated with alpha peak frequency slowing in healthy aging. Neurobiol Aging 2018;71:149-155.',
    'https://doi.org/10.1016/j.neurobiolaging.2018.07.004',
    'Older adults (n=32) had a slower alpha peak than young adults (n=37), and their lower fixed-band alpha power and connectivity disappeared when measured at their own peak: an age-adjusted comparison is needed.'
  ),
  klimesch1999: ref(
    'Klimesch W. EEG alpha and theta oscillations reflect cognitive and memory performance: a review and analysis. Brain Res Rev 1999;29(2-3):169-95.',
    'https://doi.org/10.1016/s0165-0173(98)00056-3',
    'Alpha frequency varies widely between people and with age and memory performance; alpha power is lowered and theta raised in various neurological disorders.'
  ),
  babiloni2021: ref(
    "Babiloni C, Arakaki X, Azami H, et al. Measures of resting state EEG rhythms for clinical trials in Alzheimer's disease: Recommendations of an expert panel. Alzheimers Dement 2021;17(9):1528-1553.",
    'https://doi.org/10.1002/alz.12311',
    "Expert panel: Alzheimer's disease with mild cognitive impairment or dementia shows abnormal peak frequency, power and interrelatedness of posterior alpha, and widespread delta and theta, related to disease progression. Standardisation is still needed."
  ),
  schumacher2020: ref(
    "Schumacher J, Thomas AJ, Peraza LR, et al. EEG alpha reactivity and cholinergic system integrity in Lewy body dementia and Alzheimer's disease. Alzheimers Res Ther 2020;12(1):46.",
    'https://doi.org/10.1186/s13195-020-00613-6',
    "Occipital alpha reactivity to eye opening was reduced in Alzheimer's disease and more so in Lewy body dementia against controls, and followed the volume of the cholinergic nucleus basalis (rho 0.42)."
  ),
  babiloni2010: ref(
    "Babiloni C, Lizio R, Vecchio F, et al. Reactivity of cortical alpha rhythms to eye opening in mild cognitive impairment and Alzheimer's disease: an EEG study. J Alzheimers Dis 2010;22(4):1047-64.",
    'https://doi.org/10.3233/JAD-2010-100798',
    "Posterior alpha reactivity to eye opening was high in normal elderly, intermediate in amnesic mild cognitive impairment and low in mild Alzheimer's disease, at group level."
  ),
  tagliazucchi2014: ref(
    'Tagliazucchi E, Laufs H. Decoding wakefulness levels from typical fMRI resting-state data reveals reliable drifts between wakefulness and sleep. Neuron 2014;82(3):695-708.',
    'https://doi.org/10.1016/j.neuron.2014.03.020',
    'Across 1,147 resting-state datasets a third of the subjects lost wakefulness within three minutes: drowsiness at rest is common in healthy people and must be monitored, and is not a pathological sign in itself.'
  ),
  greenblatt1989: ref(
    'Greenblatt DJ, Ehrenberg BL, Gunderman J, et al. Pharmacokinetic and electroencephalographic study of intravenous diazepam, midazolam, and placebo. Clin Pharmacol Ther 1989;45(4):356-65.',
    'https://doi.org/10.1038/clpt.1989.41',
    'Double-blind crossover in 11 volunteers: diazepam and midazolam raised the 13-30 Hz share of EEG amplitude by about a fifth, following the plasma concentration and fading within 6 to 8 hours.'
  ),
  whitham2007: ref(
    'Whitham EM, Pope KJ, Fitzgibbon SP, et al. Scalp electrical recording during paralysis: quantitative evidence that EEG frequencies above 20 Hz are contaminated by EMG. Clin Neurophysiol 2007;118(8):1877-88.',
    'https://doi.org/10.1016/j.clinph.2007.04.027',
    'Limit: under neuromuscular blockade (2 subjects) scalp power above 20 Hz fell 10- to 200-fold, so most scalp activity above 20 Hz can be muscle.'
  ),
  goncharova2003: ref(
    'Goncharova II, McFarland DJ, Vaughan TM, Wolpaw JR. EMG contamination of EEG: spectral and topographical characteristics. Clin Neurophysiol 2003;114(9):1580-93.',
    'https://doi.org/10.1016/s1388-2457(03)00093-2',
    'Limit: frontalis and temporalis muscle activity is broadband with peaks in the beta range that resemble EEG beta; even weak contraction reaches the vertex above 12 Hz.'
  ),
  anokhin1992: ref(
    'Anokhin A, Steinlein O, Fischer C, et al. A genetic study of the human low-voltage electroencephalogram. Hum Genet 1992;90(1-2):99-112.',
    'https://doi.org/10.1007/BF00210751',
    'The low-voltage EEG (no rhythmic alpha, especially occipital) follows autosomal dominant inheritance in 77 families: a heritable normal variant.'
  ),
  enoch1995: ref(
    'Enoch MA, Rohrbaugh JW, Davis EZ, et al. Relationship of genetically transmitted alpha EEG traits to anxiety disorders and alcoholism. Am J Med Genet 1995;60(5):400-8.',
    'https://doi.org/10.1002/ajmg.1320600510',
    'Low-voltage alpha was found in about 10% of unrelated subjects and 5% of those free of alcoholism and anxiety; 14 of 17 low-voltage subjects had an anxiety disorder.'
  ),
  enoch1999: ref(
    'Enoch MA, White KV, Harris CR, et al. Association of low-voltage alpha EEG with a subtype of alcohol use disorders. Alcohol Clin Exp Res 1999;23(8):1312-9.',
    'https://pubmed.ncbi.nlm.nih.gov/10470973/',
    'Replication: the low-voltage alpha trait was about three times more likely in people with alcohol use disorders and in people with anxiety disorders.'
  ),
  lejko2020: ref(
    'Lejko N, Larabi DI, Herrmann CS, et al. Alpha Power and Functional Connectivity in Cognitive Decline: A Systematic Review and Meta-Analysis. J Alzheimers Dis 2020;78(3):1047-1088.',
    'https://doi.org/10.3233/JAD-200962',
    "Global resting alpha power is lower in Alzheimer's disease than in mild cognitive impairment (effect size -0.30, 6 studies) and in mild cognitive impairment than in healthy older adults (-1.49, 5 studies, high heterogeneity). Alpha connectivity results in mild cognitive impairment were mixed: both lower and higher than controls across 68 studies."
  ),
  locatelli1998: ref(
    "Locatelli T, Cursi M, Liberati D, et al. EEG coherence in Alzheimer's disease. Electroencephalogr Clin Neurophysiol 1998;106(3):229-37.",
    'https://doi.org/10.1016/s0013-4694(97)00129-6',
    'Alpha coherence was decreased in 10 patients against 10 controls, most over temporo-parieto-occipital areas and more with worse impairment. A very small sample on a linked-ears reference.'
  ),
  nunez1997: ref(
    'Nunez PL, Srinivasan R, Westdorp AF, et al. EEG coherency. I: Statistics, reference electrode, volume conduction, Laplacians, cortical imaging, and interpretation at multiple scales. Electroencephalogr Clin Neurophysiol 1997;103(5):499-515.',
    'https://doi.org/10.1016/s0013-4694(97)00066-7',
    'Caveat: the reference electrode and volume conduction distort scalp coherence; coherence on different references measures partly different things, so values are comparable only on the same reference.'
  ),
  hegerl2014: ref(
    'Hegerl U, Hensch T. The vigilance regulation model of affective disorders and ADHD. Neurosci Biobehav Rev 2014;44:45-57.',
    'https://doi.org/10.1016/j.neubiorev.2012.10.008',
    'Model paper: EEG vigilance stages are read from posterior alpha, its dropout and the rise of slow activity; unstable vigilance is proposed for mania and ADHD and hyperstable vigilance for depression. A theoretical review.'
  ),
  olbrich2009: ref(
    'Olbrich S, Mulert C, Karch S, et al. EEG-vigilance and BOLD effect during simultaneous EEG/fMRI measurement. Neuroimage 2009;45(2):319-32.',
    'https://doi.org/10.1016/j.neuroimage.2008.11.014',
    'An algorithm staged vigilance per short EEG segment from spectral and topographic information, and the stages were borne out by heart rate and BOLD differences.'
  ),
  santamaria1987: ref(
    'Santamaria J, Chiappa KH. The EEG of drowsiness in normal adults. J Clin Neurophysiol 1987;4(4):327-82.',
    'https://doi.org/10.1097/00004691-198710000-00002',
    'The standard description of drowsiness in the normal adult EEG. Cited for the staging; PubMed holds no abstract, so its wording was not checked.'
  ),
  john1988: ref(
    'John ER, Prichep LS, Fridman J, Easton P. Neurometrics: computer-assisted differential diagnosis of brain dysfunctions. Science 1988;239(4836):162-9.',
    'https://doi.org/10.1126/science.3336779',
    'Age-regression equations describe EEG features from age 6 to 90; healthy people show only chance deviations from them, and patients a high incidence that grows with severity.'
  ),
  prichep2005: ref(
    'Prichep LS. Use of normative databases and statistical methods in demonstrating clinical utility of QEEG: importance and cautions. Clin EEG Neurosci 2005;36(2):82-7.',
    'https://doi.org/10.1177/155005940503600207',
    'A normative database needs broad age sampling, stated inclusion criteria, enough artifact-free data and demonstrated sensitivity and specificity.'
  ),
  maris2007: ref(
    'Maris E, Oostenveld R. Nonparametric statistical testing of EEG- and MEG-data. J Neurosci Methods 2007;164(1):177-90.',
    'https://doi.org/10.1016/j.jneumeth.2007.03.024',
    'Judging the size of a cluster of neighbouring deviations against the largest cluster expected by chance controls the false alarm rate over many comparisons. Designed for group comparisons; applied here to one recording against the cohort.'
  ),
  nuwer1997: ref(
    'Nuwer M. Assessment of digital EEG, quantitative EEG, and EEG brain mapping: report of the American Academy of Neurology and the American Clinical Neurophysiology Society. Neurology 1997;49(1):277-92.',
    'https://doi.org/10.1212/wnl.49.1.277',
    'Limit: quantitative EEG only as an adjunct to the traditional EEG read by a skilled physician, and investigational for attention disorders, depression and mild head injury. PubMed marks the report as retired.'
  ),
  abasolo2006: ref(
    "Abásolo D, Hornero R, Gómez C, et al. Analysis of EEG background activity in Alzheimer's disease patients with Lempel-Ziv complexity and central tendency measure. Med Eng Phys 2006;28(4):315-22.",
    'https://doi.org/10.1016/j.medengphy.2005.07.004',
    "Lempel-Ziv complexity was lower at parietal and occipital electrodes in Alzheimer's disease (p < 0.01). Only 11 patients and 11 controls."
  ),
  dauwels2010: ref(
    "Dauwels J, Vialatte F, Cichocki A. Diagnosis of Alzheimer's disease from EEG signals: where are we standing? Curr Alzheimer Res 2010;7(6):487-505.",
    'https://doi.org/10.2174/156720510792231720',
    "Review: the three major effects of Alzheimer's disease on the EEG are slowing, reduced complexity and perturbed synchrony; it also sets out the limits of diagnosing from the EEG."
  ),
  jelic2000: ref(
    "Jelic V, Johansson SE, Almkvist O, et al. Quantitative electroencephalography in mild cognitive impairment: longitudinal changes and possible prediction of Alzheimer's disease. Neurobiol Aging 2000;21(4):533-40.",
    'https://doi.org/10.1016/s0197-4580(00)00153-6',
    'Baseline alpha and theta relative power and mean frequency classified 85% of 27 people with mild cognitive impairment by whether they later progressed. A small sample.'
  ),
  arns2013: ref(
    'Arns M, Conners CK, Kraemer HC. A decade of EEG Theta/Beta Ratio Research in ADHD: a meta-analysis. J Atten Disord 2013;17(5):374-83.',
    'https://doi.org/10.1177/1087054712460087',
    'Limit: nine studies give effect sizes of 0.75 (ages 6-13) and 0.62 (6-18), called overestimates because of heterogeneity; an excessive theta/beta ratio is not a reliable diagnostic measure of ADHD.'
  ),
  snyder2006: ref(
    'Snyder SM, Hall JR. A meta-analysis of quantitative EEG power associated with attention-deficit hyperactivity disorder. J Clin Neurophysiol 2006;23(5):440-55.',
    'https://doi.org/10.1097/01.wnp.0000221363.12503.78',
    'The earlier meta-analysis (9 studies, 1,498 people) reported a pooled theta/beta effect size of 3.08, with the caution that drowsiness and medication must be controlled. Later studies did not reproduce an effect of that size.'
  ),
  lansbergen2011: ref(
    'Lansbergen MM, Arns M, van Dongen-Boomsma M, et al. The increase in theta/beta ratio on resting-state EEG in boys with attention-deficit/hyperactivity disorder is mediated by slow alpha peak frequency. Prog Neuropsychopharmacol Biol Psychiatry 2011;35(1):47-52.',
    'https://doi.org/10.1016/j.pnpbp.2010.08.004',
    'In 49 boys with ADHD and 49 controls the ratio was higher with fixed bands but not with bands set from each child\'s own alpha peak: a slow alpha rhythm inflates a fixed-band theta/beta ratio.'
  ),
  robertson2019: ref(
    'Robertson MM, Furlong S, Voytek B, et al. EEG power spectral slope differs by ADHD status and stimulant medication exposure in early childhood. J Neurophysiol 2019;122(6):2427-2437.',
    'https://doi.org/10.1152/jn.00388.2019',
    'Limit: medication-naive young children with ADHD had a steeper aperiodic slope, and the slope followed the theta/beta ratio, so the ratio may reflect aperiodic activity more than theta.'
  ),
  strzelczyk2026: ref(
    'Strzelczyk D, Vetsch A, Langer N. Theta-Beta Ratio in Attention Deficit Hyperactivity Disorder: A Multiverse Analysis. eLife reviewed preprint RP111114, 2026.',
    'https://elifesciences.org/reviewed-preprints/111114',
    'Limit: per the eLife assessment, a multiverse analysis finds that differences in aperiodic activity drive the apparent theta/beta difference between ADHD and controls. A reviewed preprint, not a version of record.'
  ),
  loo2012: ref(
    'Loo SK, Makeig S. Clinical utility of EEG in attention-deficit/hyperactivity disorder: a research update. Neurotherapeutics 2012;9(3):569-87.',
    'https://doi.org/10.1007/s13311-012-0131-z',
    'Limit: the theta/beta ratio needs more validation before diagnostic use in the clinic.'
  ),
  zhao2021: ref(
    'Zhao W, Van Someren EJW, Li C, et al. EEG spectral analysis in insomnia disorder: A systematic review and meta-analysis. Sleep Med Rev 2021;59:101457.',
    'https://doi.org/10.1016/j.smrv.2021.101457',
    '24 studies, 977 participants: insomnia disorder shows increased beta power throughout wakefulness and sleep, with increased theta and gamma power in wakefulness.'
  ),
  colombo2016: ref(
    'Colombo MA, Ramautar JR, Wei Y, et al. Wake High-Density Electroencephalographic Spatiospectral Signatures of Insomnia. Sleep 2016;39(5):1015-27.',
    'https://doi.org/10.5665/sleep.5744',
    '51 people with insomnia against 43 controls: more broad-beta power (16-40 Hz) over the whole scalp with eyes closed, and less upper-alpha power frontally with eyes open.'
  ),
  riemann2010: ref(
    'Riemann D, Spiegelhalder K, Feige B, et al. The hyperarousal model of insomnia: a review of the concept and its evidence. Sleep Med Rev 2010;14(1):19-31.',
    'https://doi.org/10.1016/j.smrv.2009.04.002',
    'Review: autonomic, neuroendocrine, electrophysiological and imaging studies show increased arousal in primary insomnia by night and by day.'
  ),
  vanDerVinne2017: ref(
    'van der Vinne N, Vollebregt MA, van Putten MJAM, Arns M. Frontal alpha asymmetry as a diagnostic marker in depression: Fact or fiction? A meta-analysis. Neuroimage Clin 2017;16:79-87.',
    'https://doi.org/10.1016/j.nicl.2017.07.006',
    '16 studies (1,883 people with major depression, 2,161 controls): a negligible, non-significant effect (d = -0.007), so frontal alpha asymmetry has limited diagnostic value.'
  ),
  kolodziej2021: ref(
    'Kołodziej A, Magnuski M, Ruban A, Brzezicka A. No relationship between frontal alpha asymmetry and depressive disorders in a multiverse analysis of five studies. eLife 2021;10:e60595.',
    'https://doi.org/10.7554/eLife.60595',
    'Across five independent datasets only 13 of 270 analyses gave a significant result.'
  ),
  thibodeau2006: ref(
    'Thibodeau R, Jorgensen RS, Kim S. Depression, anxiety, and resting frontal EEG asymmetry: a meta-analytic review. J Abnorm Psychol 2006;115(4):715-29.',
    'https://doi.org/10.1037/0021-843X.115.4.715',
    'The earlier meta-analysis found moderate effects linking frontal asymmetry with depression and anxiety, with inconsistent findings and larger effects in shorter recordings; the later, larger analyses above did not bear it out.'
  ),
  khanna2014: ref(
    'Khanna A, Pascual-Leone A, Farzan F. Reliability of resting-state microstate features in electroencephalography. PLoS One 2014;9(12):e114163.',
    'https://doi.org/10.1371/journal.pone.0114163',
    'In 10 healthy subjects over 3 sessions, features from shared maps were reliable (Cronbach alpha above 0.8, also with 19 electrodes); maps fitted per recording were not.'
  ),
  kleinert2024: ref(
    'Kleinert T, Koenig T, Nash K, Wascher E. On the Reliability of the EEG Microstate Approach. Brain Topogr 2024;37(2):271-286.',
    'https://doi.org/10.1007/s10548-023-00982-9',
    'In 583 people, duration, occurrence and coverage were reliable short term (ICC 0.87-0.92) and less so long term (0.67-0.85); transitions had poor retest reliability.'
  ),
  rieger2016: ref(
    'Rieger K, Diaz Hernandez L, Baenninger A, Koenig T. 15 Years of Microstate Research in Schizophrenia - Where Are We? A Meta-Analysis. Front Psychiatry 2016;7:22.',
    'https://doi.org/10.3389/fpsyt.2016.00022',
    'Medium-size group effects in schizophrenia (class C more frequent, class D shorter): differences between group averages, not a way to classify one person.'
  ),
  accolla2011: ref(
    'Accolla EA, Kaplan PW, Maeder-Ingvar M, et al. Clinical correlates of frontal intermittent rhythmic delta activity (FIRDA). Clin Neurophysiol 2011;122(1):27-31.',
    'https://doi.org/10.1016/j.clinph.2010.06.005',
    'Frontal intermittent rhythmic delta was seen in 36 of 559 EEGs (6%), with structural lesions and encephalopathy and no specific cause; occasionally in healthy people during hyperventilation.'
  ),
  gullapalli2003: ref(
    'Gullapalli D, Fountain NB. Clinical correlation of occipital intermittent rhythmic delta activity. J Clin Neurophysiol 2003;20(1):35-41.',
    'https://doi.org/10.1097/00004691-200302000-00004',
    'Occipital intermittent rhythmic delta occurs almost only in children (76 of 77 aged 18 or under) and goes with epilepsy, absence seizures included, not with acute encephalopathy.'
  ),
  donoghue2020: ref(
    'Donoghue T, Haller M, Peterson EJ, et al. Parameterizing neural power spectra into periodic and aperiodic components. Nat Neurosci 2020;23(12):1655-1665.',
    'https://doi.org/10.1038/s41593-020-00744-x',
    'Fixed-band measures confuse a rhythm (its centre frequency, power and width) with the aperiodic background; a peak has to be measured above that background.'
  ),
  corcoran2018: ref(
    'Corcoran AW, Alday PM, Schlesewsky M, Bornkessel-Schlesewsky I. Toward a reliable, automated method of individual alpha frequency (IAF) quantification. Psychophysiology 2018;55(7):e13064.',
    'https://doi.org/10.1111/psyp.13064',
    'Peak detection on a smoothed spectrum found an alpha peak in 61 of 63 healthy adults and outperformed detection on the unsmoothed spectrum in simulations.'
  ),
} satisfies Record<string, PatternReference>;
