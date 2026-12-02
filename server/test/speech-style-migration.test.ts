import assert from 'node:assert/strict';
import test from 'node:test';
import type { StoredItemRecord } from '../src/db.js';
import { srs } from './support/fixtures.js';

const {
  db, getItemById, getItemsAfterRevision, migrateClearSpeechStyleToNatural, NATURAL_SPEECH_STYLE_MIGRATION,
  softDeleteItem, upsertItem,
} = await import('../src/db.js');

const USER = 'speech-style-user';
const OTHER = 'speech-style-other';
const sentence = (id: string, style: string | undefined, extra: Record<string, unknown> = {}) => ({
  type: 'sentence',
  data: { id, text: `Sentence ${id}.`, sourceWord: 'word', ...(style ? { preferredSpeechStyle: style } : {}) },
  srs: srs(id, 'sentence'),
  savedAt: 1,
  updatedAt: 1_000,
  ...extra,
});
const stored = (id: string, user = USER) => getItemById(id, user, false) as StoredItemRecord & { serverRevision: number };
const styleOf = (id: string, user = USER) => stored(id, user).data.preferredSpeechStyle;
const marker = () => db.prepare(`SELECT value FROM sync_meta WHERE key = ?`).pluck().get(NATURAL_SPEECH_STYLE_MIGRATION);

test('the first start moves every live Clear sentence to Natural, with a new revision; a second start changes nothing', () => {
  upsertItem(sentence('clear-1', 'clear'), USER);
  upsertItem(sentence('clear-archived', 'clear', { isArchived: true }), USER);
  upsertItem(sentence('clear-other-user', 'clear'), OTHER);
  upsertItem(sentence('casual-1', 'casual'), USER);
  upsertItem(sentence('unset-1', undefined), USER);
  upsertItem(sentence('clear-deleted', 'clear'), USER);
  softDeleteItem('clear-deleted', USER);
  const before = new Map(['clear-1', 'clear-archived', 'casual-1', 'unset-1', 'clear-deleted']
    .map(id => [id, stored(id)]));
  const head = getItemsAfterRevision({ revision: 0, id: '' }, 1, USER).headRevision;
  assert.equal(marker(), undefined);

  const first = migrateClearSpeechStyleToNatural(5_000);
  assert.deepEqual(first, { ran: true, migrated: 3 });
  assert.equal(marker(), 5_000);

  assert.equal(styleOf('clear-1'), 'natural');
  assert.equal(styleOf('clear-archived'), 'natural');
  assert.equal(stored('clear-archived').isArchived, true, 'archiving is kept');
  assert.equal(styleOf('clear-other-user', OTHER), 'natural');
  assert.equal(styleOf('casual-1'), 'casual');
  assert.equal(styleOf('unset-1'), undefined);
  assert.equal(styleOf('clear-deleted'), 'clear', 'a tombstone is left as it was deleted');

  // A moved sentence takes a new revision and a newer updatedAt, so every device pulls it in its next delta.
  const moved = stored('clear-1');
  assert.ok(moved.serverRevision > head);
  assert.ok((moved.updatedAt ?? 0) > (before.get('clear-1')!.updatedAt ?? 0));
  assert.deepEqual(moved.srs, before.get('clear-1')!.srs, 'the schedule is untouched');
  const delta = getItemsAfterRevision({ revision: head, id: '' }, 100, USER).items
    .filter(item => (item.serverRevision ?? 0) > head).map(item => item.data.id).sort();
  assert.deepEqual(delta, ['clear-1', 'clear-archived']);
  for (const id of ['casual-1', 'unset-1', 'clear-deleted']) {
    assert.equal(stored(id).serverRevision, before.get(id)!.serverRevision, `${id} keeps its revision`);
  }

  // An older copy a device still holds is stale: it can't bring Clear back.
  upsertItem({ ...sentence('clear-1', 'clear'), serverRevision: before.get('clear-1')!.serverRevision }, USER);
  assert.equal(styleOf('clear-1'), 'natural');

  // After the move, Clear chosen on a device sticks: a second start reads the marker and writes nothing.
  upsertItem({ ...sentence('clear-1', 'clear'), serverRevision: stored('clear-1').serverRevision, updatedAt: 9_000 }, USER);
  assert.equal(styleOf('clear-1'), 'clear');
  const headAfter = getItemsAfterRevision({ revision: 0, id: '' }, 1, USER).headRevision;
  assert.deepEqual(migrateClearSpeechStyleToNatural(10_000), { ran: false, migrated: 0 });
  assert.equal(styleOf('clear-1'), 'clear');
  assert.equal(getItemsAfterRevision({ revision: 0, id: '' }, 1, USER).headRevision, headAfter);
  assert.equal(marker(), 5_000);
});

test('the move is all or nothing: a failure part way leaves no sentence moved and no marker, so the next start redoes it', () => {
  db.prepare(`DELETE FROM sync_meta WHERE key = ?`).run(NATURAL_SPEECH_STYLE_MIGRATION);
  upsertItem(sentence('crash-1', 'clear'), USER);
  upsertItem(sentence('crash-2', 'clear'), USER);
  // A row whose schedule isn't JSON makes the write throw once the move is under way.
  db.prepare(`INSERT INTO items (id, type, data, srs, saved_at, updated_at, user_id, revision)
    VALUES ('crash-bad', 'sentence', ?, 'not json', 1, 1, ?, 1)`)
    .run(JSON.stringify({ id: 'crash-bad', text: 'Bad.', sourceWord: 'w', preferredSpeechStyle: 'clear' }), USER);

  assert.throws(() => migrateClearSpeechStyleToNatural(20_000));
  assert.equal(marker(), undefined);
  assert.equal(styleOf('crash-1'), 'clear');
  assert.equal(styleOf('crash-2'), 'clear');

  db.prepare(`DELETE FROM items WHERE id = 'crash-bad'`).run();
  const result = migrateClearSpeechStyleToNatural(21_000);
  assert.equal(result.ran, true);
  assert.equal(styleOf('crash-1'), 'natural');
  assert.equal(styleOf('crash-2'), 'natural');
  assert.equal(marker(), 21_000);
});
