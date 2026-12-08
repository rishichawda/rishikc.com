import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { buildSoftwareSourceCode, softwareId, spdxLicenseUrl } from '../../src/utils/projectLd.ts';

const author = { '@type': 'Person', '@id': 'https://rishikc.com/#person' };
const base = { name: 'demo', description: 'A demo.', url: 'https://example.com/demo/', codeRepository: 'https://github.com/x/demo', author };

test('the entity carries the type, the repository and the author', () => {
  const entity = buildSoftwareSourceCode(base);
  assert.equal(entity['@type'], 'SoftwareSourceCode');
  assert.equal(entity.codeRepository, base.codeRepository);
  assert.deepEqual(entity.author, author);
});

test('empty values are left out instead of written as blanks', () => {
  const entity = buildSoftwareSourceCode({ ...base, keywords: [], npm: '', version: undefined, license: '' });
  for (const key of ['keywords', 'sameAs', 'version', 'license', '@id', 'isPartOf', 'mainEntityOfPage']) assert.equal(key in entity, false, key);
});

test('a licence id becomes an SPDX URL', () => {
  assert.equal(spdxLicenseUrl('Apache-2.0'), 'https://spdx.org/licenses/Apache-2.0.html');
  assert.equal(buildSoftwareSourceCode({ ...base, license: 'MIT' }).license, 'https://spdx.org/licenses/MIT.html');
});

test('the page and the list build the same @id from the same page URL', () => {
  const pageUrl = 'https://rishikc.com/projects/sensei/';
  const fromPage = buildSoftwareSourceCode({ ...base, id: softwareId(pageUrl), url: pageUrl, version: '1.0.7' });
  const fromList = buildSoftwareSourceCode({ ...base, id: softwareId(pageUrl), url: pageUrl });
  assert.equal(fromPage['@id'], 'https://rishikc.com/projects/sensei/#software');
  assert.equal(fromPage['@id'], fromList['@id']);
});

test('the page links to its list and to itself by @id', () => {
  const entity = buildSoftwareSourceCode({ ...base, isPartOf: 'https://rishikc.com/projects/', mainEntityOfPage: base.url });
  assert.deepEqual(entity.isPartOf, { '@type': 'CollectionPage', '@id': 'https://rishikc.com/projects/', url: 'https://rishikc.com/projects/' });
  assert.deepEqual(entity.mainEntityOfPage, { '@id': base.url });
});

test('the real page data: every page has software facts that agree with its Version and Licence rows', () => {
  const dir = 'content/projects/pages';
  const files = readdirSync(dir).filter((file) => file.endsWith('.json'));
  assert.ok(files.length > 0);
  for (const file of files) {
    const page = JSON.parse(readFileSync(`${dir}/${file}`, 'utf8'));
    assert.match(page.software?.license ?? '', /^[A-Za-z0-9.+-]+$/, `${file}: software.license is not an SPDX id`);
    assert.ok(page.software?.version, `${file}: software.version is missing`);
    const fact = (label) => page.facts.find((entry) => entry.label === label)?.value;
    if (fact('Licence')) assert.equal(fact('Licence'), page.software.license, `${file}: Licence row and software.license differ`);
    if (fact('Version')) assert.ok(fact('Version').startsWith(page.software.version), `${file}: Version row does not start with software.version`);
  }
});

test('the real page data: dateModified is a real date that the Version row names, and the sitemap uses it', async () => {
  const { lastModified } = await import('../../src/utils/lastmod.ts');
  const dates = lastModified();
  const dir = 'content/projects/pages';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let newest = 0;
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.json'))) {
    const page = JSON.parse(readFileSync(`${dir}/${file}`, 'utf8'));
    const day = new Date(`${page.dateModified}T00:00:00Z`);
    assert.ok(!Number.isNaN(day.getTime()) && day.toISOString().startsWith(page.dateModified), `${file}: dateModified is not a real date`);
    const written = `${day.getUTCDate()} ${months[day.getUTCMonth()]} ${day.getUTCFullYear()}`;
    const version = page.facts.find((entry) => entry.label === 'Version')?.value ?? '';
    assert.ok(version.includes(written), `${file}: the Version row "${version}" does not name ${written}`);
    assert.equal(dates.get(`/projects/${file.slice(0, -5)}/`), day.toISOString(), `${file}: the sitemap date is not dateModified`);
    newest = Math.max(newest, day.getTime());
  }
  assert.equal(dates.get('/projects/'), new Date(newest).toISOString(), '/projects/ is not as fresh as its newest page');
});
