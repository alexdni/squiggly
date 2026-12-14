import 'server-only';
// The active reference model, read with the service role (the table has no policies for end
// users) and kept in memory: it is a few hundred kilobytes and changes only when a new version
// is loaded.

import { getServiceDatabaseClient } from '@/lib/server/serviceDb';
import type { NormModel } from './model';

const TTL_MS = 10 * 60 * 1000;
let cached: { at: number; model: NormModel | null } | null = null;

/** null when no model has been loaded (a self-hosted install without the cohort, for example). */
export async function getActiveNormModel(): Promise<NormModel | null> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.model;
  const { data, error } = await getServiceDatabaseClient()
    .from('reference_norm_models')
    .select('model')
    .eq('active', true)
    .execute();
  if (error) {
    console.error('Reference model could not be read:', error);
    return cached?.model ?? null;
  }
  const model = ((data as { model: NormModel }[] | null)?.[0]?.model ?? null) as NormModel | null;
  cached = { at: Date.now(), model };
  return model;
}
