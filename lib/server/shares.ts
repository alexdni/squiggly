import 'server-only';
// Sharing one recording ("session") with one person by email address, view only.
//
// `recording_shares` has no row-level policies, so every read and write here uses the service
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

export const SHARES_TABLE = 'recording_shares';
/** People one session can be shared with. */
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
  recording_id: string;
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

async function shareFor(service: DatabaseClient, recordingId: string, email: string): Promise<ShareRow | null> {
  const { data } = await service
    .from<ShareRow>(SHARES_TABLE)
    .select('*')
    .eq('recording_id', recordingId)
    .eq('recipient_email', email)
    .single();
  return (data as ShareRow | null) ?? null;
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
  const share = await shareFor(service, recordingId, email);
  if (!share) return null;
  const { data: rec } = await service.from('recordings').select('project_id').eq('id', recordingId).single();
  const projectId = (rec as { project_id?: string } | null)?.project_id;
  if (!projectId) return null;
  return { db: service, via: 'share', recordingId, projectId, sharedBy: share.shared_by_email };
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

/** People a recording is shared with. The caller must hold `recording:share` on its project. */
export async function listShares(recordingId: string, service = getServiceDatabaseClient()): Promise<ShareRow[]> {
  const { data } = await service
    .from<ShareRow>(SHARES_TABLE)
    .select('*')
    .eq('recording_id', recordingId)
    .order('created_at', { ascending: true })
    .execute();
  return (data as ShareRow[] | null) ?? [];
}

export type CreateShareResult =
  | { ok: true; share: ShareRow; created: boolean }
  | { ok: false; reason: 'self' | 'too-many-recipients' | 'daily-limit' | 'failed' };

/** Share a recording with an address. The caller must hold `recording:share` on its project. */
export async function createShare(
  sharer: SessionUser,
  recordingId: string,
  recipientEmail: string,
  service = getServiceDatabaseClient(),
  now = Date.now()
): Promise<CreateShareResult> {
  if (recipientEmail === normalizeEmail(sharer.email)) return { ok: false, reason: 'self' };

  const existing = await shareFor(service, recordingId, recipientEmail);
  if (existing) return { ok: true, share: existing, created: false };

  const current = await listShares(recordingId, service);
  if (current.length >= MAX_SHARES_PER_RECORDING) return { ok: false, reason: 'too-many-recipients' };

  const { data: recent } = await service
    .from<ShareRow>(SHARES_TABLE)
    .select('id')
    .eq('shared_by', sharer.id)
    .gte('created_at', new Date(now - 24 * 60 * 60 * 1000).toISOString())
    .limit(MAX_SHARES_PER_DAY)
    .execute();
  if (((recent as unknown[] | null) ?? []).length >= MAX_SHARES_PER_DAY) return { ok: false, reason: 'daily-limit' };

  const { data, error } = await service
    .from<ShareRow>(SHARES_TABLE)
    .insert({
      recording_id: recordingId,
      recipient_email: recipientEmail,
      shared_by: sharer.id,
      shared_by_email: sharer.email,
    })
    .select('*')
    .single();
  if (error || !data) {
    // Two requests for the same address at once: the unique constraint lets one through
    const raced = await shareFor(service, recordingId, recipientEmail);
    if (raced) return { ok: true, share: raced, created: false };
    console.error('Could not create share:', error);
    return { ok: false, reason: 'failed' };
  }
  return { ok: true, share: data as ShareRow, created: true };
}

/** Stop sharing. Scoped to the recording, so an id from another recording removes nothing. */
export async function removeShare(recordingId: string, shareId: string, service = getServiceDatabaseClient()): Promise<boolean> {
  const { error } = await service.from(SHARES_TABLE).delete().eq('id', shareId).eq('recording_id', recordingId).execute();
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
    .from<ShareRow>(SHARES_TABLE)
    .select('*')
    .eq('recipient_email', email)
    .order('created_at', { ascending: false })
    .limit(200)
    .execute();
  const shares = (shareRows as ShareRow[] | null) ?? [];
  if (shares.length === 0) return [];
  const ids = shares.map((s) => s.recording_id);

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
    const rec = recordings.get(s.recording_id);
    if (!rec) return [];
    const analysis = latest.get(s.recording_id);
    return [{
      share_id: s.id,
      recording_id: s.recording_id,
      filename: rec.filename,
      duration_seconds: rec.duration_seconds === null ? null : Number(rec.duration_seconds),
      recorded_at: rec.recorded_at,
      shared_by: s.shared_by_email,
      shared_at: s.created_at,
      analysis: analysis ? { id: analysis.id, status: analysis.status } : null,
    }];
  });
}

/** A share by id. Service role: callers decide what the visitor may learn from it. */
export async function getShare(shareId: string, service = getServiceDatabaseClient()): Promise<ShareRow | null> {
  if (!isUuid(shareId)) return null;
  const { data } = await service.from<ShareRow>(SHARES_TABLE).select('*').eq('id', shareId).single();
  return (data as ShareRow | null) ?? null;
}

/**
 * Where an emailed share link should take a signed-in user: the analysis when there is one, else
 * the dashboard list. `unavailable` when the share is gone or addressed to someone else.
 */
export async function shareDestination(user: SessionUser, shareId: string, service?: DatabaseClient): Promise<string> {
  const unavailable = '/dashboard?shared=unavailable';
  if (!sharingEnabled()) return '/dashboard';
  const db = service ?? getServiceDatabaseClient();
  const share = await getShare(shareId, db);
  const email = recipientAddress(user);
  if (!share || !email || share.recipient_email !== email) return unavailable;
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
