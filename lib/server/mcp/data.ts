import 'server-only';
// User-scoped data loaders for the MCP tools. The caller's own projects are read through the injected
// db (bound to their OAuth token, so RLS applies) with RBAC re-checked on the same db. What was shared
// with them (lib/server/shares.ts) has no row-level policy to read it by, so those rows come from the
// service role, and only after `projectScope` or `recordingScope` found the share: a query on
// `scope.db` must stay inside that scope's project and, when `scope.only` is set, those recordings.
// Selects list explicit columns: never client_metadata, project name, file_path or `*`. Denial, a
// missing row and a malformed ref all throw the same 'Not found'.

import type { DatabaseClient } from '@/lib/db/types';
import { checkProjectPermission, type Permission } from '@/lib/rbac';
import { isSharedWith, sharedTargetIds, type SessionUser } from '@/lib/server/shares';
import type { AnalysisResults } from '@/lib/analysis-results';
import { McpUserError } from './errors';
import { UUID_RE, decodeSessionId, parseRef } from './ids';
import { conditionOf, pairSessions, type RecordingRow, type Session } from './sessions';
import { relabelToCondition } from '@/lib/server/relabel';
import { buildSessionSummary, recordingMetaOf, type AnalysisInput, type RecordingMeta, type SessionSummary } from './summary';

type Source = 'eo' | 'ec' | 'both';
type Parts = { eo?: AnalysisInput; ec?: AnalysisInput; both?: AnalysisInput };

export const MAX_SESSIONS = 100;
const MAX_TREND = 20;
/** PostgREST silently clips at 1000 rows, so every list query asks for exactly that and checks for it. */
const ROW_CAP = 1000;
const ID_CHUNK = 50;

const RECORDING_COLS =
  'id, project_id, filename, condition_type, created_at, duration_seconds, sampling_rate, n_channels, montage, reference, recorded_at, eo_start, eo_end, ec_start, ec_end';

/**
 * The caller as a share recipient: their account with its confirmed address, and the service-role
 * db that shared rows are read with. Absent when sharing is off or the address is unconfirmed.
 */
export interface SharedAccess {
  user: SessionUser;
  service: DatabaseClient;
}

/** What one request may read of a project, and the db to read it with. */
interface Scope {
  db: DatabaseClient;
  projectId: string;
  /** the recordings shared one by one, when the caller has neither the project nor a share of all of it */
  only?: Set<string>;
}

export interface ProjectListItem {
  id: string;
  label: string;
  /** the caller's role in the project, or 'shared' when it was shared with them (view only) */
  role: string;
  recording_count: number;
  first_upload: string | null;
  last_upload: string | null;
  /** true when the project has at least the row cap of recordings, so count and first_upload are lower bounds */
  counts_approximate?: boolean;
}

export interface SessionWithRecordings extends Session {
  recordings: RecordingMeta[];
}

export interface LoadedSession {
  session: Session;
  parts: Parts;
  engines: Record<Source, string | undefined>;
  /** the session's recording rows, filenames blanked; includes recordings with no analysis */
  recordings: RecordingRow[];
}

const notFound = () => new McpUserError('Not found');

/** The row with its filename blanked; condition_type carries the condition the filename gave it. */
function scrubbed(rec: RecordingRow): RecordingRow {
  return { ...rec, filename: '', condition_type: conditionOf(rec) };
}

/** Callers see 'Not found'; the real error is logged server-side (no tokens, no row contents). */
function dbFailure(table: string, error: Error): McpUserError {
  console.error('[mcp] db error', { table, message: error.message });
  return notFound();
}

async function rows<T>(table: string, q: Promise<{ data: unknown; error: Error | null }>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw dbFailure(table, error);
  return (data ?? []) as T[];
}

async function one<T>(table: string, q: Promise<{ data: unknown; error: Error | null }>): Promise<T | null> {
  const { data, error } = await q;
  if (error) {
    // .single() reports a missing row as an error too; only log genuine failures
    if (!/no rows|0 rows|no row|multiple/i.test(error.message)) console.error('[mcp] db error', { table, message: error.message });
    return null;
  }
  if (!data) return null;
  return (Array.isArray(data) ? data[0] ?? null : data) as T | null;
}

/** The whole project: the caller's own (owner or member), else one shared with them. */
async function projectScope(
  db: DatabaseClient,
  userId: string,
  projectId: string,
  permission: Permission,
  shared?: SharedAccess,
): Promise<Scope> {
  if (await checkProjectPermission(projectId, userId, permission, db)) return { db, projectId };
  if (shared && (await isSharedWith(shared.user, 'project', projectId, shared.service))) return { db: shared.service, projectId };
  throw notFound();
}

/**
 * A recording and what the caller may read around it: its whole project when that is theirs or
 * shared with them, else only the recordings of that project shared with them one by one.
 */
async function recordingScope(
  db: DatabaseClient,
  userId: string,
  recordingId: string,
  shared?: SharedAccess,
): Promise<{ scope: Scope; recording: RecordingRow }> {
  const own = await recordingById(db, recordingId);
  if (own && (await checkProjectPermission(own.project_id, userId, 'analysis:read', db))) {
    return { scope: { db, projectId: own.project_id }, recording: own };
  }
  if (!shared) throw notFound();
  // Service role from here: nothing of the row is used until one of the two shares is found
  const recording = await recordingById(shared.service, recordingId);
  if (!recording) throw notFound();
  const projectId = recording.project_id;
  if (await isSharedWith(shared.user, 'project', projectId, shared.service)) return { scope: { db: shared.service, projectId }, recording };
  if (!(await isSharedWith(shared.user, 'recording', recording.id, shared.service))) throw notFound();
  const only = new Set(await sharedTargetIds(shared.user, 'recording', shared.service));
  only.add(recording.id);
  return { scope: { db: shared.service, projectId, only }, recording };
}

/** The scope's recordings, newest first. */
async function scopeRecordings(scope: Scope): Promise<RecordingRow[]> {
  const all = await rows<RecordingRow>(
    'recordings',
    scope.db.from('recordings').select(RECORDING_COLS).eq('project_id', scope.projectId).order('created_at', { ascending: false }).limit(ROW_CAP).execute(),
  );
  return scope.only ? all.filter((r) => scope.only!.has(r.id)) : all;
}

interface AnalysisHead {
  id: string;
  recording_id: string;
  status: string;
}

/** Latest analysis (by created_at) per recording; `pinned` forces a specific analysis for a recording. */
async function latestAnalyses(
  db: DatabaseClient,
  recordingIds: string[],
  pinned: Record<string, string> = {},
): Promise<Map<string, AnalysisHead>> {
  const out = new Map<string, AnalysisHead>();
  if (!recordingIds.length) return out;
  for (let i = 0; i < recordingIds.length; i += ID_CHUNK) {
    const heads = await rows<AnalysisHead>(
      'analyses',
      db
        .from('analyses')
        .select('id, recording_id, status, created_at')
        .in('recording_id', recordingIds.slice(i, i + ID_CHUNK))
        .order('created_at', { ascending: false })
        .limit(ROW_CAP)
        .execute(),
    );
    for (const h of heads) {
      if (pinned[h.recording_id] ? h.id === pinned[h.recording_id] : !out.has(h.recording_id)) out.set(h.recording_id, h);
    }
  }
  return out;
}

const engineOf = (results: AnalysisResults | null): string | undefined => {
  const e = (results?.processing_metadata as { engine?: unknown } | undefined)?.engine;
  return typeof e === 'string' ? e : undefined;
};

/** Only the stored event review decisions are carried; the rest of config stays server-side. */
function reviewsOnly(config: unknown): { event_reviews: unknown } | null {
  const reviews = config && typeof config === 'object' ? (config as { event_reviews?: unknown }).event_reviews : undefined;
  return reviews === undefined ? null : { event_reviews: reviews };
}

const SOURCES: Source[] = ['eo', 'ec', 'both'];

/** Loads analyses (with results) for the given sessions' recordings; results are fetched only for the chosen analyses. */
async function loadParts(
  db: DatabaseClient,
  sessions: Session[],
  recs: RecordingRow[],
  pinned: Record<string, string> = {},
): Promise<LoadedSession[]> {
  const byId = new Map(recs.map((r) => [r.id, r]));
  const recIds = sessions.flatMap((s) => SOURCES.map((k) => s.recordingIds[k]).filter((x): x is string => !!x));
  const heads = await latestAnalyses(db, recIds, pinned);
  const chosen = [...heads.values()].map((h) => h.id);
  const full = chosen.length
    ? await rows<AnalysisHead & { results: AnalysisResults | null; config: unknown }>(
        'analyses',
        db.from('analyses').select('id, recording_id, status, results, config').in('id', chosen).limit(ROW_CAP).execute(),
      )
    : [];
  const fullById = new Map(full.map((a) => [a.id, a]));

  return sessions.map((session) => {
    const parts: Parts = {};
    const engines: Record<Source, string | undefined> = { eo: undefined, ec: undefined, both: undefined };
    const recordings: RecordingRow[] = [];
    for (const k of SOURCES) {
      const rid = session.recordingIds[k];
      const head = rid ? heads.get(rid) : undefined;
      const rec = rid ? byId.get(rid) : undefined;
      const clean = rec && scrubbed(rec);
      if (clean) recordings.push(clean);
      if (!head || !clean) continue;
      const a = fullById.get(head.id);
      const results = relabelToCondition(a?.results ?? null, clean.condition_type);
      parts[k] = { analysisId: head.id, recording: clean, status: a?.status ?? head.status, results, config: reviewsOnly(a?.config) };
      engines[k] = engineOf(results);
    }
    return { session, parts, engines, recordings };
  });
}

export async function listProjects(db: DatabaseClient, userId: string, shared?: SharedAccess): Promise<ProjectListItem[]> {
  const owned = await rows<{ id: string }>('projects', db.from('projects').select('id').eq('owner_id', userId).execute());
  const memberships = await rows<{ project_id: string; role: string }>(
    'project_members',
    db.from('project_members').select('project_id, role').eq('user_id', userId).execute(),
  );
  const roles = new Map<string, string>();
  for (const m of memberships) roles.set(m.project_id, m.role);
  for (const p of owned) roles.set(p.id, 'owner');
  // Projects shared with the caller are read with the service role; their own keep their role
  const viaShare = new Set<string>();
  if (shared) {
    for (const id of await sharedTargetIds(shared.user, 'project', shared.service)) {
      if (roles.has(id)) continue;
      roles.set(id, 'shared');
      viaShare.add(id);
    }
  }
  const ids = [...roles.keys()];
  if (!ids.length) return [];

  // One capped query per project so a busy project cannot starve the others' counts
  const stats = new Map<string, { n: number; first: string; last: string; approx: boolean }>();
  for (const id of ids) {
    const recs = await rows<{ created_at: string }>(
      'recordings',
      (viaShare.has(id) ? shared!.service : db)
        .from('recordings')
        .select('created_at')
        .eq('project_id', id)
        .order('created_at', { ascending: false })
        .limit(ROW_CAP)
        .execute(),
    );
    if (!recs.length) continue;
    stats.set(id, {
      n: recs.length,
      last: recs[0].created_at,
      first: recs[recs.length - 1].created_at,
      approx: recs.length >= ROW_CAP,
    });
  }

  return ids
    .map((id) => ({
      id,
      label: 'Project ' + id.slice(0, 8),
      role: roles.get(id)!,
      recording_count: stats.get(id)?.n ?? 0,
      first_upload: stats.get(id)?.first ?? null,
      last_upload: stats.get(id)?.last ?? null,
      ...(stats.get(id)?.approx ? { counts_approximate: true } : {}),
    }))
    .sort((a, b) => Date.parse(b.last_upload ?? '') - Date.parse(a.last_upload ?? '') || 0);
}

/** Pairs recordings into sessions (newest first, up to MAX_SESSIONS) with each recording's latest analysis. */
async function sessionList(db: DatabaseClient, recs: RecordingRow[]): Promise<{ sessions: SessionWithRecordings[]; truncated: boolean }> {
  const all = pairSessions(recs);
  const truncated = all.length > MAX_SESSIONS || recs.length >= ROW_CAP;
  const sessions = all.slice(0, MAX_SESSIONS);

  const byId = new Map(recs.map((r) => [r.id, r]));
  const recIds = sessions.flatMap((s) => SOURCES.map((k) => s.recordingIds[k]).filter((x): x is string => !!x));
  const heads = await latestAnalyses(db, recIds);

  return {
    sessions: sessions.map((s) => ({
      ...s,
      recordings: SOURCES.map((k) => s.recordingIds[k])
        .filter((x): x is string => !!x)
        .map((rid) => {
          const head = heads.get(rid);
          return recordingMetaOf(byId.get(rid)!, head ? { id: head.id, status: head.status } : null);
        }),
    })),
    truncated,
  };
}

export async function listSessions(
  db: DatabaseClient,
  userId: string,
  projectId: string,
  shared?: SharedAccess,
): Promise<{ sessions: SessionWithRecordings[]; truncated: boolean }> {
  if (!UUID_RE.test(projectId)) throw notFound();
  const scope = await projectScope(db, userId, projectId, 'project:read', shared);
  return sessionList(scope.db, await scopeRecordings(scope));
}

/**
 * Sessions shared with the caller one at a time, newest first. Leaves out recordings of the
 * projects in `listed` (the caller's own and the ones shared whole), which list_sessions covers.
 * Recordings of one project shared separately pair into a session as they would for its owner.
 */
export async function listSharedSessions(
  shared: SharedAccess | undefined,
  listed: string[] = [],
): Promise<{ sessions: SessionWithRecordings[]; truncated: boolean }> {
  if (!shared) return { sessions: [], truncated: false };
  const ids = await sharedTargetIds(shared.user, 'recording', shared.service, ROW_CAP);
  const recs: RecordingRow[] = [];
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    recs.push(
      ...(await rows<RecordingRow>(
        'recordings',
        shared.service.from('recordings').select(RECORDING_COLS).in('id', ids.slice(i, i + ID_CHUNK)).limit(ROW_CAP).execute(),
      )),
    );
  }
  const elsewhere = new Set(listed);
  const out = await sessionList(shared.service, recs.filter((r) => !elsewhere.has(r.project_id)));
  return { sessions: out.sessions, truncated: out.truncated || ids.length >= ROW_CAP };
}

/**
 * An analysis id and its recording's id, before any access check: under the caller's own access,
 * else (for one that may have been shared) with the service role. The caller must pass the
 * recording id through `recordingScope` before reading or returning anything else.
 */
async function analysisHead(db: DatabaseClient, id: string, shared?: SharedAccess): Promise<AnalysisHead | null> {
  const head = (source: DatabaseClient) =>
    one<AnalysisHead>('analyses', source.from('analyses').select('id, recording_id, status').eq('id', id).single());
  return (await head(db)) ?? (shared ? head(shared.service) : null);
}

async function recordingById(db: DatabaseClient, id: string): Promise<RecordingRow | null> {
  return one<RecordingRow>('recordings', db.from('recordings').select(RECORDING_COLS).eq('id', id).single());
}

export async function loadSession(db: DatabaseClient, userId: string, ref: string, shared?: SharedAccess): Promise<LoadedSession> {
  const parsed = parseRef(ref);
  let recordingId: string | undefined;
  let analysisId: string | undefined;
  let sessionIdWanted: string | undefined;

  if (parsed.kind === 'session') {
    recordingId = decodeSessionId(parsed.id)?.[0];
    sessionIdWanted = parsed.id;
  } else if (parsed.kind === 'analysis' || parsed.kind === 'unknown') {
    if (!UUID_RE.test(parsed.id)) throw notFound();
    const head = await analysisHead(db, parsed.id, shared);
    if (head) {
      recordingId = head.recording_id;
      analysisId = head.id;
    } else if (parsed.kind === 'unknown') {
      recordingId = parsed.id;
    }
  } else if (parsed.kind === 'recording') {
    recordingId = parsed.id;
  }
  if (!recordingId) throw notFound();

  const { scope, recording } = await recordingScope(db, userId, recordingId, shared);
  const recs = await scopeRecordings(scope);
  const session = pairSessions(recs).find((s) =>
    sessionIdWanted ? s.id === sessionIdWanted : Object.values(s.recordingIds).includes(recording.id),
  );
  if (!session) throw notFound();

  const pinned = analysisId ? { [recording.id]: analysisId } : {};
  const [loaded] = await loadParts(scope.db, [session], recs, pinned);
  return loaded;
}

export async function loadAnalysis(db: DatabaseClient, userId: string, analysisRef: string, shared?: SharedAccess): Promise<AnalysisInput> {
  const parsed = parseRef(analysisRef);
  if ((parsed.kind !== 'analysis' && parsed.kind !== 'unknown') || !UUID_RE.test(parsed.id)) throw notFound();
  const head = await analysisHead(db, parsed.id, shared);
  if (!head) throw notFound();
  const { scope, recording: row } = await recordingScope(db, userId, head.recording_id, shared);
  const full = await one<AnalysisHead & { results: AnalysisResults | null; config: unknown }>('analyses', 
    scope.db.from('analyses').select('id, recording_id, status, results, config').eq('id', head.id).eq('recording_id', row.id).single(),
  );
  if (!full) throw notFound();
  const recording = scrubbed(row);
  return {
    analysisId: full.id,
    recording,
    status: full.status,
    results: relabelToCondition(full.results ?? null, recording.condition_type),
    config: reviewsOnly(full.config),
  };
}

/**
 * The age stored on an analysis's recording, for the reference-cohort comparison. Access is checked
 * again here, since a shared recording is read with the service role; the value is used
 * server-side and never returned.
 */
export async function loadSubjectAge(db: DatabaseClient, userId: string, recordingId: string, shared?: SharedAccess): Promise<number | null> {
  const { scope } = await recordingScope(db, userId, recordingId, shared);
  const row = await one<{ subject_age?: number | string | null }>('recordings', scope.db.from('recordings').select('subject_age').eq('id', recordingId).single());
  const stored = row?.subject_age;
  if (stored === null || stored === undefined || stored === '') return null;
  const age = Number(stored);
  return Number.isFinite(age) ? age : null;
}

export async function loadProjectSummaries(
  db: DatabaseClient,
  userId: string,
  projectId: string,
  lastN: number,
  shared?: SharedAccess,
): Promise<SessionSummary[]> {
  if (!UUID_RE.test(projectId)) throw notFound();
  const scope = await projectScope(db, userId, projectId, 'analysis:read', shared);
  const n = Math.min(MAX_TREND, Math.max(1, Math.floor(Number.isFinite(lastN) ? lastN : MAX_TREND)));
  const recs = await scopeRecordings(scope);
  const sessions = pairSessions(recs).slice(0, n);
  const loaded = await loadParts(scope.db, sessions, recs);
  return loaded.map((l) => buildSessionSummary(l.session, l.parts, l.recordings));
}
