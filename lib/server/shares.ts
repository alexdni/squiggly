import 'server-only';
// Sharing one recording ("session"), or a whole project, with one person by email address, view
// only. A project share covers every recording in the project, including ones added later.
//
// `recording_shares` and `project_shares` have no row-level policies, so every read and write here uses the service
// role, which bypasses RLS. Each function therefore authorizes the caller itself, and a caller
// given a service client back (`ReadAccess.db`) must only query the ids that were authorized.
// Recipients are matched on the confirmed email address of their account, never on an id or
// address supplied by the browser.

import { createClient } from '@supabase/supabase-js';
import { getDatabaseClient } from '@/lib/db';
import type { DatabaseClient } from '@/lib/db/types';
import { getDatabaseMode } from '@/lib/db/types';
import { getAuthMode } from '@/lib/auth/types';
import { checkProjectPermission, type Permission } from '@/lib/rbac';
import { getServiceDatabaseClient } from '@/lib/server/serviceDb';

export type ShareScope = 'recording' | 'project';
/** Where each kind of share is stored, and the column naming what is shared. */
const SCOPES: Record<ShareScope, { table: string; column: 'recording_id' | 'project_id' }> = {
  recording: { table: 'recording_shares', column: 'recording_id' },
  project: { table: 'project_shares', column: 'project_id' },
};
/** People one session, or one project, can be shared with. */
export const MAX_SHARES_PER_RECORDING = 25;
/** Invitation emails one account can cause in 24 hours, so sharing cannot be used to send bulk mail. */
export const MAX_SHARES_PER_DAY = 30;

export interface SessionUser {
  id: string;
  email: string;
  emailVerified: boolean;
}

export interface ShareRow {
  id: string;
  /** set on a session share */
  recording_id?: string;
  /** set on a project share */
  project_id?: string;
  recipient_email: string;
  shared_by: string;
  shared_by_email: string;
  created_at: string;
}

export interface ReadAccess {
  /** Client to read the authorized rows with: the user's own (RLS) or, for a share, the service role. */
  db: DatabaseClient;
  via: 'project' | 'share';
  recordingId: string;
  projectId: string;
  /** who shared it, when `via` is 'share' */
  sharedBy?: string;
  /** when `via` is 'share': the whole project is shared with the user, not only this recording */
  sharedProject?: boolean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID_RE.test(value);

/** Sharing needs accounts with confirmed addresses, so it exists only with Supabase auth and database. */
export function sharingEnabled(): boolean {
  return getAuthMode() !== 'local' && getDatabaseMode() === 'supabase';
}

/** A trimmed, lower-cased address, or null when the text is not a plausible single address. */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length < 3 || email.length > 254) return null;
  return /^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\.]{2,}$/.test(email) ? email : null;
}

/** The address a share is matched against: the account's own, and only once confirmed. */
function recipientAddress(user: SessionUser): string | null {
  return user.emailVerified ? normalizeEmail(user.email) : null;
}

async function shareFor(service: DatabaseClient, scope: ShareScope, targetId: string, email: string): Promise<ShareRow | null> {
  const { data } = await service
    .from<ShareRow>(SCOPES[scope].table)
    .select('*')
    .eq(SCOPES[scope].column, targetId)
    .eq('recipient_email', email)
    .single();
  return (data as ShareRow | null) ?? null;
}

/** Whether this recording, or this whole project, is shared with the user. `targetId` is an id read from the database. */
export async function isSharedWith(user: SessionUser, scope: ShareScope, targetId: string, service?: DatabaseClient): Promise<boolean> {
  const email = recipientAddress(user);
  if (!email || !sharingEnabled() || !targetId) return false;
  return Boolean(await shareFor(service ?? getServiceDatabaseClient(), scope, targetId, email));
}

/** Ids of the recordings shared one by one with the user, or of the projects shared with them, newest share first. */
export async function sharedTargetIds(user: SessionUser, scope: ShareScope, service?: DatabaseClient, limit = 1000): Promise<string[]> {
  const email = recipientAddress(user);
  if (!email || !sharingEnabled()) return [];
  const { table, column } = SCOPES[scope];
  const { data } = await (service ?? getServiceDatabaseClient())
    .from<ShareRow>(table)
    .select(`${column}, created_at`)
    .eq('recipient_email', email)
    .order('created_at', { ascending: false })
    .limit(limit)
    .execute();
  return ((data as ShareRow[] | null) ?? []).map((s) => s[column]).filter((id): id is string => typeof id === 'string' && id.length > 0);
}

/**
 * Read access to a recording: through the project (owner or member), or through a share addressed
 * to the user. Null when the user may not see it, or it does not exist.
 */
export async function recordingReadAccess(
  user: SessionUser,
  recordingId: string,
  permission: Permission = 'recording:read',
  dbs: { user?: DatabaseClient; service?: () => DatabaseClient } = {}
): Promise<ReadAccess | null> {
  if (!isUuid(recordingId)) return null;
  const userDb = dbs.user ?? getDatabaseClient();
  const { data: own } = await userDb.from('recordings').select('project_id').eq('id', recordingId).single();
  const ownProject = (own as { project_id?: string } | null)?.project_id;
  if (ownProject && (await checkProjectPermission(ownProject, user.id, permission, userDb))) {
    return { db: userDb, via: 'project', recordingId, projectId: ownProject };
  }

  // A share only ever grants viewing
  if (permission !== 'recording:read' && permission !== 'analysis:read') return null;
  const email = recipientAddress(user);
  if (!email || !sharingEnabled()) return null;
  const service = (dbs.service ?? getServiceDatabaseClient)();
  const { data: rec } = await service.from('recordings').select('project_id').eq('id', recordingId).single();
  const projectId = (rec as { project_id?: string } | null)?.project_id;
  if (!projectId) return null;
  const [sessionShare, projectShare] = await Promise.all([
    shareFor(service, 'recording', recordingId, email),
    shareFor(service, 'project', projectId, email),
  ]);
  const share = sessionShare ?? projectShare;
  if (!share) return null;
  return { db: service, via: 'share', recordingId, projectId, sharedBy: share.shared_by_email, sharedProject: Boolean(projectShare) };
}

/** Read access to an analysis, through its recording. See `recordingReadAccess`. */
export async function analysisReadAccess(
  user: SessionUser,
  analysisId: string,
  dbs: { user?: DatabaseClient; service?: () => DatabaseClient } = {}
): Promise<ReadAccess | null> {
  if (!isUuid(analysisId)) return null;
  const userDb = dbs.user ?? getDatabaseClient();
  const recordingOf = async (db: DatabaseClient) => {
    const { data } = await db.from('analyses').select('recording_id').eq('id', analysisId).single();
    return (data as { recording_id?: string } | null)?.recording_id ?? null;
  };

  const viaProject = await recordingOf(userDb);
  if (viaProject) return recordingReadAccess(user, viaProject, 'analysis:read', dbs);

  // Not visible under the user's own access: it is theirs to see only if its recording was shared
  if (!recipientAddress(user) || !sharingEnabled()) return null;
  const service = dbs.service ?? getServiceDatabaseClient;
  const shared = await recordingOf(service());
  return shared ? recordingReadAccess(user, shared, 'analysis:read', dbs) : null;
}

/** People a recording or project is shared with. The caller must hold `recording:share` on the project. */
export async function listShares(scope: ShareScope, targetId: string, service = getServiceDatabaseClient()): Promise<ShareRow[]> {
  const { data } = await service
    .from<ShareRow>(SCOPES[scope].table)
    .select('*')
    .eq(SCOPES[scope].column, targetId)
    .order('created_at', { ascending: true })
    .execute();
  return (data as ShareRow[] | null) ?? [];
}

export type CreateShareResult =
  | { ok: true; share: ShareRow; created: boolean }
  | { ok: false; reason: 'self' | 'too-many-recipients' | 'daily-limit' | 'failed' };

/** Share a recording or project with an address. The caller must hold `recording:share` on the project. */
export async function createShare(
  sharer: SessionUser,
  scope: ShareScope,
  targetId: string,
  recipientEmail: string,
  service = getServiceDatabaseClient(),
  now = Date.now()
): Promise<CreateShareResult> {
  if (recipientEmail === normalizeEmail(sharer.email)) return { ok: false, reason: 'self' };

  const existing = await shareFor(service, scope, targetId, recipientEmail);
  if (existing) return { ok: true, share: existing, created: false };

  const current = await listShares(scope, targetId, service);
  if (current.length >= MAX_SHARES_PER_RECORDING) return { ok: false, reason: 'too-many-recipients' };

  // The daily allowance is one pool across session and project shares
  const since = new Date(now - 24 * 60 * 60 * 1000).toISOString();
  const recent = await Promise.all(
    Object.values(SCOPES).map(async ({ table }) => {
      const { data } = await service
        .from<ShareRow>(table)
        .select('id')
        .eq('shared_by', sharer.id)
        .gte('created_at', since)
        .limit(MAX_SHARES_PER_DAY)
        .execute();
      return ((data as unknown[] | null) ?? []).length;
    })
  );
  if (recent.reduce((a, b) => a + b, 0) >= MAX_SHARES_PER_DAY) return { ok: false, reason: 'daily-limit' };

  const { data, error } = await service
    .from<ShareRow>(SCOPES[scope].table)
    .insert({
      [SCOPES[scope].column]: targetId,
      recipient_email: recipientEmail,
      shared_by: sharer.id,
      shared_by_email: sharer.email,
    })
    .select('*')
    .single();
  if (error || !data) {
    // Two requests for the same address at once: the unique constraint lets one through
    const raced = await shareFor(service, scope, targetId, recipientEmail);
    if (raced) return { ok: true, share: raced, created: false };
    console.error('Could not create share:', error);
    return { ok: false, reason: 'failed' };
  }
  return { ok: true, share: data as ShareRow, created: true };
}

/** Stop sharing. Scoped to the recording or project, so an id from another one removes nothing. */
export async function removeShare(scope: ShareScope, targetId: string, shareId: string, service = getServiceDatabaseClient()): Promise<boolean> {
  const { table, column } = SCOPES[scope];
  const { error } = await service.from(table).delete().eq('id', shareId).eq(column, targetId).execute();
  return !error;
}

export interface SharedSession {
  share_id: string;
  recording_id: string;
  filename: string;
  duration_seconds: number | null;
  recorded_at: string | null;
  shared_by: string;
  shared_at: string;
  /** latest analysis of the recording, if it has one */
  analysis: { id: string; status: string } | null;
}

/** Sessions shared with this user, newest first. Never includes analysis results. */
export async function listSharedWith(user: SessionUser, service?: DatabaseClient): Promise<SharedSession[]> {
  const email = recipientAddress(user);
  if (!email || !sharingEnabled()) return [];
  const db = service ?? getServiceDatabaseClient();

  const { data: shareRows } = await db
    .from<ShareRow>(SCOPES.recording.table)
    .select('*')
    .eq('recipient_email', email)
    .order('created_at', { ascending: false })
    .limit(200)
    .execute();
  const shares = (shareRows as ShareRow[] | null) ?? [];
  if (shares.length === 0) return [];
  const ids = shares.map((s) => s.recording_id!);

  type Rec = { id: string; filename: string; duration_seconds: number | null; recorded_at: string | null };
  type Ana = { id: string; recording_id: string; status: string; created_at: string };
  const [{ data: recs }, { data: anas }] = await Promise.all([
    db.from<Rec>('recordings').select('id, filename, duration_seconds, recorded_at').in('id', ids).execute(),
    db.from<Ana>('analyses').select('id, recording_id, status, created_at').in('recording_id', ids).order('created_at', { ascending: false }).execute(),
  ]);
  const recordings = new Map(((recs as Rec[] | null) ?? []).map((r) => [r.id, r]));
  const latest = new Map<string, Ana>();
  for (const a of (anas as Ana[] | null) ?? []) if (!latest.has(a.recording_id)) latest.set(a.recording_id, a);

  return shares.flatMap((s) => {
    const rec = recordings.get(s.recording_id!);
    if (!rec) return [];
    const analysis = latest.get(s.recording_id!);
    return [{
      share_id: s.id,
      recording_id: s.recording_id!,
      filename: rec.filename,
      duration_seconds: rec.duration_seconds === null ? null : Number(rec.duration_seconds),
      recorded_at: rec.recorded_at,
      shared_by: s.shared_by_email,
      shared_at: s.created_at,
      analysis: analysis ? { id: analysis.id, status: analysis.status } : null,
    }];
  });
}

export interface SharedProject {
  share_id: string;
  project_id: string;
  name: string;
  description: string | null;
  shared_by: string;
  shared_at: string;
  session_count: number;
}

/** Projects shared with this user, newest first. */
export async function listSharedProjectsWith(user: SessionUser, service?: DatabaseClient): Promise<SharedProject[]> {
  const email = recipientAddress(user);
  if (!email || !sharingEnabled()) return [];
  const db = service ?? getServiceDatabaseClient();

  const { data: shareRows } = await db
    .from<ShareRow>(SCOPES.project.table)
    .select('*')
    .eq('recipient_email', email)
    .order('created_at', { ascending: false })
    .limit(200)
    .execute();
  const shares = (shareRows as ShareRow[] | null) ?? [];
  if (shares.length === 0) return [];
  const ids = shares.map((s) => s.project_id!);

  type Proj = { id: string; name: string; description: string | null };
  const [{ data: projs }, { data: recs }] = await Promise.all([
    db.from<Proj>('projects').select('id, name, description').in('id', ids).execute(),
    db.from<{ project_id: string }>('recordings').select('project_id').in('project_id', ids).execute(),
  ]);
  const projects = new Map(((projs as Proj[] | null) ?? []).map((p) => [p.id, p]));
  const counts = new Map<string, number>();
  for (const r of (recs as { project_id: string }[] | null) ?? []) counts.set(r.project_id, (counts.get(r.project_id) ?? 0) + 1);

  return shares.flatMap((s) => {
    const project = projects.get(s.project_id!);
    if (!project) return [];
    return [{
      share_id: s.id,
      project_id: project.id,
      name: project.name,
      description: project.description,
      shared_by: s.shared_by_email,
      shared_at: s.created_at,
      session_count: counts.get(project.id) ?? 0,
    }];
  });
}

export interface SharedProjectView {
  project: { id: string; name: string; description: string | null };
  sharedBy: string;
  sessions: {
    recording_id: string;
    filename: string;
    duration_seconds: number | null;
    recorded_at: string | null;
    uploaded_at: string;
    analysis: { id: string; status: string } | null;
  }[];
}

/**
 * A project as its share recipient sees it: its name and its sessions, nothing else of the
 * project (no members, client details, comparisons or reports). Null unless the whole project is
 * shared with the user.
 */
export async function sharedProjectView(user: SessionUser, projectId: string, service?: DatabaseClient): Promise<SharedProjectView | null> {
  const email = recipientAddress(user);
  if (!email || !sharingEnabled() || !isUuid(projectId)) return null;
  const db = service ?? getServiceDatabaseClient();
  const share = await shareFor(db, 'project', projectId, email);
  if (!share) return null;

  type Rec = { id: string; filename: string; duration_seconds: number | null; recorded_at: string | null; created_at: string };
  type Ana = { id: string; recording_id: string; status: string; created_at: string };
  const [{ data: proj }, { data: recs }] = await Promise.all([
    db.from('projects').select('id, name, description').eq('id', projectId).single(),
    db.from<Rec>('recordings').select('id, filename, duration_seconds, recorded_at, created_at').eq('project_id', projectId).order('created_at', { ascending: false }).execute(),
  ]);
  const project = proj as SharedProjectView['project'] | null;
  if (!project) return null;
  const recordings = (recs as Rec[] | null) ?? [];

  const latest = new Map<string, Ana>();
  if (recordings.length > 0) {
    const { data: anas } = await db
      .from<Ana>('analyses')
      .select('id, recording_id, status, created_at')
      .in('recording_id', recordings.map((r) => r.id))
      .order('created_at', { ascending: false })
      .execute();
    for (const a of (anas as Ana[] | null) ?? []) if (!latest.has(a.recording_id)) latest.set(a.recording_id, a);
  }

  return {
    project: { id: project.id, name: project.name, description: project.description },
    sharedBy: share.shared_by_email,
    sessions: recordings.map((r) => {
      const analysis = latest.get(r.id);
      return {
        recording_id: r.id,
        filename: r.filename,
        duration_seconds: r.duration_seconds === null ? null : Number(r.duration_seconds),
        recorded_at: r.recorded_at,
        uploaded_at: r.created_at,
        analysis: analysis ? { id: analysis.id, status: analysis.status } : null,
      };
    }),
  };
}

/** A session or project share by id. Service role: callers decide what the visitor may learn from it. */
export async function getShare(shareId: string, service = getServiceDatabaseClient()): Promise<ShareRow | null> {
  if (!isUuid(shareId)) return null;
  for (const { table } of Object.values(SCOPES)) {
    const { data } = await service.from<ShareRow>(table).select('*').eq('id', shareId).single();
    if (data) return data as ShareRow;
  }
  return null;
}

/**
 * Where an emailed share link should take a signed-in user: the shared project, or the session's
 * analysis when there is one, else the dashboard list. `unavailable` when the share is gone or
 * addressed to someone else.
 */
export async function shareDestination(user: SessionUser, shareId: string, service?: DatabaseClient): Promise<string> {
  const unavailable = '/dashboard?shared=unavailable';
  if (!sharingEnabled()) return '/dashboard';
  const db = service ?? getServiceDatabaseClient();
  const share = await getShare(shareId, db);
  const email = recipientAddress(user);
  if (!share || !email || share.recipient_email !== email) return unavailable;
  if (share.project_id) return `/shared/projects/${share.project_id}`;
  const { data } = await db
    .from('analyses')
    .select('id, created_at')
    .eq('recording_id', share.recording_id)
    .order('created_at', { ascending: false })
    .limit(1)
    .execute();
  const analysisId = ((data as { id: string }[] | null) ?? [])[0]?.id;
  return analysisId ? `/analyses/${analysisId}` : '/dashboard#shared-with-me';
}

/** Whether an account exists for an address. Never expose the answer to anyone but the addressee. */
export async function emailHasAccount(email: string): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return true;
  const service = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await service.rpc('email_has_account', { p_email: email });
  // On failure send them to sign-in, which links to sign-up
  return error ? true : Boolean(data);
}
