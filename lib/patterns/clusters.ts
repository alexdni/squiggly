// Deviation clusters: groups of neighbouring 1 Hz spectral features that differ from the cohort
// in the same direction. One feature beyond 2 SD means little (about 1 in 20 is, by chance); a
// run of them across adjacent electrodes and adjacent frequencies is what a reader would point at
// on a z-score map. The size of a cluster is judged against the largest cluster each healthy
// cohort recording has, which is the logic of cluster-based tests (Maris & Oostenveld 2007).

import type { Condition } from '@/lib/analysis-results';
import { CHANNELS_10_20, LAPLACIAN_NEIGHBOURS } from '@/lib/eeg-labels';
import { HZ_BINS } from '@/lib/psd-bins';
import type { ComparedFeature } from '@/lib/reference-comparison';
import { PATTERN_CONFIG } from './config';
import type { DeviationCluster } from './types';

export const CLUSTER_FAMILIES = ['psdrel', 'psd'] as const;
export type ClusterFamily = (typeof CLUSTER_FAMILIES)[number];

const round = (v: number, d = 2) => Number(v.toFixed(d));

/** Share of cohort recordings whose largest cluster has at least this mass, from the 101 stored quantiles. */
export function cohortRateOf(mass: number, quantiles: number[] | undefined): number | null {
  if (!quantiles?.length) return null;
  let below = 0;
  while (below < quantiles.length && quantiles[below] < mass) below++;
  return round(1 - below / quantiles.length, 3);
}

/**
 * Clusters of one family in one condition, largest peak first. `skip` holds channels left out
 * (suspect electrodes).
 */
export function findClusters(
  features: Record<string, ComparedFeature>,
  family: ClusterFamily,
  condition: Condition,
  skip: ReadonlySet<string> = new Set(),
  /** the cohort's largest-cluster masses for the conditions this recording has */
  quantiles?: number[]
): DeviationCluster[] {
  const C = PATTERN_CONFIG.cluster;
  const channels = CHANNELS_10_20.filter((ch) => !skip.has(ch));
  const nHz = HZ_BINS.length;
  const index = new Map(channels.map((ch, i) => [ch, i] as const));
  const z = new Float64Array(channels.length * nHz).fill(NaN);
  channels.forEach((ch, c) => {
    HZ_BINS.forEach((hz, b) => {
      const f = features[`${family}.${hz}.${ch}`];
      if (f) z[c * nHz + b] = f[1];
    });
  });
  const neighboursOf = (node: number): number[] => {
    const c = Math.floor(node / nHz);
    const b = node % nHz;
    const out: number[] = [];
    if (b > 0) out.push(node - 1);
    if (b < nHz - 1) out.push(node + 1);
    for (const n of LAPLACIAN_NEIGHBOURS[channels[c]] ?? []) {
      const i = index.get(n as (typeof channels)[number]);
      if (i !== undefined) out.push(i * nHz + b);
    }
    return out;
  };

  const clusters: DeviationCluster[] = [];
  for (const sign of [1, -1] as const) {
    const inSet = (node: number) => sign * z[node] >= C.neighbourZ;
    const seen = new Uint8Array(z.length);
    for (let start = 0; start < z.length; start++) {
      if (seen[start] || !inSet(start)) continue;
      const nodes: number[] = [];
      const stack = [start];
      seen[start] = 1;
      let seeded = false;
      while (stack.length) {
        const node = stack.pop()!;
        nodes.push(node);
        const near = neighboursOf(node).filter(inSet);
        if (sign * z[node] >= C.seedZ && near.length >= C.minNeighbours) seeded = true;
        for (const n of near) {
          if (!seen[n]) {
            seen[n] = 1;
            stack.push(n);
          }
        }
      }
      if (!seeded) continue;
      let peak = nodes[0];
      let mass = 0;
      for (const n of nodes) {
        mass += Math.abs(z[n]);
        if (Math.abs(z[n]) > Math.abs(z[peak])) peak = n;
      }
      const sites = channels.filter((_, c) => nodes.some((n) => Math.floor(n / nHz) === c));
      const bins = nodes.map((n) => HZ_BINS[n % nHz]);
      clusters.push({
        family,
        condition,
        sign,
        peak: { site: channels[Math.floor(peak / nHz)], hz: HZ_BINS[peak % nHz], z: round(z[peak]) },
        sites,
        hz: [Math.min(...bins), Math.max(...bins)],
        size: nodes.length,
        mass: round(mass, 1),
        cohort_rate: cohortRateOf(mass, quantiles),
      });
    }
  }
  return clusters.sort((a, b) => Math.abs(b.peak.z) - Math.abs(a.peak.z));
}
