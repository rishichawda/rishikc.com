import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { groupByStatus, pageNeighbours, unresolvedPages } from '../../src/utils/projectBench.ts';

const project = (name, status, featured = false, page) => ({ name, status, featured, ...(page ? { page } : {}) });

test('active projects come before inactive ones, featured first in each group', () => {
  const list = [project('a', 'inactive'), project('b', 'active'), project('c', 'inactive', true), project('d', 'active', true)];
  const { active, inactive } = groupByStatus(list);
  assert.deepEqual(active.map((p) => p.name), ['d', 'b']);
  assert.deepEqual(inactive.map((p) => p.name), ['c', 'a']);
});

test('the order inside a group follows the file when featured is equal', () => {
  const { active } = groupByStatus([project('x', 'active'), project('y', 'active'), project('z', 'active')]);
  assert.deepEqual(active.map((p) => p.name), ['x', 'y', 'z']);
});

test('a project whose page does not exist is reported', () => {
  const list = [project('a', 'active', true, 'a-page'), project('b', 'active', false, 'missing'), project('c', 'active')];
  assert.deepEqual(unresolvedPages(list, ['a-page']), ['b']);
});

test('neighbours follow Bench order across the groups and skip projects without a page', () => {
  const list = [project('i', 'inactive', false, 'i'), project('a', 'active', false, 'a'), project('n', 'active'), project('b', 'active', true, 'b')];
  assert.equal(pageNeighbours(list, 'b').previous, undefined);
  assert.equal(pageNeighbours(list, 'b').next.page, 'a');
  assert.equal(pageNeighbours(list, 'a').previous.page, 'b');
  assert.equal(pageNeighbours(list, 'a').next.page, 'i');
  assert.equal(pageNeighbours(list, 'i').next, undefined);
});

test('the real project data: every project has a status and every page resolves to a page file', () => {
  const { data } = JSON.parse(readFileSync('content/projects/projects.json', 'utf8'));
  const ids = readdirSync('content/projects/pages').filter((file) => file.endsWith('.json')).map((file) => file.slice(0, -5));
  for (const entry of data) assert.ok(['active', 'inactive'].includes(entry.status), `${entry.name} has no status`);
  assert.deepEqual(unresolvedPages(data, ids), []);
  for (const id of ids) assert.ok(data.some((entry) => entry.page === id), `page file ${id} is not linked from any project`);
});
