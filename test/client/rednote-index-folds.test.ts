import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { REDNOTE_COLLECTIONS, type RedNoteSource } from '../../services/rednoteCatalog.ts';
import { indexRedNoteProgress } from '../../services/rednoteProgress.ts';
import { RedNoteIndex, toggledSourceFold } from '../../views/reading/RedNoteIndex.tsx';

// The account folds on the RedNote landing page are the visit's state, not the page's: the hosting view
// keeps the set (expandedMemory, the scroll memory's arrangement) while an episode or the vocabulary
// section is open over the page, and the page mounts again with the folds as they were left. These tests
// pin the toggle rule, the write-through round trip through the memory object, and the restored markup.
// (Scroll restoration itself rides on the pre-existing scrollMemory wiring; what it needs from this
// change is the page's height back, which is exactly the expanded folds asserted here.)

const renderIndex = (expandedMemory?: { current: ReadonlySet<RedNoteSource> }) => renderToStaticMarkup(createElement(RedNoteIndex, {
  progressIndex: indexRedNoteProgress([]),
  now: 0,
  onOpenCollection: () => {},
  onScroll: () => {},
  expandedMemory,
}));

/** A collection title with no HTML-special characters, so it can be matched against the markup verbatim. */
const plainTitle = (source: RedNoteSource): string => {
  const found = REDNOTE_COLLECTIONS.find(c => c.source === source && !/[&<>"']/.test(c.title));
  assert.ok(found, `a plainly titled ${source} collection exists`);
  return found.title;
};

test('a tap on a shut fold opens it, and on an open fold shuts it, without mutating the set it was given', () => {
  const shut: ReadonlySet<RedNoteSource> = new Set();
  const opened = toggledSourceFold(shut, 'betty');
  assert.deepEqual([...opened], ['betty']);
  assert.equal(shut.size, 0);
  const withTwo = toggledSourceFold(opened, 'live');
  assert.deepEqual([...withTwo].sort(), ['betty', 'live']);
  const shutAgain = toggledSourceFold(withTwo, 'betty');
  assert.deepEqual([...shutAgain], ['live']);
});

test('the folds a visit leaves in the memory are the folds it mounts with again', () => {
  // The round trip RedNoteView + RedNoteIndex make: a tap writes the next set into the memory, the page
  // unmounts (an episode opens), and the page's initializer mounts with a copy of what the memory holds.
  const memory: { current: ReadonlySet<RedNoteSource> } = { current: new Set() };
  memory.current = toggledSourceFold(memory.current, 'betty');
  memory.current = toggledSourceFold(memory.current, 'fulumi');
  const remounted = new Set(memory.current);
  assert.deepEqual([...remounted].sort(), ['betty', 'fulumi']);
  // And a fold shut before leaving stays shut.
  memory.current = toggledSourceFold(memory.current, 'betty');
  assert.deepEqual([...new Set(memory.current)], ['fulumi']);
});

test('a first visit starts with every fold shut and no episode tiles', () => {
  for (const html of [renderIndex(), renderIndex({ current: new Set() })]) {
    assert.equal(html.split('aria-expanded="true"').length - 1, 0);
    assert.equal(html.split('aria-expanded="false"').length - 1, 6);
    assert.ok(!html.includes(plainTitle('betty')));
    assert.ok(!html.includes(plainTitle('live')));
  }
});

test('mounting with folds in the memory restores them: the open account shows its episodes, the rest stay shut', () => {
  const html = renderIndex({ current: new Set(['betty']) });
  assert.equal(html.split('aria-expanded="true"').length - 1, 1);
  assert.equal(html.split('aria-expanded="false"').length - 1, 5);
  // The restored fold renders its episode tiles (the page's height, and with it the scroll memory's
  // landing spot); a shut account renders none.
  assert.ok(html.includes(plainTitle('betty')));
  assert.ok(!html.includes(plainTitle('live')));
});
