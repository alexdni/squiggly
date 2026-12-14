import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { analysisReadAccess } from '@/lib/server/shares';
import type { AnalysisResults, Condition } from '@/lib/analysis-results';
import type { ComparedFeature, ReferenceComparisonResponse } from '@/lib/reference-comparison';
import { comparabilityIssue, normFeatures } from '@/lib/server/norms/features';
import { compare, expectedAt, Z_P95 } from '@/lib/server/norms/model';
import { getActiveNormModel } from '@/lib/server/norms/store';

const sig = (v: number) => Number(v.toPrecision(4));

/**
 * GET /api/analyses/[id]/reference?age=34 - where this recording sits among the reference cohort
 * (healthy adults from public datasets, analysed with this pipeline) at the subject's age. The age
 * comes from the query, else from the recording.
 */
export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const access = await analysisReadAccess(user, params.id);
    if (!access) return NextResponse.json({ error: 'Analysis not found' }, { status: 404 });

    const { data: analysis } = await access.db.from('analyses').select('recording_id, results').eq('id', params.id).single();
    const row = analysis as { recording_id: string; results: AnalysisResults | null } | null;
    if (!row) return NextResponse.json({ error: 'Analysis not found' }, { status: 404 });
    const { data: recording } = await access.db.from('recordings').select('subject_age').eq('id', row.recording_id).single();
    const stored = (recording as { subject_age?: number | string | null } | null)?.subject_age;
    const recordingAge = stored === null || stored === undefined ? null : Number(stored);

    const model = await getActiveNormModel();
    const body: ReferenceComparisonResponse = { available: Boolean(model), age: null, recording_age: recordingAge, notes: [], conditions: {} };
    if (!model) return NextResponse.json(body);
    body.model = {
      version: model.version,
      age_min: model.age_min,
      age_max: model.age_max,
      n: { eo: model.conditions.eo?.n, ec: model.conditions.ec?.n },
      datasets: model.datasets,
    };

    const asked = new URL(request.url).searchParams.get('age');
    const age = asked !== null && asked !== '' ? Number(asked) : recordingAge;
    if (age === null || !Number.isFinite(age)) {
      body.reason = 'Enter the age of the person recorded to compare with the reference cohort.';
      return NextResponse.json(body);
    }
    if (age < model.age_min || age > model.age_max) {
      body.reason = `The reference cohort covers ages ${model.age_min} to ${model.age_max}; there is no comparison for age ${age}.`;
      return NextResponse.json(body);
    }
    const results = row.results;
    if (!results) {
      body.reason = 'This analysis has no results yet.';
      return NextResponse.json(body);
    }
    body.age = age;

    const meta = results.processing_metadata;
    const used = (meta?.config ?? meta?.preprocessing_config ?? {}) as Record<string, unknown>;
    const p = model.preprocessing;
    if (
      (typeof used.high_pass_hz === 'number' && used.high_pass_hz !== p.high_pass_hz) ||
      (typeof used.low_pass_hz === 'number' && used.low_pass_hz !== p.low_pass_hz)
    ) {
      body.notes.push(
        `This analysis was filtered at ${used.high_pass_hz}-${used.low_pass_hz} Hz; the reference cohort at ${p.high_pass_hz}-${p.low_pass_hz} Hz. Values near the filter edges are not comparable.`
      );
    }

    for (const cond of ['eo', 'ec'] as Condition[]) {
      const fits = model.conditions[cond]?.features;
      if (!fits || !results.band_power?.[cond]) continue;
      const issue = comparabilityIssue(results, cond);
      if (issue) {
        body.conditions[cond] = { issue, features: {} };
        continue;
      }
      const features: Record<string, ComparedFeature> = {};
      for (const [key, value] of Object.entries(normFeatures(results, cond))) {
        const fit = fits[key];
        const c = fit && compare(key, fit, value, age);
        if (c) features[key] = [sig(c.value), Number(c.z.toFixed(2)), sig(c.p5), sig(c.p50), sig(c.p95)];
      }
      body.conditions[cond] = { features };

      const ages: number[] = [];
      for (let a = model.age_min; a <= model.age_max; a += 2) ages.push(a);
      const channels: Record<string, { p5: number[]; p50: number[]; p95: number[] }> = {};
      for (const [key, fit] of Object.entries(fits)) {
        if (!key.startsWith('iaf.')) continue;
        const mu = ages.map((a) => expectedAt(fit, a));
        const hz = (v: number) => Number(v.toFixed(2));
        channels[key.slice(4)] = { p5: mu.map((m) => hz(m - Z_P95 * fit[3])), p50: mu.map(hz), p95: mu.map((m) => hz(m + Z_P95 * fit[3])) };
      }
      (body.iaf_curves ??= {})[cond] = { ages, channels };
    }
    return NextResponse.json(body);
  } catch (error) {
    console.error('Error building reference comparison:', error);
    return NextResponse.json({ error: 'Failed to build the reference comparison' }, { status: 500 });
  }
}
