import { describe, it, expect } from 'vitest';
import type { DetectedEventResult } from '@/lib/analysis-results';
import { buildSessionPatterns } from '@/lib/server/mcp/patterns';
import type { AnalysisInput } from '@/lib/server/mcp/summary';
import { makeRecording, makeResults } from './fixtures';
import { modelFor } from './normModel';

const part = (conditions: ('eo' | 'ec')[], over: Partial<AnalysisInput> = {}): AnalysisInput => {
  const recording = makeRecording({ condition_type: conditions.length === 2 ? 'BOTH' : conditions[0] === 'eo' ? 'EO' : 'EC' });
  return { analysisId: `an-${recording.id}`, recording: { ...recording, filename: '' } as never, status: 'completed', results: makeResults({ conditions }), config: null, ...over };
};

const burst = (startSec: number, over: Partial<DetectedEventResult> = {}): DetectedEventResult => ({
  id: startSec.toString(16).padStart(16, '0'),
  category: 'slowing',
  pattern: 'intermittent-theta',
  startSec,
  endSec: startSec + 1,
  channels: ['F7', 'T7'],
  confidence: 0.6,
  evidence: { side: 'left' },
  handling: 'noted',
  source: 'detector',
  ...over,
});

type Out = { fired: { id: string; sites: string[]; events?: { id: string }[]; references: object[] }[]; not_assessed: { id: string; reason: string }[]; assessed: string[]; how_to_read: string };

describe('MCP session patterns', () => {
  it('never returns the stored age, in range or out of it', () => {
    const p = part(['eo', 'ec']);
    const model = modelFor(p.results);
    const inRange = JSON.stringify(buildSessionPatterns({ both: p }, model, { [p.recording.id]: 57 }, null));
    expect(inRange).not.toMatch(/\b57\b/);
    const out = buildSessionPatterns({ both: p }, model, { [p.recording.id]: 93 }, null) as Out;
    expect(JSON.stringify(out)).not.toMatch(/\b93\b/);
    expect(out.not_assessed.find((n) => n.id === 'generalized_slowing')!.reason).toMatch(/outside the cohort's range \(18 to 80\)/);
    // an age the caller passed is theirs to see
    const asked = buildSessionPatterns({ both: p }, model, {}, 93) as Out;
    expect(asked.not_assessed.find((n) => n.id === 'generalized_slowing')!.reason).toMatch(/no comparison for age 93/);
    // none stored, none passed
    const none = buildSessionPatterns({ both: p }, model, {}, null) as Out;
    expect(none.not_assessed.find((n) => n.id === 'generalized_slowing')!.reason).toMatch(/^No age is stored/);
  });

  it('gives citations without links, and reads stored events as data', () => {
    const p = part(['eo', 'ec']);
    p.results!.events = [
      burst(100, { channels: ['F7', 'Anna Smith', 'T7', 'https://storage.example.test/x.edf'] }),
      burst(200),
      burst(400),
      burst(500, { id: 'Anna Smith <b>' }),
      burst(Number.NaN),
      burst(600, { channels: 'Anna' as never }),
    ];
    const out = buildSessionPatterns({ both: p }, modelFor(p.results), { [p.recording.id]: 40 }, null) as Out;
    const text = JSON.stringify(out);
    expect(text).not.toMatch(/Anna|https?:\/\/|storage\.example/);
    const lateral = out.fired.find((f) => f.id === 'lateralized_slowing')!;
    expect(lateral.sites).toEqual(['F7', 'T7']);
    expect(lateral.events!.map((e) => e.id)).toEqual([100, 200, 400].map((s) => s.toString(16).padStart(16, '0')));
    for (const f of out.fired) for (const r of f.references) expect(Object.keys(r).sort()).toEqual(['citation', 'finding']);
    expect(out.how_to_read).toMatch(/never diagnoses/);
  });

  it('reads eyes-open and eyes-closed recordings of one session together', () => {
    const eo = part(['eo']);
    const ec = part(['ec']);
    const out = buildSessionPatterns({ eo, ec }, null, {}, null) as Out;
    expect(out.assessed).toContain('reduced_alpha_reactivity');
    // one recording alone cannot say
    const alone = buildSessionPatterns({ ec }, null, {}, null) as Out;
    expect(alone.not_assessed.map((n) => n.id)).toContain('reduced_alpha_reactivity');
    expect(buildSessionPatterns({ ec: { ...ec, results: null } }, null, {}, null)).toBeNull();
  });
});
