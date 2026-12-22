// Loads a fitted reference model and its cohort rows into the database (service role).
//
//   node --env-file=.env.local .norms/load-db.mjs <dataDir> [--activate]
//
// Replaces any rows of the same version. --activate makes it the model the app reads.
// The model itself keeps every feature; only the per-recording rows are trimmed.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import type { NormModel } from '@/lib/server/norms/model';

const [dataDir, ...flags] = process.argv.slice(2);
const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const url = /^https?:\/\//.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!dataDir || !rawUrl || !key) throw new Error('usage: load-db <dataDir> [--activate], with NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY set');

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const model = JSON.parse(readFileSync(path.join(dataDir, 'model', 'model.json'), 'utf8')) as NormModel;
const validation = JSON.parse(readFileSync(path.join(dataDir, 'model', 'validation.json'), 'utf8'));
const rows = readFileSync(path.join(dataDir, 'model', 'recordings.jsonl'), 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((l) => {
    const row = JSON.parse(l) as { features: Record<string, number> };
    // psdrel.* is each psd.* bin over the channel's sum of bins, and asympsd.* the log ratio of two
    // psd.* bins: both are left out of the stored row
    const features = Object.fromEntries(Object.entries(row.features).filter(([k]) => !k.startsWith('psdrel.') && !k.startsWith('asympsd.')));
    return { model_version: model.version, ...row, features };
  });

const fail = (what: string, error: { message: string } | null) => {
  if (error) throw new Error(`${what}: ${error.message}`);
};

// In batches: a whole version's rows in one delete run into the database's statement timeout
for (;;) {
  const { data, error } = await db.from('reference_cohort_recordings').select('id').eq('model_version', model.version).limit(100);
  fail('list old rows', error);
  if (!data?.length) break;
  fail('remove old rows', (await db.from('reference_cohort_recordings').delete().eq('model_version', model.version).in('id', data.map((r) => r.id))).error);
}
fail('remove old version', (await db.from('reference_norm_models').delete().eq('version', model.version)).error);
fail('insert model', (await db.from('reference_norm_models').insert({ version: model.version, active: false, model, validation })).error);
for (let i = 0; i < rows.length; i += 50) {
  fail(`insert rows ${i}`, (await db.from('reference_cohort_recordings').insert(rows.slice(i, i + 50))).error);
}
if (flags.includes('--activate')) {
  fail('deactivate', (await db.from('reference_norm_models').update({ active: false }).neq('version', model.version)).error);
  fail('activate', (await db.from('reference_norm_models').update({ active: true }).eq('version', model.version)).error);
}
const { count } = await db.from('reference_cohort_recordings').select('*', { count: 'exact', head: true }).eq('model_version', model.version);
console.log(`loaded model ${model.version} (${flags.includes('--activate') ? 'active' : 'inactive'}) with ${count} cohort rows`);
