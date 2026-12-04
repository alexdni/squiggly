import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/db', () => ({
  getDatabaseClient: vi.fn(() => {
    throw new Error('getDatabaseClient must not be called when db is injected');
  }),
}));
vi.mock('@/lib/server/serviceDb', () => ({
  getServiceDatabaseClient: vi.fn(() => {
    throw new Error('the service client must be injected in tests');
  }),
}));

import type { DatabaseClient } from '@/lib/db/types';
import {
  analysisReadAccess,
  createShare,
  listSharedProjectsWith,
  listSharedWith,
  MAX_SHARES_PER_DAY,
  MAX_SHARES_PER_RECORDING,
  normalizeEmail,
  recordingReadAccess,
  removeShare,
  shareDestination,
  sharedProjectView,
  type SessionUser,
} from '../shares';
import { escapeHtml, shareEmail, shareLinkOrigin } from '../shareEmail';

type Row = Record<string, unknown>;

/** In-memory tables behind the DatabaseClient query builders the share code uses. */
function memoryDb(tables: Record<string, Row[]>) {
  const calls: string[] = [];
  const db = {
    from(table: string) {
      const rows = () => (tables[table] ??= []);
      const select = () => {
        const filters: ((r: Row) => boolean)[] = [];
        let max = Infinity;
        let sort: ((a: Row, b: Row) => number) | null = null;
        const run = () => {
          calls.push(`select:${table}`);
          const out = rows().filter((r) => filters.every((f) => f(r)));
          if (sort) out.sort(sort);
          return out.slice(0, max);
        };
        const b: any = {
          eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
          gte: (c: string, v: string) => (filters.push((r) => String(r[c]) >= v), b),
          in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), b),
          order: (c: string, o?: { ascending?: boolean }) => {
            sort = (x, y) => String(x[c]).localeCompare(String(y[c])) * (o?.ascending === false ? -1 : 1);
            return b;
          },
          limit: (n: number) => ((max = n), b),
          single: async () => ({ data: run()[0] ?? null, error: null }),
          execute: async () => ({ data: run(), error: null }),
        };
        return b;
      };
      return {
        select,
        insert: (data: Row) => {
          const row = { id: `00000000-0000-4000-8000-${String(rows().length).padStart(12, '0')}`, created_at: new Date().toISOString(), ...data };
          const b: any = {
            select: () => b,
            single: async () => {
              calls.push(`insert:${table}`);
              rows().push(row);
              return { data: row, error: null };
            },
          };
          return b;
        },
        delete: () => {
          const filters: ((r: Row) => boolean)[] = [];
          const b: any = {
            eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
            execute: async () => {
              tables[table] = rows().filter((r) => !filters.every((f) => f(r)));
              return { error: null };
            },
          };
          return b;
        },
      };
    },
  } as unknown as DatabaseClient;
  return { db, calls, tables };
}

const REC = '11111111-1111-4111-8111-111111111111';
const OTHER_REC = '22222222-2222-4222-8222-222222222222';
const ANALYSIS = '33333333-3333-4333-8333-333333333333';
const SHARE = '44444444-4444-4444-8444-444444444444';
const PROJECT = '66666666-6666-4666-8666-666666666666';
const PROJECT_SHARE = '77777777-7777-4777-8777-777777777777';
const friend: SessionUser = { id: 'friend', email: 'friend@example.com', emailVerified: true };
const shareProject = (w: ReturnType<typeof world>) =>
  (w.tables.project_shares = [{ id: PROJECT_SHARE, project_id: PROJECT, recipient_email: 'friend@example.com', shared_by: 'owner', shared_by_email: 'owner@example.com', created_at: '2026-01-05T00:00:00Z' }]);

const owner: SessionUser = { id: 'owner', email: 'Owner@Example.com', emailVerified: true };
const guest: SessionUser = { id: 'guest', email: 'Guest@Example.com', emailVerified: true };

/** Everything, as the service role sees it. */
function world() {
  return memoryDb({
    projects: [{ id: PROJECT, owner_id: 'owner', name: 'Study A', description: null, secret_notes: 'x' }],
    project_members: [],
    recordings: [
      { id: REC, project_id: PROJECT, created_at: '2026-01-01', filename: 'a.edf', duration_seconds: '60.00', recorded_at: null },
      { id: OTHER_REC, project_id: PROJECT, created_at: '2026-01-03', filename: 'b.edf', duration_seconds: null, recorded_at: null },
    ],
    analyses: [{ id: ANALYSIS, recording_id: REC, status: 'completed', created_at: '2026-01-01' }],
    recording_shares: [
      { id: SHARE, recording_id: REC, recipient_email: 'guest@example.com', shared_by: 'owner', shared_by_email: 'owner@example.com', created_at: '2026-01-02T00:00:00Z' },
    ],
  });
}
/** What RLS leaves a user with no project access: nothing. */
const nothing = () => memoryDb({}).db;

beforeEach(() => {
  delete process.env.AUTH_MODE;
  delete process.env.DATABASE_MODE;
});

describe('normalizeEmail', () => {
  it('trims and lower-cases', () => {
    expect(normalizeEmail('  Ada@Example.COM ')).toBe('ada@example.com');
  });
  it('rejects anything that is not one plain address', () => {
    for (const bad of ['', 'ada', 'ada@', '@example.com', 'ada@example', 'a b@example.com', 'a@b.com, c@d.com', 'Ada <ada@example.com>', 'a@b.com\nbcc: x@y.com', 42, null]) {
      expect(normalizeEmail(bad)).toBeNull();
    }
  });
});

describe('recordingReadAccess', () => {
  it('gives a project owner their own client and never touches the service role', async () => {
    const w = world();
    const service = vi.fn(() => w.db);
    const access = await recordingReadAccess(owner, REC, 'recording:read', { user: w.db, service });
    expect(access).toMatchObject({ via: 'project', projectId: PROJECT });
    expect(access?.db).toBe(w.db);
    expect(service).not.toHaveBeenCalled();
  });

  it('lets the addressee read a shared recording through the service client', async () => {
    const w = world();
    const access = await recordingReadAccess(guest, REC, 'recording:read', { user: nothing(), service: () => w.db });
    expect(access).toMatchObject({ via: 'share', recordingId: REC, sharedBy: 'owner@example.com' });
  });

  it('refuses a recording that was not shared, another address, and an unconfirmed address', async () => {
    const w = world();
    const dbs = { user: nothing(), service: () => w.db };
    expect(await recordingReadAccess(guest, OTHER_REC, 'recording:read', dbs)).toBeNull();
    expect(await recordingReadAccess({ ...guest, email: 'someone@example.com' }, REC, 'recording:read', dbs)).toBeNull();
    expect(await recordingReadAccess({ ...guest, emailVerified: false }, REC, 'recording:read', dbs)).toBeNull();
  });

  it('never grants more than viewing through a share', async () => {
    const w = world();
    const dbs = { user: nothing(), service: () => w.db };
    for (const permission of ['recording:delete', 'recording:share', 'analysis:create', 'recording:create'] as const) {
      expect(await recordingReadAccess(guest, REC, permission, dbs)).toBeNull();
    }
  });

  it('is off in local auth mode and rejects malformed ids before any query', async () => {
    const w = world();
    process.env.AUTH_MODE = 'local';
    expect(await recordingReadAccess(guest, REC, 'recording:read', { user: nothing(), service: () => w.db })).toBeNull();
    delete process.env.AUTH_MODE;
    expect(await recordingReadAccess(guest, "x' or 1=1", 'recording:read', { user: w.db, service: () => w.db })).toBeNull();
    expect(w.calls).toEqual([]);
  });
});

describe('analysisReadAccess', () => {
  it('follows the analysis to its shared recording', async () => {
    const w = world();
    const access = await analysisReadAccess(guest, ANALYSIS, { user: nothing(), service: () => w.db });
    expect(access).toMatchObject({ via: 'share', recordingId: REC });
  });
  it('refuses when the recording is not shared with the user', async () => {
    const w = world();
    w.tables.recording_shares = [];
    expect(await analysisReadAccess(guest, ANALYSIS, { user: nothing(), service: () => w.db })).toBeNull();
  });
});

describe('createShare', () => {
  it('creates once, and a repeat returns the same share without creating', async () => {
    const w = world();
    const first = await createShare(owner, 'recording', OTHER_REC, 'new@example.com', w.db);
    expect(first).toMatchObject({ ok: true, created: true });
    const again = await createShare(owner, 'recording', OTHER_REC, 'new@example.com', w.db);
    expect(again).toMatchObject({ ok: true, created: false });
    expect(w.tables.recording_shares.filter((s) => s.recording_id === OTHER_REC)).toHaveLength(1);
  });

  it('refuses sharing with yourself, whatever the letter case', async () => {
    const w = world();
    expect(await createShare(owner, 'recording', REC, 'owner@example.com', w.db)).toEqual({ ok: false, reason: 'self' });
  });

  it('caps recipients per recording and new shares per day', async () => {
    const w = world();
    w.tables.recording_shares = Array.from({ length: MAX_SHARES_PER_RECORDING }, (_, i) => ({
      id: `s${i}`, recording_id: REC, recipient_email: `p${i}@example.com`, shared_by: 'someone-else', created_at: '2020-01-01T00:00:00Z',
    }));
    expect(await createShare(owner, 'recording', REC, 'one-more@example.com', w.db)).toEqual({ ok: false, reason: 'too-many-recipients' });

    const now = Date.parse('2026-06-01T12:00:00Z');
    w.tables.recording_shares = Array.from({ length: MAX_SHARES_PER_DAY }, (_, i) => ({
      id: `d${i}`, recording_id: `r${i}`, recipient_email: `p${i}@example.com`, shared_by: 'owner', created_at: '2026-06-01T06:00:00Z',
    }));
    expect(await createShare(owner, 'recording', REC, 'one-more@example.com', w.db, now)).toEqual({ ok: false, reason: 'daily-limit' });
    // Yesterday's shares do not count
    for (const s of w.tables.recording_shares) s.created_at = '2026-05-30T06:00:00Z';
    expect(await createShare(owner, 'recording', REC, 'one-more@example.com', w.db, now)).toMatchObject({ ok: true, created: true });
  });
});

describe('removeShare', () => {
  it('only removes a share of the named recording', async () => {
    const w = world();
    await removeShare('recording', OTHER_REC, SHARE, w.db);
    expect(w.tables.recording_shares).toHaveLength(1);
    await removeShare('recording', REC, SHARE, w.db);
    expect(w.tables.recording_shares).toHaveLength(0);
  });
});

describe('listSharedWith', () => {
  it('lists the addressee\'s sessions with the latest analysis and no results', async () => {
    const w = world();
    w.tables.analyses.push({ id: 'newer', recording_id: REC, status: 'processing', created_at: '2026-02-01', results: { secret: true } });
    const sessions = await listSharedWith(guest, w.db);
    expect(sessions).toEqual([
      {
        share_id: SHARE, recording_id: REC, filename: 'a.edf', duration_seconds: 60, recorded_at: null,
        shared_by: 'owner@example.com', shared_at: '2026-01-02T00:00:00Z', analysis: { id: 'newer', status: 'processing' },
      },
    ]);
  });
  it('is empty for other people and unconfirmed addresses', async () => {
    const w = world();
    expect(await listSharedWith(owner, w.db)).toEqual([]);
    expect(await listSharedWith({ ...guest, emailVerified: false }, w.db)).toEqual([]);
  });
});

describe('shareDestination', () => {
  it('sends the addressee to the analysis, or to the list when there is none yet', async () => {
    const w = world();
    expect(await shareDestination(guest, SHARE, w.db)).toBe(`/analyses/${ANALYSIS}`);
    w.tables.analyses = [];
    expect(await shareDestination(guest, SHARE, w.db)).toBe('/dashboard#shared-with-me');
  });
  it('tells anyone else it is unavailable, the same for a wrong account and a missing share', async () => {
    const w = world();
    expect(await shareDestination(owner, SHARE, w.db)).toBe('/dashboard?shared=unavailable');
    expect(await shareDestination(guest, '55555555-5555-4555-8555-555555555555', w.db)).toBe('/dashboard?shared=unavailable');
  });
});

describe('shareEmail', () => {
  it('escapes the sharer and the link in the HTML', () => {
    const { html, text, subject } = shareEmail('"><img src=x>@example.com', 'https://app.example/shared/1?a=1&b=2');
    expect(html).not.toContain('<img src=x>');
    expect(html).toContain('&quot;&gt;&lt;img src=x&gt;@example.com');
    expect(html).toContain('href="https://app.example/shared/1?a=1&amp;b=2"');
    expect(text).toContain('https://app.example/shared/1?a=1&b=2');
    expect(subject).toContain('shared an EEG session with you');
  });
  it('escapes the five HTML characters', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });
});

describe('shareLinkOrigin', () => {
  const env = {
    VERCEL_PROJECT_PRODUCTION_URL: 'app.example.com',
    VERCEL_BRANCH_URL: 'app-git-dev-team.vercel.app',
    VERCEL_URL: 'app-abc123-team.vercel.app',
  };
  it('keeps the request origin when it is one of the deployment\'s own addresses', () => {
    expect(shareLinkOrigin('https://app.example.com/api/x', env)).toBe('https://app.example.com');
    expect(shareLinkOrigin('https://app-git-dev-team.vercel.app/api/x', env)).toBe('https://app-git-dev-team.vercel.app');
    expect(shareLinkOrigin('https://app-abc123-team.vercel.app/api/x', env)).toBe('https://app-abc123-team.vercel.app');
  });
  it('falls back to the production address for any other host', () => {
    expect(shareLinkOrigin('https://evil.example/api/x', env)).toBe('https://app.example.com');
    expect(shareLinkOrigin('http://app.example.com/api/x', env)).toBe('https://app.example.com');
    expect(shareLinkOrigin('not a url', env)).toBe('https://app.example.com');
  });
  it('uses the configured app URL off Vercel', () => {
    expect(shareLinkOrigin('http://evil.example/x', { NEXT_PUBLIC_APP_URL: 'http://eeg.lab:3000/' })).toBe('http://eeg.lab:3000');
    expect(shareLinkOrigin('http://eeg.lab:3000/x', { NEXT_PUBLIC_APP_URL: 'http://eeg.lab:3000/' })).toBe('http://eeg.lab:3000');
  });
});

describe('project shares', () => {
  it('open every recording of the project, including unshared ones, to the addressee only', async () => {
    const w = world();
    shareProject(w);
    const dbs = { user: nothing(), service: () => w.db };
    expect(await recordingReadAccess(friend, OTHER_REC, 'recording:read', dbs)).toMatchObject({ via: 'share', sharedProject: true, sharedBy: 'owner@example.com' });
    expect(await analysisReadAccess(friend, ANALYSIS, dbs)).toMatchObject({ via: 'share', sharedProject: true, projectId: PROJECT });
    // The person with only a session share gets that session and nothing else
    expect(await recordingReadAccess(guest, REC, 'recording:read', dbs)).toMatchObject({ sharedProject: false });
    expect(await recordingReadAccess(guest, OTHER_REC, 'recording:read', dbs)).toBeNull();
    expect(await recordingReadAccess(friend, OTHER_REC, 'recording:delete', dbs)).toBeNull();
  });

  it('do not reach another project', async () => {
    const w = world();
    shareProject(w);
    const elsewhere = '88888888-8888-4888-8888-888888888888';
    w.tables.recordings.push({ id: elsewhere, project_id: 'p-other', filename: 'c.edf' });
    expect(await recordingReadAccess(friend, elsewhere, 'recording:read', { user: nothing(), service: () => w.db })).toBeNull();
  });

  it('are created, listed and counted against the same daily allowance', async () => {
    const w = world();
    expect(await createShare(owner, 'project', PROJECT, 'friend@example.com', w.db)).toMatchObject({ ok: true, created: true });
    expect(await createShare(owner, 'project', PROJECT, 'friend@example.com', w.db)).toMatchObject({ ok: true, created: false });
    expect(w.tables.project_shares).toHaveLength(1);
    expect(w.tables.project_shares[0]).toMatchObject({ project_id: PROJECT, recipient_email: 'friend@example.com' });

    const now = Date.now();
    w.tables.project_shares = Array.from({ length: MAX_SHARES_PER_DAY - 1 }, (_, i) => ({
      id: `d${i}`, project_id: `p${i}`, recipient_email: `p${i}@example.com`, shared_by: 'owner', created_at: new Date(now - 3600_000).toISOString(),
    }));
    w.tables.recording_shares = [{ id: 'r', recording_id: 'x', recipient_email: 'z@example.com', shared_by: 'owner', created_at: new Date(now - 3600_000).toISOString() }];
    expect(await createShare(owner, 'recording', REC, 'one-more@example.com', w.db, now)).toEqual({ ok: false, reason: 'daily-limit' });
  });

  it('list for the addressee with a session count', async () => {
    const w = world();
    shareProject(w);
    expect(await listSharedProjectsWith(friend, w.db)).toEqual([
      { share_id: PROJECT_SHARE, project_id: PROJECT, name: 'Study A', description: null, shared_by: 'owner@example.com', shared_at: '2026-01-05T00:00:00Z', session_count: 2 },
    ]);
    expect(await listSharedProjectsWith(guest, w.db)).toEqual([]);
  });

  it('show the project\'s name and sessions, newest first, and nothing else of the project', async () => {
    const w = world();
    shareProject(w);
    const view = await sharedProjectView(friend, PROJECT, w.db);
    expect(view?.project).toEqual({ id: PROJECT, name: 'Study A', description: null });
    expect(view?.sessions.map((s) => [s.filename, s.analysis?.id ?? null])).toEqual([['b.edf', null], ['a.edf', ANALYSIS]]);
    expect(await sharedProjectView(guest, PROJECT, w.db)).toBeNull();
    expect(await sharedProjectView({ ...friend, emailVerified: false }, PROJECT, w.db)).toBeNull();
  });

  it('send their emailed link to the shared project page', async () => {
    const w = world();
    shareProject(w);
    expect(await shareDestination(friend, PROJECT_SHARE, w.db)).toBe(`/shared/projects/${PROJECT}`);
    expect(await shareDestination(guest, PROJECT_SHARE, w.db)).toBe('/dashboard?shared=unavailable');
  });

  it('word the email for a project', () => {
    const { subject, html } = shareEmail('a@example.com', 'https://app.example/shared/1', 'project');
    expect(subject).toBe('a@example.com shared an EEG project with you on Squiggly');
    expect(html).toContain('View the project');
  });
});
