import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { loadIndex, search } from '../../src/utils/searchEngine.ts';

// Audits the built search index against labelled queries. Hard failures exit 1; metrics are printed.
//   node .github/scripts/search-audit.mjs [--dist dist]
// Labels are record ids (page path, book:<title>, quote:<first 60 characters>), never positions.
const args = process.argv.slice(2);
const flag = args.indexOf('--dist');
const dist = resolve(flag >= 0 ? args[flag + 1] : 'dist');

// Gzipped size of dist/api/search-engine.json: 108,922 bytes measured on 2026-11-28 with every word indexed as typed and as a stem, plus 15%, rounded up.
const BUDGET_GZIP = 125_400;
// Share of labelled queries whose best item is in the top three.
const MIN_SUCCESS_AT_3 = 0.95;

const readQueries = async (name) => JSON.parse(await readFile(fileURLToPath(new URL(name, import.meta.url)), 'utf8')).queries;
const raw = await readFile(join(dist, 'api/search-engine.json'));
const { items, index, stopWords } = JSON.parse(raw.toString('utf8'));
const indexed = new Set(items.map((item) => item.id));
// search-queries.json holds only queries about published pages, so a label missing from the build is a real failure.
// search-queries.local.json (gitignored) holds queries about local drafts: the audit keeps the labels the build has
// and skips a query whose pages the build lacks, so one build or one machine can differ from another.
const local = await readQueries('./search-queries.local.json').catch((error) => {
  if (error.code === 'ENOENT') return [];
  throw error;
});
const resolved = local.map((entry) => ({ ...entry, relevant: entry.relevant.filter((id) => indexed.has(id)) }));
const queries = [...(await readQueries('./search-queries.json')), ...resolved.filter((entry) => entry.relevant.length > 0 || entry.group === 'negative')];
const skipped = resolved.length - resolved.filter((entry) => entry.relevant.length > 0 || entry.group === 'negative').length;
const engine = loadIndex(index, stopWords);
const ids = (query) => search(engine, items, query).map((hit) => hit.item.id);

const failures = [];
const missed = [];
let labelled = 0;
let atOne = 0;
let atThree = 0;
let reciprocal = 0;
for (const { group, query, relevant, legacyPass } of queries) {
  const found = ids(query);
  if (relevant.length === 0) {
    if (found.length > 0) failures.push(`negative query "${query}" returned ${found.length} result(s), first ${found[0]}`);
    continue;
  }
  const absent = relevant.filter((id) => !indexed.has(id));
  if (absent.length === relevant.length) failures.push(`"${query}" [${group}]: none of its labelled pages is in the build (${absent.join(', ')})`);
  labelled += 1;
  const rank = found.findIndex((id) => relevant.includes(id));
  if (rank === 0) atOne += 1;
  if (rank >= 0 && rank < 3) atThree += 1;
  else {
    missed.push(`${query} [${group}]`);
    if (legacyPass) failures.push(`"${query}" [${group}] worked with the 2026-11-28 search and no longer does`);
  }
  if (rank >= 0 && rank < 10) reciprocal += 1 / (rank + 1);
}

const gzipBytes = gzipSync(raw, { level: 9 }).length;
const successAt3 = atThree / labelled;
if (successAt3 < MIN_SUCCESS_AT_3) failures.push(`${(successAt3 * 100).toFixed(1)}% of labelled queries have a right answer in the top 3; the floor is ${MIN_SUCCESS_AT_3 * 100}%`);
if (gzipBytes > BUDGET_GZIP) failures.push(`search-engine.json is ${gzipBytes} bytes gzipped; the budget is ${BUDGET_GZIP}`);

console.log('Search audit metrics');
console.log(`  Items indexed: ${items.length}`);
console.log(`  Labelled queries / negative queries: ${labelled} / ${queries.length - labelled}`);
if (local.length > 0) console.log(`  Local draft queries: ${local.length - skipped} used, ${skipped} skipped (pages not in this build)`);
console.log(`  Right answer first / in the top 3: ${((atOne / labelled) * 100).toFixed(1)}% / ${(successAt3 * 100).toFixed(1)}%`);
console.log(`  Mean reciprocal rank (top 10): ${(reciprocal / labelled).toFixed(2)}`);
console.log(`  search-engine.json: ${raw.length} bytes, ${gzipBytes} gzipped (budget ${BUDGET_GZIP})`);
if (missed.length > 0) console.log(`  Not in the top 3: ${missed.join('; ')}`);

if (failures.length > 0) {
  console.log(`\n${failures.length} failure(s):`);
  for (const message of failures) console.log(`  - ${message}`);
}
process.exit(failures.length > 0 ? 1 : 0);
