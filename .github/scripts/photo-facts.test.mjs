// The camera and settings a viewer shows for a photograph. Run: node --test .github/scripts/photo-facts.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCamera } from '../../src/utils/photoFacts.ts';
import { composeStory } from '../../src/utils/galleryRecords.ts';

test('a repeated maker and the company suffix are dropped', () => {
  assert.equal(formatCamera('ACME CORPORATION ACME X100'), 'Acme X100');
});

test('a maker written in capitals is written as a name, the model is kept', () => {
  assert.equal(formatCamera('ORBIT OB-200'), 'Orbit OB-200');
});

test('a camera already written as a name is kept', () => {
  assert.equal(formatCamera('Orbit Phone 5 Max'), 'Orbit Phone 5 Max');
  assert.equal(formatCamera('Orbit Phone'), 'Orbit Phone');
});

test('a missing or empty camera gives an empty string', () => {
  assert.equal(formatCamera(undefined), '');
  assert.equal(formatCamera('  '), '');
});

const photos = new Map([
  ['with-facts', { id: 'with-facts', file: '/gallery/stories/s/with-facts.jpg', alt: 'A bird.', camera: 'ORBIT OB-200', settings: 'f/4,1/250s,ISO 400,50mm' }],
  ['no-facts', { id: 'no-facts', file: '/gallery/stories/s/no-facts.jpg', alt: 'A tree.' }],
]);
const story = (sections) => ({ title: 't', description: 'd', cover: 'with-facts', date: '2026-01-01', path: '/gallery/stories/s/', prologue: 'p', sections, epilogue: { reflection: 'r' } });
const compose = (sections) => composeStory(photos, '/gallery/stories/s/story.json', story(sections));

test('a story frame takes the camera and settings from the photograph record', () => {
  const [section] = compose([{ type: 'full-bleed', photo: 'with-facts', caption: 'Perched.' }]).sections;
  assert.equal(section.camera, 'ORBIT OB-200');
  assert.equal(section.settings, 'f/4,1/250s,ISO 400,50mm');
  assert.equal(section.caption, 'Perched.');
});

test('a frame in a row takes them too', () => {
  const [section] = compose([{ type: 'diptych', images: [{ photo: 'with-facts' }, { photo: 'no-facts' }] }]).sections;
  assert.equal(section.images[0].camera, 'ORBIT OB-200');
  assert.equal('camera' in section.images[1], false);
  assert.equal('settings' in section.images[1], false);
});

test('a photograph with no facts leaves them out', () => {
  const [section] = compose([{ type: 'full-bleed', photo: 'no-facts' }]).sections;
  assert.equal('camera' in section, false);
  assert.equal('settings' in section, false);
});

test('camera, lens, settings and location typed in a story are dropped', () => {
  const sections = compose([
    { type: 'full-bleed', photo: 'no-facts', camera: 'TYPED', lens: 'TYPED', settings: 'TYPED', location: 'TYPED' },
    { type: 'diptych', images: [{ photo: 'no-facts', camera: 'TYPED', location: 'TYPED' }] },
    { type: 'text', content: 'Words.', camera: 'TYPED' },
  ]).sections;
  for (const section of [sections[0], sections[1].images[0], sections[2]]) {
    for (const key of ['camera', 'lens', 'settings', 'location']) assert.equal(key in section, false, `${key} kept`);
  }
});

test('a block keeps its time and place', () => {
  const [block] = compose([{ type: 'block', title: 'I · Dawn', time: '05:45', place: 'The lake' }]).sections;
  assert.equal(block.time, '05:45');
  assert.equal(block.place, 'The lake');
});
