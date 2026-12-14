#!/usr/bin/env node
// Checks the structured data of every built page against the schema.org vocabulary and Google's documented rules.
//
//   node .github/scripts/structured-data-audit.mjs                 pages in dist/
//   node .github/scripts/structured-data-audit.mjs --dist <dir>    pages in another folder
//   node .github/scripts/structured-data-audit.mjs --base <url>    pages listed in that site's sitemap-0.xml
//
// It reads each page's JSON-LD, microdata and RDFa with @marbec/web-auto-extractor and runs @adobe/structured-data-validator over them.
// The Adobe tool checks Google's rich result types (breadcrumbs, images, people and more) and every property against schema.org.
// Rules for types it does not cover, and the settings below, live here and in structured-data-audit.json beside this file.
// Exit code 1 when any ERROR, or more WARNINGs than the config allows, is left after the known false positives are removed.
import { readFile, readdir, mkdir, writeFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Validator from '@adobe/structured-data-validator';
import BaseValidator from '@adobe/structured-data-validator/src/types/base.js';
import WebAutoExtractor from '@marbec/web-auto-extractor';

const here = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await readFile(path.join(here, 'structured-data-audit.json'), 'utf8'));
const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const distDir = path.resolve(option('--dist') ?? 'dist');
const baseUrl = option('--base')?.replace(/\/$/, '');

// The vocabulary is a 1.5 MB data file, pinned by version and cached outside the repository.
async function loadVocabulary() {
  const cacheDir = path.resolve('node_modules/.cache/structured-data-audit');
  const file = path.join(cacheDir, `schemaorg-${config.schemaOrgVersion}.jsonld`);
  if (!existsSync(file)) {
    const url = config.vocabularyUrl.replace('{version}', config.schemaOrgVersion);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Could not download the schema.org vocabulary from ${url}: HTTP ${response.status}`);
    await mkdir(cacheDir, { recursive: true });
    await writeFile(file, await response.text());
  }
  const vocabulary = JSON.parse(await readFile(file, 'utf8'));
  if (!Array.isArray(vocabulary['@graph'])) throw new Error(`${file} has no @graph`);
  return vocabulary;
}

// A rule for a type the Adobe tool does not know. Each condition is a method of the base class, as in the tool's own handlers.
class ArticleRules extends BaseValidator {
  // Google's Article documentation has no required properties; these are the recommended ones. They apply to a page's own article, a top-level item. An article nested in a list, a blog or a series is a summary of another page and is exempt.
  getConditions() {
    if (this.path.length > 1) return [];
    return [
      this.recommended('headline', 'string'),
      this.recommended('image'),
      this.recommended('datePublished', 'date'),
      this.recommended('dateModified', 'date'),
      this.recommended('author', 'arrayOrObject'),
    ].map((condition) => condition.bind(this));
  }
}

class FaqPageRules extends BaseValidator {
  getConditions() {
    return [this.required('mainEntity', 'arrayOrObject')].map((condition) => condition.bind(this));
  }
}

class QuestionRules extends BaseValidator {
  getConditions() {
    return [this.required('name', 'string'), this.required('acceptedAnswer', 'object')].map((condition) => condition.bind(this));
  }
}

class AnswerRules extends BaseValidator {
  getConditions() {
    return [this.required('text', 'string')].map((condition) => condition.bind(this));
  }
}

function addRules(validator) {
  const article = [() => Promise.resolve({ default: ArticleRules })];
  for (const type of ['Article', 'TechArticle', 'BlogPosting', 'NewsArticle']) validator.registeredHandlers[type] = article;
  validator.registeredHandlers.FAQPage = [() => Promise.resolve({ default: FaqPageRules })];
  validator.registeredHandlers.Question = [() => Promise.resolve({ default: QuestionRules })];
  validator.registeredHandlers.Answer = [() => Promise.resolve({ default: AnswerRules })];
}

async function htmlFiles(dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await htmlFiles(full)));
    else if (entry.name.endsWith('.html')) found.push(full);
  }
  return found;
}

async function pages() {
  if (baseUrl) {
    const sitemap = await (await fetch(`${baseUrl}/sitemap-0.xml`)).text();
    const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    return urls.map((url) => ({ name: new URL(url).pathname, read: async () => (await fetch(url)).text() }));
  }
  if (!existsSync(distDir) || !(await stat(distDir)).isDirectory()) throw new Error(`${distDir} does not exist. Run yarn build first.`);
  const files = (await htmlFiles(distDir)).sort();
  return files.map((file) => ({
    name: '/' + path.relative(distDir, file).replace(/index\.html$/, '').replace(/\\/g, '/'),
    read: () => readFile(file, 'utf8'),
  }));
}

const withoutIgnoredAttributes = (html) =>
  config.ignoredAttributes.reduce((text, { attribute }) => text.replace(new RegExp(`\\s${attribute}="[^"]*"`, 'g'), ''), html);

const knownFalsePositive = (issue) =>
  config.knownFalsePositives.some((known) => known.severity === issue.severity && known.message === issue.issueMessage);

const vocabulary = await loadVocabulary();
const found = new Map();
let pageCount = 0;
let parsed = 0;

for (const page of await pages()) {
  pageCount += 1;
  const html = withoutIgnoredAttributes(await page.read());
  if (/<meta[^>]+http-equiv=["']refresh["']/i.test(html)) continue; // a redirect page carries no data of its own
  const report = (severity, issueMessage) => {
    const key = `${severity}\t${issueMessage}`;
    found.set(key, [...(found.get(key) ?? []), page.name]);
  };
  for (const [, block] of html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      JSON.parse(block);
      parsed += 1;
    } catch (error) {
      report('ERROR', `A JSON-LD block is not valid JSON (${error.message})`);
    }
  }
  const data = new WebAutoExtractor({ addLocation: true, embedSource: ['rdfa', 'microdata'] }).parse(html);
  const validator = new Validator(vocabulary);
  addRules(validator);
  for (const issue of await validator.validate(data)) {
    if (!knownFalsePositive(issue)) report(issue.severity, issue.issueMessage);
  }
}

let errors = 0;
let warnings = 0;
for (const [key, where] of [...found].sort()) {
  const [severity, message] = key.split('\t');
  if (severity === 'ERROR') errors += where.length;
  else warnings += where.length;
  const shown = [...new Set(where)].slice(0, 4).join(', ');
  console.log(`${severity} x${where.length}: ${message}\n    ${shown}${new Set(where).size > 4 ? ', ...' : ''}`);
}
console.log(`\nStructured data audit: ${pageCount} pages, ${parsed} JSON-LD blocks parsed, schema.org ${config.schemaOrgVersion}`);
console.log(`  ${errors} error(s), ${warnings} warning(s) (${config.maxWarnings} allowed), ${config.knownFalsePositives.length} known false positive(s) filtered`);
if (errors > 0 || warnings > config.maxWarnings) process.exit(1);
