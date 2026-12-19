import { describe, it, expect, vi } from 'vitest';
import { McpUserError } from '@/lib/server/mcp/errors';
import { listProjects, listSessions, listSharedSessions, loadAnalysis, loadProjectSummaries, loadSession, loadSubjectAge, type SharedAccess } from '@/lib/server/mcp/data';
import { sessionId } from '@/lib/server/mcp/ids';
import { buildSessionSummary } from '@/lib/server/mcp/summary';
import { fakeDb } from './fakeDb';
import { PROJECT_ID, SECRETS, makeAnalysisRow, makeEvent, makeProject, makeRecording, makeResults } from './fixtures';

const OWNER = 'owner-user-id';
const VIEWER = 'viewer-user-id';
const STRANGER = 'stranger-user-id';

function world() {
  const eo = makeRecording({ condition_type: 'EO', filename: 'x_EO.edf', created_at: '2026-10-01T10:00:00Z' });
  const ec = makeRecording({ condition_type: 'EC', filename: 'x_EC.edf', created_at: '2026-10-01T10:10:00Z' });
  const eoA = makeAnalysisRow(eo, makeResults({ conditions: ['eo'] }));
  const ecA = makeAnalysisRow(ec, makeResults({ conditions: ['ec'] }));
  const tables = {
    projects: [makeProject()],
    project_members: [{ project_id: PROJECT_ID, user_id: VIEWER, role: 'viewer' }],
    recordings: [eo, ec],
    analyses: [eoA, ecA],
  };
  return { eo, ec, eoA, ecA, tables };
}

const notFound = async (p: Promise<unknown>) => {
  const e = await p.then(() => null, (x) => x);
  expect(e).toBeInstanceOf(McpUserError);
  return (e as Error).message;
};

describe('data loaders', () => {
  it('denies a non-member with the same text as a random uuid', async () => {
    const w = world();
    const { db } = fakeDb(w.tables);
    const denied = await notFound(loadAnalysis(db, STRANGER, w.eoA.id));
    const missing = await notFound(loadAnalysis(db, STRANGER, '99999999-9999-9999-9999-999999999999'));
    expect(denied).toBe('Not found');
    expect(denied).toBe(missing);
    expect(await notFound(loadSession(db, STRANGER, w.eoA.id))).toBe('Not found');
    expect(await notFound(loadSession(db, STRANGER, 'garbage'))).toBe('Not found');
    expect(await notFound(listSessions(db, STRANGER, PROJECT_ID))).toBe('Not found');
  });

  it('lets a viewer load an analysis, without filename', async () => {
    const w = world();
    const { db } = fakeDb(w.tables);
    const a = await loadAnalysis(db, VIEWER, w.eoA.id);
    expect(a.analysisId).toBe(w.eoA.id);
    expect(a.recording.filename).toBe('');
    expect(a.results).not.toBeNull();
    expect(JSON.stringify(a)).not.toContain(SECRETS.filePath);
  });

  it('resolves an analysis, recording and session ref to the paired session', async () => {
    const w = world();
    const { db } = fakeDb(w.tables);
    const sid = sessionId([w.eo.id, w.ec.id]);
    for (const ref of [w.eoA.id, w.eo.id, `https://x.test/analyses/${w.eoA.id}`, sid]) {
      const s = await loadSession(db, OWNER, ref);
      expect(s.session.id).toBe(sid);
      expect(s.parts.eo?.analysisId).toBe(w.eoA.id);
      expect(s.parts.ec?.analysisId).toBe(w.ecA.id);
      expect(s.parts.eo?.recording.filename).toBe('');
      expect(s.engines.eo).toBe('hybrid-asr-ica@0.33.0');
    }
  });

  it('uses the latest analysis per recording, and the pinned one for an analysis ref', async () => {
    const w = world();
    const newer = { ...makeAnalysisRow(w.eo, makeResults({ conditions: ['eo'] })), created_at: '2026-10-02T00:00:00Z' };
    const { db } = fakeDb({ ...w.tables, analyses: [...w.tables.analyses, newer] });
    expect((await loadSession(db, OWNER, w.eo.id)).parts.eo?.analysisId).toBe(newer.id);
    expect((await loadSession(db, OWNER, w.eoA.id)).parts.eo?.analysisId).toBe(w.eoA.id);
  });

  it('caps at 100 sessions and flags truncation', async () => {
    const recs = Array.from({ length: 150 }, (_, i) =>
      makeRecording({ condition_type: 'BOTH', filename: `r${i}.edf`, created_at: new Date(Date.UTC(2026, 0, 1) + i * 3600e3).toISOString() }),
    );
    const { db } = fakeDb({
      projects: [makeProject()],
      project_members: [],
      recordings: recs,
      analyses: recs.map((r) => makeAnalysisRow(r, null, { status: 'pending' })),
    });
    const out = await listSessions(db, OWNER, PROJECT_ID);
    expect(out.truncated).toBe(true);
    expect(out.sessions).toHaveLength(100);
    expect(out.sessions[0].recordings[0].analysis?.status).toBe('pending');
    expect(JSON.stringify(out)).not.toMatch(/r\d+\.edf/);
  });

  it('listProjects covers owned and member projects with labels and upload range', async () => {
    const w = world();
    const other = makeProject({ id: '22222222-0000-0000-0000-000000000000', owner_id: 'someone' });
    const { db } = fakeDb({ ...w.tables, projects: [...w.tables.projects, other] });
    const owner = await listProjects(db, OWNER);
    expect(owner).toEqual([
      { id: PROJECT_ID, label: 'Project 11111111', role: 'owner', recording_count: 2, first_upload: '2026-10-01T10:00:00Z', last_upload: '2026-10-01T10:10:00Z' },
    ]);
    expect((await listProjects(db, VIEWER)).map((p) => p.role)).toEqual(['viewer']);
    expect(await listProjects(db, STRANGER)).toEqual([]);
  });

  it('loadProjectSummaries returns the most recent N summaries, clamped', async () => {
    const recs = Array.from({ length: 25 }, (_, i) =>
      makeRecording({ condition_type: 'BOTH', filename: `r${i}.edf`, created_at: new Date(Date.UTC(2026, 0, 1 + i)).toISOString() }),
    );
    const { db } = fakeDb({
      projects: [makeProject()],
      project_members: [],
      recordings: recs,
      analyses: recs.map((r) => makeAnalysisRow(r, makeResults({ conditions: ['eo', 'ec'] }))),
    });
    expect(await loadProjectSummaries(db, OWNER, PROJECT_ID, 3)).toHaveLength(3);
    expect(await loadProjectSummaries(db, OWNER, PROJECT_ID, 99)).toHaveLength(20);
    expect(await loadProjectSummaries(db, OWNER, PROJECT_ID, 0)).toHaveLength(1);
    const [newest] = await loadProjectSummaries(db, OWNER, PROJECT_ID, 2);
    expect(newest.session.date).toBe(new Date(Date.UTC(2026, 0, 25)).toISOString());
    expect(await notFound(loadProjectSummaries(db, STRANGER, PROJECT_ID, 3))).toBe('Not found');
  });

  it('never selects client_metadata, project name, file_path or *', async () => {
    const w = world();
    const { db, selects } = fakeDb(w.tables);
    await listProjects(db, OWNER);
    await listSessions(db, OWNER, PROJECT_ID);
    await loadSession(db, OWNER, w.eoA.id);
    await loadAnalysis(db, VIEWER, w.eoA.id);
    await loadProjectSummaries(db, OWNER, PROJECT_ID, 5);
    expect(selects.length).toBeGreaterThan(5);
    for (const s of selects) {
      expect(s.columns).not.toMatch(/client_metadata|file_path|\*|\bname\b|description/);
    }
    // results only where summaries are built
    const withResults = selects.filter((s) => /results/.test(s.columns));
    expect(withResults.every((s) => s.table === 'analyses')).toBe(true);
    const list = await (async () => {
      const f = fakeDb(w.tables);
      await listSessions(f.db, OWNER, PROJECT_ID);
      return f.selects;
    })();
    expect(list.some((s) => /results/.test(s.columns))).toBe(false);
  });

  it('passes only event_reviews from the stored config, so review decisions reach the summary', async () => {
    const w = world();
    const ev = makeEvent({ category: 'epileptiform', pattern: 'spike-wave', channels: ['T7'], handling: 'noted' });
    const gone = makeEvent({ category: 'epileptiform', pattern: 'sharp', channels: ['F3'], handling: 'noted' });
    const results = makeResults({ conditions: ['eo'], events: [ev, gone] });
    const eoA = makeAnalysisRow(w.eo, results, { config: { secret: SECRETS.configSecret, event_reviews: { [ev.id]: 'confirmed', [gone.id]: 'dismissed' } } });
    const { db } = fakeDb({ ...w.tables, analyses: [eoA, w.ecA] });
    const a = await loadAnalysis(db, OWNER, eoA.id);
    expect(a.config).toEqual({ event_reviews: { [ev.id]: 'confirmed', [gone.id]: 'dismissed' } });
    const { session, parts } = await loadSession(db, OWNER, eoA.id);
    const s = buildSessionSummary(session, parts);
    expect(s.clinical_flags.map((f) => [f.id, f.review])).toEqual([[ev.id, 'confirmed']]);
    expect(JSON.stringify(parts.eo?.config)).not.toContain(SECRETS.configSecret);
    const [sum] = await loadProjectSummaries(db, OWNER, PROJECT_ID, 1);
    expect(sum.clinical_flags.map((f) => f.review)).toEqual(['confirmed']);
  });

  it('uses explicit limits and flags truncation when the row cap is hit', async () => {
    const recs = Array.from({ length: 1000 }, (_, i) =>
      makeRecording({ condition_type: 'BOTH', filename: `r${i}.edf`, created_at: new Date(Date.UTC(2026, 0, 1) + i * 3600e3).toISOString() }),
    );
    const f = fakeDb({ projects: [makeProject()], project_members: [], recordings: recs, analyses: [] });
    const out = await listSessions(f.db, OWNER, PROJECT_ID);
    expect(out.truncated).toBe(true);
    const few = fakeDb({ projects: [makeProject()], project_members: [], recordings: recs.slice(0, 999), analyses: [] });
    expect((await listSessions(few.db, OWNER, PROJECT_ID)).truncated).toBe(true); // 999 sessions > 100
    const tiny = fakeDb({ projects: [makeProject()], project_members: [], recordings: recs.slice(0, 3), analyses: [] });
    expect((await listSessions(tiny.db, OWNER, PROJECT_ID)).truncated).toBe(false);
    for (const t of [f, few, tiny]) {
      expect(t.selects.filter((s) => ['recordings', 'analyses'].includes(s.table) && !/^id, recording_id, status, results$/.test(s.columns)).every((s) => s.limit === 1000)).toBe(true);
    }
  });

  it('listProjects marks counts_approximate when the recordings cap is hit', async () => {
    const recs = Array.from({ length: 1000 }, (_, i) =>
      makeRecording({ condition_type: 'BOTH', created_at: new Date(Date.UTC(2026, 0, 1) + i * 3600e3).toISOString() }),
    );
    const f = fakeDb({ projects: [makeProject()], project_members: [], recordings: recs, analyses: [] });
    const [p] = await listProjects(f.db, OWNER);
    expect(p.recording_count).toBe(1000);
    expect(p.counts_approximate).toBe(true);
    expect(f.selects.filter((s) => s.table === 'recordings').every((s) => s.limit === 1000)).toBe(true);
    const w = world();
    expect((await listProjects(fakeDb(w.tables).db, OWNER))[0]).not.toHaveProperty('counts_approximate');
  });

  it('db errors still read as Not found but are logged server-side without row data', async () => {
    const w = world();
    const f = fakeDb(w.tables);
    f.errors.recordings = new Error('boom');
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await notFound(listSessions(f.db, OWNER, PROJECT_ID))).toBe('Not found');
    expect(spy).toHaveBeenCalledWith('[mcp] db error', { table: 'recordings', message: 'boom' });
    spy.mockRestore();
  });

  it('a recording without an analysis has analysis: null', async () => {
    const w = world();
    const { db } = fakeDb({ ...w.tables, analyses: [] });
    const out = await listSessions(db, OWNER, PROJECT_ID);
    expect(out.sessions[0].recordings.every((r) => r.analysis === null)).toBe(true);
  });

  it('split uploads named …45EO / …45EC pair, and the EC file\'s results from before it was labelled read as EC', async () => {
    const eo = makeRecording({ condition_type: 'EO', filename: 'Client 2026 pre 45EO.edf', created_at: '2026-10-01T10:00:00Z' });
    const ec = makeRecording({ condition_type: 'EC', filename: 'Client 2026 pre 45EC.edf', created_at: '2026-10-01T10:12:00Z' });
    // analyzed while unlabelled, the engine filed the whole recording under eo, for both files
    const eoA = makeAnalysisRow(eo, makeResults({ conditions: ['eo'] }));
    const ecA = makeAnalysisRow(ec, makeResults({ conditions: ['eo'] }));
    const { db } = fakeDb({ projects: [makeProject()], project_members: [], recordings: [eo, ec], analyses: [eoA, ecA] });

    const loaded = await loadSession(db, OWNER, ecA.id);
    expect(loaded.session.pairing).toBe('filename');
    expect(loaded.session.recordingIds).toEqual({ eo: eo.id, ec: ec.id });
    expect(loaded.parts.ec!.results!.band_power.ec).not.toBeNull();
    expect(loaded.parts.ec!.results!.band_power.eo).toBeNull();
    expect(loaded.parts.ec!.results!.qc_report.final_epochs_ec).toBeGreaterThan(0);
    expect(loaded.parts.eo!.results!.band_power.eo).not.toBeNull();

    const summary = buildSessionSummary(loaded.session, loaded.parts, loaded.recordings);
    expect(summary.conditions.eo).toBeDefined();
    expect(summary.conditions.ec).toBeDefined();
    expect(summary.session.recordings.map((r) => r.condition).sort()).toEqual(['EC', 'EO']);
    expect(JSON.stringify(summary)).not.toContain('45E');

    const single = await loadAnalysis(db, OWNER, ecA.id);
    expect(single.recording.condition_type).toBe('EC');
    expect(single.results!.band_power.ec).not.toBeNull();
  });
});

describe('data loaders: shared with the caller', () => {
  const RECIPIENT = 'recipient-user-id';
  const EMAIL = 'colleague@example.test';
  const share = (target: { recording_id: string } | { project_id: string }, recipient_email = EMAIL) => ({
    id: 'share-' + Object.values(target)[0],
    ...target,
    recipient_email,
    shared_by: OWNER,
    shared_by_email: 'owner@example.test',
    created_at: '2026-11-01T00:00:00Z',
  });

  /** The recipient's own db sees nothing (as under RLS); the service db holds every row and the shares. */
  function shared(w: ReturnType<typeof world>, shares: { recording_shares?: object[]; project_shares?: object[] }, emailVerified = true) {
    const own = fakeDb({ projects: [], project_members: [], recordings: [], analyses: [] });
    const service = fakeDb({ ...w.tables, recording_shares: [], project_shares: [], ...shares });
    const access: SharedAccess = { user: { id: RECIPIENT, email: EMAIL, emailVerified }, service: service.db };
    return { db: own.db, access, service };
  }

  it('reads one shared recording as a session of its own, and nothing else of the project', async () => {
    const w = world();
    const { db, access } = shared(w, { recording_shares: [share({ recording_id: w.eo.id })] });

    for (const ref of [w.eoA.id, w.eo.id, `https://x.test/analyses/${w.eoA.id}`, sessionId([w.eo.id])]) {
      const s = await loadSession(db, RECIPIENT, ref, access);
      expect(s.session.recordingIds).toEqual({ eo: w.eo.id });
      expect(s.parts.eo?.analysisId).toBe(w.eoA.id);
      expect(s.parts.ec).toBeUndefined();
      expect(s.recordings.map((r) => r.filename)).toEqual(['']);
    }
    const a = await loadAnalysis(db, RECIPIENT, w.eoA.id, access);
    expect(a.analysisId).toBe(w.eoA.id);
    expect(JSON.stringify(a)).not.toContain(SECRETS.filePath);

    // the unshared half of the owner's pair, the owner's session id and the project stay closed
    expect(await notFound(loadAnalysis(db, RECIPIENT, w.ecA.id, access))).toBe('Not found');
    expect(await notFound(loadSession(db, RECIPIENT, w.ec.id, access))).toBe('Not found');
    expect(await notFound(loadSession(db, RECIPIENT, sessionId([w.eo.id, w.ec.id]), access))).toBe('Not found');
    expect(await notFound(loadSubjectAge(db, RECIPIENT, w.ec.id, access))).toBe('Not found');
    expect(await notFound(listSessions(db, RECIPIENT, PROJECT_ID, access))).toBe('Not found');
    expect(await notFound(loadProjectSummaries(db, RECIPIENT, PROJECT_ID, 3, access))).toBe('Not found');
    expect(await listProjects(db, RECIPIENT, access)).toEqual([]);

    const listed = await listSharedSessions(access);
    expect(listed.truncated).toBe(false);
    expect(listed.sessions.map((s) => s.id)).toEqual([sessionId([w.eo.id])]);
    expect(listed.sessions[0].recordings[0].analysis).toEqual({ id: w.eoA.id, status: 'completed' });
    expect(JSON.stringify(listed)).not.toContain('x_EO');
  });

  it('pairs two recordings of a project that were each shared', async () => {
    const w = world();
    const { db, access } = shared(w, { recording_shares: [share({ recording_id: w.eo.id }), share({ recording_id: w.ec.id })] });
    const s = await loadSession(db, RECIPIENT, w.ecA.id, access);
    expect(s.session.recordingIds).toEqual({ eo: w.eo.id, ec: w.ec.id });
    expect((await listSharedSessions(access)).sessions.map((x) => x.id)).toEqual([sessionId([w.eo.id, w.ec.id])]);
  });

  it('reads a shared project like a member would, with the role "shared"', async () => {
    const w = world();
    const { db, access } = shared(w, { project_shares: [share({ project_id: PROJECT_ID })] });
    const projects = await listProjects(db, RECIPIENT, access);
    expect(projects).toEqual([
      { id: PROJECT_ID, label: 'Project 11111111', role: 'shared', recording_count: 2, first_upload: '2026-10-01T10:00:00Z', last_upload: '2026-10-01T10:10:00Z' },
    ]);
    expect((await listSessions(db, RECIPIENT, PROJECT_ID, access)).sessions).toHaveLength(1);
    expect((await loadSession(db, RECIPIENT, w.eo.id, access)).session.recordingIds).toEqual({ eo: w.eo.id, ec: w.ec.id });
    expect(await loadProjectSummaries(db, RECIPIENT, PROJECT_ID, 3, access)).toHaveLength(1);
    // sessions of a project that is listed are not repeated as shared sessions
    const both = shared(w, { project_shares: [share({ project_id: PROJECT_ID })], recording_shares: [share({ recording_id: w.eo.id })] });
    expect((await listSharedSessions(both.access, [PROJECT_ID])).sessions).toEqual([]);
  });

  it('keeps the role of a project the caller already belongs to, read with their own db', async () => {
    const w = world();
    const service = fakeDb({ ...w.tables, recording_shares: [], project_shares: [share({ project_id: PROJECT_ID })] });
    const own = fakeDb(w.tables);
    const access: SharedAccess = { user: { id: VIEWER, email: EMAIL, emailVerified: true }, service: service.db };
    expect((await listProjects(own.db, VIEWER, access)).map((p) => p.role)).toEqual(['viewer']);
    await loadSession(own.db, VIEWER, w.eoA.id, access);
    expect(service.selects.filter((q) => q.table !== 'project_shares')).toEqual([]);
  });

  it('grants nothing to another address, an unconfirmed address or a caller without shared access', async () => {
    const w = world();
    const shares = {
      recording_shares: [share({ recording_id: w.eo.id }, 'someone-else@example.test')],
      project_shares: [share({ project_id: PROJECT_ID }, 'someone-else@example.test')],
    };
    const other = shared(w, shares);
    expect(await notFound(loadSession(other.db, RECIPIENT, w.eoA.id, other.access))).toBe('Not found');
    expect(await notFound(loadAnalysis(other.db, RECIPIENT, w.eoA.id, other.access))).toBe('Not found');
    expect(await notFound(listSessions(other.db, RECIPIENT, PROJECT_ID, other.access))).toBe('Not found');
    expect(await listProjects(other.db, RECIPIENT, other.access)).toEqual([]);
    expect((await listSharedSessions(other.access)).sessions).toEqual([]);

    const mine = { recording_shares: [share({ recording_id: w.eo.id })], project_shares: [share({ project_id: PROJECT_ID })] };
    const unconfirmed = shared(w, mine, false);
    expect(await notFound(loadSession(unconfirmed.db, RECIPIENT, w.eoA.id, unconfirmed.access))).toBe('Not found');
    expect(await listProjects(unconfirmed.db, RECIPIENT, unconfirmed.access)).toEqual([]);
    expect((await listSharedSessions(unconfirmed.access)).sessions).toEqual([]);

    const none = shared(w, mine);
    expect(await notFound(loadSession(none.db, RECIPIENT, w.eoA.id))).toBe('Not found');
    expect((await listSharedSessions(undefined)).sessions).toEqual([]);
    expect(none.service.selects).toEqual([]);
  });

  it('never selects identifying columns with the service role', async () => {
    const w = world();
    const { db, access, service } = shared(w, { recording_shares: [share({ recording_id: w.eo.id })], project_shares: [] });
    await loadSession(db, RECIPIENT, w.eoA.id, access);
    await loadAnalysis(db, RECIPIENT, w.eoA.id, access);
    await listSharedSessions(access);
    await listProjects(db, RECIPIENT, access);
    // the share tables are only asked whether a share exists; nothing of a share row is returned
    const data = service.selects.filter((q) => !q.table.endsWith('_shares'));
    expect(data.length).toBeGreaterThan(0);
    for (const q of data) {
      expect(q.columns).not.toBe('*');
      expect(q.columns).not.toMatch(/client_metadata|file_path|(^|, )name\b|description|shared_by|recipient_email/);
    }
  });
});

