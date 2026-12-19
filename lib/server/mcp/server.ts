import 'server-only';
// The Squiggly MCP surface: six read-only tools, two prompts and the guidance resource. Every tool
// runs with the caller's token-bound db (RLS + RBAC), and reads what was shared with the caller
// through lib/server/mcp/data.ts, which checks the share first. Tools return allowlisted output only
// and log one line per call with parsed ids, never raw refs (pasted URLs can carry names) or results.

import { z } from 'zod';
import type { CallToolResult, McpServer, ServerContext } from '@modelcontextprotocol/server';
import type { DatabaseClient } from '@/lib/db/types';
import { compareSessions } from './compare';
import { listProjects, listSessions, listSharedSessions, loadAnalysis, loadProjectSummaries, loadSession, loadSubjectAge, type LoadedSession, type SharedAccess } from './data';
import { getActiveNormModel } from '@/lib/server/norms/store';
import { ZSCORE_MEASURE_NAMES, buildZScores } from './zscores';
import { DETAIL_SECTIONS, buildDetail, type SpectrogramLoader } from './detail';
import type { Condition, SpectrogramData } from '@/lib/analysis-results';
import { getStorageClient } from '@/lib/storage';
import type { AnalysisInput } from './summary';
import { McpUserError } from './errors';
import { buildSessionPatterns } from './patterns';
import { GUIDANCE, GUIDANCE_SHORT } from './guidance';
import { UUID_RE, decodeSessionId, parseRef } from './ids';
import { buildSessionSummary } from './summary';
import { TREND_METRICS, buildTrend } from './trend';

const SPECTROGRAM_CHANNEL_RE = /^[A-Za-z0-9-]{1,8}$/;

/**
 * One channel's spectrogram from the analysis's spectrograms file. The caller has already been
 * authorized for the analysis; the path comes from its stored results, never from the request.
 * Null when there is no file or it cannot be read: the section then uses the inline spectrograms.
 */
async function loadSpectrogram(input: AnalysisInput, channel: string | undefined, wanted: Condition | undefined): Promise<SpectrogramLoader> {
  const path = input.results?.spectrograms_path;
  if (!path || typeof path !== 'string' || !channel || !SPECTROGRAM_CHANNEL_RE.test(channel)) return null;
  try {
    const file = await getStorageClient().download('visuals', path);
    const all = JSON.parse(new TextDecoder().decode(file)) as Partial<Record<Condition, Record<string, SpectrogramData> | null>>;
    // An unlabelled run files a single-condition recording under one key; read whichever holds it
    const order: Condition[] = wanted ? [wanted, wanted === 'eo' ? 'ec' : 'eo'] : ['ec', 'eo'];
    const single = !(all.eo?.[channel] && all.ec?.[channel]);
    for (const [i, cond] of order.entries()) {
      const data = all[cond]?.[channel];
      if (data && (i === 0 || !wanted || single)) return { condition: wanted ?? cond, data };
    }
    return null;
  } catch (err) {
    console.error('MCP spectrogram load failed:', err instanceof Error ? err.message : err);
    return null;
  }
}

export interface McpCtx {
  userId: string;
  db: DatabaseClient;
  clientId: string;
  /** set when the caller can be a share recipient: sessions and projects shared with them are readable */
  shared?: SharedAccess;
}

/** Resolves the per-call ctx from the request; null when the request carries no auth info. */
export type GetMcpCtx = (extra: ServerContext) => McpCtx | null;

export const MCP_SERVER_OPTIONS = {
  serverInfo: { name: 'squiggly', version: '1.0.0' },
  instructions: GUIDANCE,
};

export const GUIDANCE_URI = 'squiggly://guidance/interpretation';

const DEFAULT_TREND_N = 8;
const MAX_TREND_N = 20;

const LINKS = 'Accepts pasted Squiggly links as well as plain ids.';

/** Uuids named by a ref (session ids decode to their recording ids); never the raw string. */
function idsOf(...refs: unknown[]): string[] {
  const out = new Set<string>();
  for (const ref of refs) {
    if (typeof ref !== 'string') continue;
    const p = parseRef(ref);
    if (p.kind === 'session') decodeSessionId(p.id)?.forEach((id) => out.add(id));
    else if (UUID_RE.test(p.id)) out.add(p.id);
    for (const x of [p.extra?.a, p.extra?.b]) if (x) out.add(x);
  }
  return [...out];
}

/** A project id from a uuid or a pasted project link. */
function projectId(ref: string): string {
  const p = parseRef(ref);
  if ((p.kind === 'project' || p.kind === 'unknown') && UUID_RE.test(p.id)) return p.id;
  throw new McpUserError('Not found');
}

/** The canonical id a prompt should pass on: never the raw pasted string. */
function sessionRef(ref: string): string {
  const p = parseRef(ref);
  if (p.kind === 'session' || ((p.kind === 'analysis' || p.kind === 'unknown') && UUID_RE.test(p.id))) return p.id;
  throw new McpUserError('Not a Squiggly session, analysis or recording reference');
}

/** Every engine stamp among a session's analyses (EO, EC and combined), so mismatches inside one session show too. */
const enginesOf = (s: LoadedSession) => Object.values(s.engines).filter((e): e is string => !!e);

/**
 * compare_sessions refs: `a` and `b`, or a pasted compare page link as `a` (with `b` omitted or the
 * same link), which names the two recordings itself.
 */
function compareRefs(a: string, b: string | undefined): [string, string] {
  const p = parseRef(a);
  const link = p.kind === 'project' && p.extra?.a && p.extra?.b ? p.extra : null;
  if (link && (b === undefined || !b.trim() || b.trim() === a.trim())) return [link.a!, link.b!];
  if (b === undefined || !b.trim()) {
    throw new McpUserError('Pass two session/analysis refs (a and b), or a pasted Squiggly compare link as a.');
  }
  return [a, b];
}

const text = (message: string): CallToolResult => ({ isError: true, content: [{ type: 'text', text: message }] });

export function registerSquigglyTools(server: McpServer, getCtx: GetMcpCtx): void {
  // Calls with invalid arguments are rejected by the SDK's input validation before they reach
  // these handlers, so they get no mcp_call line. mcp-handler's onEvent hook is no substitute: it
  // sees the method and the raw request body (pasted refs can carry names), not the validation
  // outcome, so it could only log what this file refuses to log.
  async function run(
    tool: string,
    extra: ServerContext,
    ids: string[],
    fn: (ctx: McpCtx) => Promise<object>,
  ): Promise<CallToolResult> {
    const started = Date.now();
    let ctx: McpCtx | null = null;
    let ok = false;
    try {
      ctx = getCtx(extra);
      if (!ctx) return text('Unauthorized');
      const out = (await fn(ctx)) as Record<string, unknown>;
      ok = true;
      return { content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out };
    } catch (e) {
      if (e instanceof McpUserError) return text(e.message);
      console.error('[mcp] tool error', { tool, error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) });
      return text('Internal error');
    } finally {
      console.info(
        JSON.stringify({ evt: 'mcp_call', user: ctx?.userId ?? null, client: ctx?.clientId ?? null, tool, ids, ms: Date.now() - started, ok }),
      );
    }
  }

  const readOnly = { readOnlyHint: true };

  server.registerTool(
    'list_projects',
    {
      title: 'List projects',
      description:
        'List the Squiggly projects you can read, newest upload first, with your role, recording count and upload date range. ' +
        'A project someone shared with you has the role "shared" and is view only. ' +
        '`shared_sessions` lists the sessions shared with you one at a time, newest first (up to 100): pass their ids to get_session_summary, get_analysis_detail and compare_sessions. They belong to no project you can list, so list_sessions and get_metric_trend do not cover them. ' +
        'Projects are shown as "Project <first 8 characters of the id>"; names, client details and who shared something are never disclosed. ' +
        'Takes no arguments; the other tools accept pasted Squiggly links or the ids returned here.',
      inputSchema: z.object({}),
      annotations: readOnly,
    },
    async (_args, extra) =>
      run('list_projects', extra, [], async (c) => {
        const projects = await listProjects(c.db, c.userId, c.shared);
        const { sessions, truncated } = await listSharedSessions(c.shared, projects.map((p) => p.id));
        return { projects, shared_sessions: sessions, ...(truncated ? { shared_sessions_truncated: true } : {}) };
      }),
  );

  server.registerTool(
    'list_sessions',
    {
      title: 'List sessions',
      description:
        'List the EEG sessions of a project, newest first (up to 100). A session is one visit: an EO and an EC recording paired together, or a single recording. ' +
        'Dates are upload dates, not necessarily recording dates. ' +
        "Session ids are stable only while the project's recordings don't change: re-pairing after new uploads can change them, so re-list if a session id stops resolving. " +
        `\`project\`: a project id or a pasted Squiggly project link. ${LINKS}`,
      inputSchema: z.object({ project: z.string().describe('Project id or pasted Squiggly project link') }),
      annotations: readOnly,
    },
    async ({ project }, extra) =>
      run('list_sessions', extra, idsOf(project), async (c) => {
        const id = projectId(project);
        const { sessions, truncated } = await listSessions(c.db, c.userId, id, c.shared);
        return { project: { id, label: 'Project ' + id.slice(0, 8) }, sessions, truncated };
      }),
  );

  server.registerTool(
    'get_session_summary',
    {
      title: 'Session summary',
      description:
        'Summarize one EEG session per condition (EO/EC): data quality and confidence, regional band power, ratios, asymmetry, alpha peak, complexity, connectivity, patterns (findings and screens against healthy adults of the same age, with the studies behind each) and detected events. ' +
        `\`ref\`: a session id, analysis id, recording id or a pasted Squiggly analysis link. ${LINKS} ` +
        GUIDANCE_SHORT,
      inputSchema: z.object({
        ref: z.string().describe('Session id, analysis id, recording id or pasted Squiggly link'),
        age: z.number().min(0).max(120).optional().describe('Age in years for the patterns; default is the age stored for the recording'),
      }),
      annotations: readOnly,
    },
    async ({ ref, age }, extra) =>
      run('get_session_summary', extra, idsOf(ref), async (c) => {
        const { session, parts, recordings } = await loadSession(c.db, c.userId, ref, c.shared);
        const summary = buildSessionSummary(session, parts, recordings);
        // The stored age is read for the comparison and never returned
        const ages: Record<string, number | null> = {};
        for (const part of Object.values(parts)) {
          if (part?.results) ages[part.recording.id] ??= await loadSubjectAge(c.db, c.userId, part.recording.id, c.shared);
        }
        const patterns = buildSessionPatterns(parts, await getActiveNormModel(), ages, age ?? null);
        return patterns ? { ...summary, patterns } : summary;
      }),
  );

  server.registerTool(
    'get_analysis_detail',
    {
      title: 'Analysis detail',
      description:
        `Drill into one analysis. \`section\`: ${DETAIL_SECTIONS.join(', ')}. ` +
        'What each holds: band_power (absolute and relative power per channel and band); connectivity (wPLI per channel pair); ' +
        'coherence (magnitude-squared coherence per channel pair, on the average, linked_ears or laplacian reference); ' +
        'network (graph metrics of the wPLI network, with per-channel clustering and node strength and per-region connectivity); ' +
        'alpha_peak (individual alpha frequency and power per channel); complexity (Lempel-Ziv per channel); microstates (duration, occurrence and coverage of maps A-D per condition); ' +
        `zscores (the analysis against healthy adults of the same age from the reference cohort: without \`measure\` an overview per measure with the largest deviations; with \`measure\` (${ZSCORE_MEASURE_NAMES.join(', ')}) every feature of it, largest |z| first; uses the age stored for the recording unless \`age\` is given); ` +
        'psd (one channel or region in 1 Hz bins); psd_map (every channel in 1 Hz bins, the data behind the 1 Hz brain maps); ' +
        'spectrogram (one channel over time, 1 Hz bins); events (detected events); ' +
        'screens (mu rhythm, normal variants, paroxysmal slowing, periodic artifacts, EO/EC segments, reference, detection coverage); ' +
        'sloreta (source maxima per band); hrv; qc (quality, cleaning steps, rejected epochs with reasons). ' +
        'Optional filters: condition (eo or ec); band (band_power, connectivity, coherence, network); channel (band_power, psd, spectrogram, or pairs touching it in connectivity and coherence); ' +
        'region (band_power, psd, psd_map); reference (coherence); measure and age (zscores; band, channel and condition also narrow a zscores measure); page (events, 1-based, 100 per page; connectivity, coherence and zscores, 200 per page). ' +
        'Results are bounded: 200 pairs per page, spectra in 1 Hz bins up to 45 Hz, spectrograms in at most 40 time steps. ' +
        `\`analysis\`: an analysis id or a pasted Squiggly analysis link. ${LINKS}`,
      inputSchema: z.object({
        analysis: z.string().describe('Analysis id or pasted Squiggly analysis link'),
        section: z.enum(DETAIL_SECTIONS),
        condition: z.enum(['eo', 'ec']).optional(),
        band: z.string().optional(),
        channel: z.string().optional(),
        region: z.string().optional(),
        page: z.number().int().min(1).optional(),
        reference: z.enum(['average', 'linked_ears', 'laplacian']).optional().describe('coherence only; default average'),
        measure: z.string().optional().describe(`zscores only: ${ZSCORE_MEASURE_NAMES.join(', ')}`),
        age: z.number().min(0).max(120).optional().describe('zscores only: age in years to compare at; default is the age stored for the recording'),
      }),
      annotations: readOnly,
    },
    async ({ analysis, section, ...filter }, extra) =>
      run('get_analysis_detail', extra, idsOf(analysis), async (c) => {
        const input = await loadAnalysis(c.db, c.userId, analysis, c.shared);
        if (section === 'zscores') {
          // readiness and legacy-format errors read the same as in every other section
          buildDetail(input, 'qc', {});
          return buildZScores(input, await getActiveNormModel(), await loadSubjectAge(c.db, c.userId, input.recording.id, c.shared), filter);
        }
        const spectrogram = section === 'spectrogram' ? await loadSpectrogram(input, filter.channel, filter.condition) : undefined;
        return buildDetail(input, section, filter, spectrogram);
      }),
  );

  server.registerTool(
    'compare_sessions',
    {
      title: 'Compare sessions',
      description:
        'Compare two sessions like-for-like (EO with EO, EC with EC), as B minus A; B should be the later session. ' +
        'Returns regional and channel changes, ratio and asymmetry deltas, risk-pattern flips, comparability caveats and an overall confidence. ' +
        `\`a\`, \`b\`: session ids, analysis ids, recording ids or pasted Squiggly analysis links. ` +
        'A pasted Squiggly compare page link may be given as `a` alone: it names both recordings. ' +
        `${LINKS} ` +
        GUIDANCE_SHORT,
      inputSchema: z.object({
        a: z.string().describe('Earlier session: id or pasted Squiggly link (or a compare page link naming both)'),
        b: z.string().optional().describe('Later session: id or pasted Squiggly link; omit only when a is a compare page link'),
      }),
      annotations: readOnly,
    },
    async ({ a, b }, extra) =>
      run('compare_sessions', extra, idsOf(a, b), async (c) => {
        const [refA, refB] = compareRefs(a, b);
        const sa = await loadSession(c.db, c.userId, refA, c.shared);
        const sb = await loadSession(c.db, c.userId, refB, c.shared);
        const comparison = compareSessions(
          buildSessionSummary(sa.session, sa.parts, sa.recordings),
          buildSessionSummary(sb.session, sb.parts, sb.recordings),
          { a: enginesOf(sa), b: enginesOf(sb) },
        );
        return { ...comparison, interpretation_guidance: GUIDANCE_SHORT };
      }),
  );

  server.registerTool(
    'get_metric_trend',
    {
      title: 'Metric trend',
      description:
        `Track metrics across a project's most recent sessions (last_n, default ${DEFAULT_TREND_N}, max ${MAX_TREND_N}), oldest to newest, one point per session with its confidence. ` +
        'A metric a session lacks is null. Dates are upload dates. ' +
        `\`project\`: a project id or a pasted Squiggly project link. ${LINKS}`,
      inputSchema: z.object({
        project: z.string().describe('Project id or pasted Squiggly project link'),
        metrics: z.array(z.enum(TREND_METRICS)).min(1),
        last_n: z.number().int().min(1).max(MAX_TREND_N).default(DEFAULT_TREND_N),
      }),
      annotations: readOnly,
    },
    async ({ project, metrics, last_n }, extra) =>
      run('get_metric_trend', extra, idsOf(project), async (c) => {
        const id = projectId(project);
        const summaries = await loadProjectSummaries(c.db, c.userId, id, last_n, c.shared);
        return { project: { id, label: 'Project ' + id.slice(0, 8) }, trends: buildTrend(summaries, metrics, last_n) };
      }),
  );

  server.registerPrompt(
    'interpret_session',
    {
      title: 'Interpret a session',
      description: 'Interpret one Squiggly EEG session with the interpretation guidance. Accepts a session id, analysis id or pasted Squiggly link.',
      argsSchema: z.object({ ref: z.string().describe('Session id, analysis id or pasted Squiggly link') }),
    },
    ({ ref }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              `Call the get_session_summary tool with ref "${sessionRef(ref)}" and interpret the session for me, following the guidance below. ` +
              'Use get_analysis_detail for any section you need in more depth.\n\n' +
              GUIDANCE,
          },
        },
      ],
    }),
  );

  server.registerPrompt(
    'compare_two_sessions',
    {
      title: 'Compare two sessions',
      description: 'Compare two Squiggly EEG sessions (A earlier, B later) with the interpretation guidance. Accepts session ids, analysis ids or pasted Squiggly links.',
      argsSchema: z.object({
        a: z.string().describe('Earlier session: id or pasted Squiggly link'),
        b: z.string().describe('Later session: id or pasted Squiggly link'),
      }),
    },
    ({ a, b }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text:
              `Call the compare_sessions tool with a "${sessionRef(a)}" and b "${sessionRef(b)}", then interpret what changed between the two sessions, following the guidance below. ` +
              'Call get_session_summary on either session if you need its context.\n\n' +
              GUIDANCE,
          },
        },
      ],
    }),
  );

  server.registerResource(
    'interpretation_guidance',
    GUIDANCE_URI,
    { title: 'Squiggly interpretation guidance', description: 'How to interpret Squiggly EEG analyses and comparisons.', mimeType: 'text/plain' },
    async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/plain', text: GUIDANCE }] }),
  );
}
