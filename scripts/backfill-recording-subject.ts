// One-off: fill recordings.subject_age / subject_sex from each file's header and name (see
// lib/subject-info.ts) where they are not set yet. Reads only the first bytes of each file. A value
// already on the row (entered by hand or found earlier) is never changed.
//
//   npx vite-node -c vitest.config.ts scripts/backfill-recording-subject.ts            (dry run)
//   npx vite-node -c vitest.config.ts scripts/backfill-recording-subject.ts -- --apply
//
// Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (read from .env.local if unset).

import fs from 'node:fs';
import { detectSubject, headerBirthdate, subjectFromFilename, subjectFromPatientField } from '@/lib/subject-info';
import { edfRecordedAt } from '@/lib/recording-time';

const apply = process.argv.includes('--apply');

function env(name: string): string {
  if (process.env[name]) return process.env[name]!;
  const line = fs.existsSync('.env.local')
    ? fs.readFileSync('.env.local', 'utf8').split('\n').find((l) => l.startsWith(`${name}=`))
    : undefined;
  const value = line?.slice(name.length + 1).trim().replace(/^["']|["']$/g, '');
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const base = env('NEXT_PUBLIC_SUPABASE_URL').replace(/^(?!https?:\/\/)/, 'https://');
const key = env('SUPABASE_SERVICE_ROLE_KEY');
const headers = { apikey: key, Authorization: `Bearer ${key}` };

interface Row {
  id: string;
  filename: string;
  file_path: string;
  created_at: string;
  project_id: string;
  subject_age: number | null;
  subject_sex: string | null;
}

async function main() {
  const rows: Row[] = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await fetch(
      `${base}/rest/v1/recordings?select=id,filename,file_path,created_at,project_id,subject_age,subject_sex&order=created_at&offset=${offset}&limit=1000`,
      { headers }
    );
    if (!res.ok) throw new Error(`listing recordings failed: ${res.status}`);
    const page = (await res.json()) as Row[];
    rows.push(...page);
    if (page.length < 1000) break;
  }

  // First pass: read every header, and find birthdates that are a recording system's default
  // rather than a person's: the same date on files marked both female and male, or on files whose
  // names state ages it cannot give.
  const heads = new Map<string, Uint8Array>();
  const seen = new Map<string, { sexes: Set<string>; contradicted: boolean; files: number; projects: Set<string> }>();
  for (const row of rows) {
    const path = row.file_path.split('/').map(encodeURIComponent).join('/');
    const file = await fetch(`${base}/storage/v1/object/recordings/${path}`, { headers: { ...headers, Range: 'bytes=0-255' } });
    // a file gone from storage still has a name to read
    const head = file.ok ? new Uint8Array(await file.arrayBuffer()) : new Uint8Array(0);
    heads.set(row.id, head);
    const birthdate = headerBirthdate(head, row.filename);
    if (!birthdate) continue;
    const text = new TextDecoder('latin1').decode(head.subarray(0, 256));
    const inHeader = subjectFromPatientField(text.slice(8, 88), edfRecordedAt(text.slice(168, 176), text.slice(176, 184), new Date(row.created_at)));
    const named = subjectFromFilename(row.filename).age;
    const e = seen.get(birthdate) ?? { sexes: new Set<string>(), contradicted: false, files: 0, projects: new Set<string>() };
    e.files++;
    e.projects.add(row.project_id);
    if (inHeader.sex) e.sexes.add(inHeader.sex);
    if (named !== null && inHeader.age !== null && Math.abs(inHeader.age - named) > 3) e.contradicted = true;
    seen.set(birthdate, e);
  }
  const untrustedBirthdates = new Set([...seen].filter(([, e]) => e.sexes.size > 1 || e.contradicted).map(([b]) => b));

  const tally = new Map<string, number>();
  const bump = (k: string) => tally.set(k, (tally.get(k) ?? 0) + 1);
  const ages: number[] = [];
  let failed = 0;
  let written = 0;
  for (const row of rows) {
    try {
      const found = detectSubject(heads.get(row.id)!, row.filename, new Date(row.created_at), { untrustedBirthdates });
      bump(`age: ${found.ageSource ?? 'not stated'}`);
      bump(`sex: ${found.sex ? 'stated' : 'not stated'}`);
      if (found.age !== null) ages.push(found.age);

      const update: Record<string, unknown> = {};
      if (row.subject_age === null && found.age !== null) {
        update.subject_age = found.age;
        update.subject_age_source = found.ageSource;
      }
      if (row.subject_sex === null && found.sex) update.subject_sex = found.sex;
      if (Object.keys(update).length === 0) continue;
      bump('rows to fill');
      if (!apply) continue;
      const res = await fetch(`${base}/rest/v1/recordings?id=eq.${row.id}`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
        body: JSON.stringify(update),
      });
      if (!res.ok) throw new Error(`update ${res.status}`);
      written++;
    } catch (err) {
      failed++;
      console.error(`${row.id}: ${(err as Error).message}`);
    }
  }

  ages.sort((a, b) => a - b);
  console.log(`${rows.length} recordings, ${failed} failed`);
  for (const [kind, n] of [...tally].sort()) console.log(`  ${String(n).padStart(4)}  ${kind}`);
  if (ages.length) {
    console.log(`  ages found: ${ages[0]} to ${ages[ages.length - 1]}, median ${ages[ages.length >> 1]}; ${ages.filter((a) => a >= 18 && a <= 80).length} within 18-80`);
  }
  console.log(`  birthdates treated as a software default and ignored: ${[...untrustedBirthdates].join(', ') || 'none'}`);
  const shared = [...seen].filter(([b, e]) => e.projects.size >= 3 && !untrustedBirthdates.has(b)).sort((x, y) => y[1].files - x[1].files);
  if (shared.length) {
    console.log('  birthdates found in three or more projects (one person in several projects, or another default):');
    for (const [b, e] of shared) console.log(`    ${b}: ${e.files} files in ${e.projects.size} projects`);
  }
  console.log(apply ? `${written} rows updated` : 'Dry run: nothing was written. Re-run with -- --apply to update.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
