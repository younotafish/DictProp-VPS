import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SentenceAnalysis, SentenceData, StoredItem } from '../../types.ts';
import type { RedNoteCollection, RedNoteSentence } from '../../services/rednoteCatalog.ts';
import { createRedNoteProgressItem } from '../../services/rednoteProgress.ts';
import { createRedNoteFavoriteItem, redNoteFavoriteDraft } from '../../services/rednoteFavorites.ts';
import { catalogProgressKind } from '../../services/catalogProgressIdentity.ts';
import { isOwnSentence } from '../../services/learningLoop/standing.ts';
import { restoreItemBefore } from '../../services/undoRules.ts';
import {
  createRedNoteCollectionTombstone,
  indexRedNoteDeletions,
  isRedNoteDeletionRecord,
  planRedNoteCollectionDeletion,
  planRedNoteSentenceDeletion,
  visibleRedNoteCollections,
} from '../../services/rednoteDeletions.ts';
import { RedNoteSentenceRow } from '../../views/reading/RedNoteCollectionScreen.tsx';
import { useRedNoteLineDelete } from '../../views/reading/useRedNoteLineDelete.ts';

const analysis = { scene: 'A scene.' } as unknown as SentenceAnalysis;

const sentence = (collectionId: string, n: number): RedNoteSentence => ({
  id: `${collectionId}:${String(n).padStart(2, '0')}`,
  collectionId,
  collectionTitle: `Episode ${collectionId}`,
  source: 'betty',
  text: `Line ${n} of ${collectionId}.`,
  markedText: `Line ${n} of ${collectionId}.`,
  ipa: 'laɪn',
  focus: 'line',
  image: `rednote/${collectionId}/${n}.webp`,
  sourcePanels: [n],
  analysis,
  position: n,
});

const collection = (id: string, lines: number): RedNoteCollection => ({
  id,
  source: 'betty',
  title: `Episode ${id}`,
  eyebrow: 'Betty',
  description: '',
  level: 'B2',
  accent: 'rose',
  sourceUrl: 'https://www.rednote.com/discovery/item/x',
  sentences: Array.from({ length: lines }, (_, i) => sentence(id, i + 1)),
});

test('a line deletion with no record yet creates its record, flagged', () => {
  const plan = planRedNoteSentenceDeletion([], sentence('betty-001', 1), 100);
  assert.equal(plan.upserts.length, 1);
  assert.deepEqual(plan.deleteIds, []);
  const record = plan.upserts[0] as StoredItem;
  assert.equal(record.data.id, 'rednote-sentence:betty-001:01');
  assert.equal((record.data as SentenceData).catalogDeleted, true);
  assert.equal(record.isDeleted, undefined);
  // And the flag is what the index reads back.
  const deletions = indexRedNoteDeletions([record]);
  assert.deepEqual([...deletions.sentences], ['betty-001:01']);
  assert.equal(deletions.collections.size, 0);
});

test('a line deletion flags the learner’s own record in place, keeping its schedule', () => {
  const own = createRedNoteProgressItem(sentence('betty-001', 2), 50);
  own.srs = { ...own.srs, totalReviews: 3 };
  const plan = planRedNoteSentenceDeletion([own], sentence('betty-001', 2), 100);
  const record = plan.upserts[0] as StoredItem;
  assert.equal(record.data.id, own.data.id);
  assert.equal(record.srs.totalReviews, 3);
  assert.equal((record.data as SentenceData).catalogDeleted, true);
  // The input is not mutated.
  assert.equal((own.data as SentenceData).catalogDeleted, undefined);
});

test('a line deletion names its live favorite for the commit to delete with it', () => {
  const line = sentence('betty-001', 1);
  const favorite = createRedNoteFavoriteItem(redNoteFavoriteDraft(line), 60);
  const other = createRedNoteFavoriteItem(redNoteFavoriteDraft(sentence('betty-002', 1)), 60);
  const plan = planRedNoteSentenceDeletion([favorite, other], line, 100);
  assert.deepEqual(plan.deleteIds, [favorite.data.id]);
});

test('an episode tombstone files as a rednote record, never as the learner’s own sentence', () => {
  const tombstone = createRedNoteCollectionTombstone('betty-001', 100);
  assert.equal(tombstone.data.id, 'rednote-sentence:betty-001');
  const data = tombstone.data as SentenceData;
  assert.equal(data.catalogKind, 'rednote');
  assert.equal(data.catalogSentenceId, 'betty-001');
  assert.equal(data.catalogCollectionId, 'betty-001');
  assert.equal(data.catalogDeleted, true);
  assert.equal(catalogProgressKind(tombstone), 'rednote');
  assert.equal(isOwnSentence(tombstone), false);
  assert.equal(isRedNoteDeletionRecord(tombstone), true);
  const deletions = indexRedNoteDeletions([tombstone]);
  assert.deepEqual([...deletions.collections], ['betty-001']);
  assert.equal(deletions.sentences.size, 0);
});

test('an episode deletion names the tombstone and every live favorite of its lines, and no other’s', () => {
  const episode = collection('betty-001', 2);
  const favA = createRedNoteFavoriteItem(redNoteFavoriteDraft(episode.sentences[0] as RedNoteSentence), 60);
  const favB = createRedNoteFavoriteItem(redNoteFavoriteDraft(episode.sentences[1] as RedNoteSentence), 60);
  const favOther = createRedNoteFavoriteItem(redNoteFavoriteDraft(sentence('live-001', 1)), 60);
  const plan = planRedNoteCollectionDeletion([favA, favB, favOther], episode, 100);
  assert.equal(plan.upserts.length, 1);
  assert.equal((plan.upserts[0]?.data as SentenceData).catalogCollectionId, 'betty-001');
  assert.deepEqual(new Set(plan.deleteIds), new Set([favA.data.id, favB.data.id]));
});

test('the visible catalog drops deleted episodes and lines, and keeps the rest by identity', () => {
  const kept = collection('betty-001', 2);
  const cut = collection('betty-002', 2);
  const gone = collection('betty-003', 1);
  const items = [
    planRedNoteSentenceDeletion([], (cut.sentences[0] as RedNoteSentence), 100).upserts[0] as StoredItem,
    createRedNoteCollectionTombstone('betty-003', 100),
  ];
  const visible = visibleRedNoteCollections([kept, cut, gone], indexRedNoteDeletions(items));
  assert.deepEqual(visible.map(entry => entry.id), ['betty-001', 'betty-002']);
  assert.equal(visible[0], kept);
  assert.deepEqual(visible[1]?.sentences.map(line => line.id), ['betty-002:02']);
  // No deletions at all: the catalog passes through untouched.
  assert.equal(visibleRedNoteCollections([kept], indexRedNoteDeletions([]))[0], kept);
});

test('a deleted record hides nothing: an undone deletion’s trace is inert', () => {
  const tombstone = { ...createRedNoteCollectionTombstone('betty-001', 100), isDeleted: true };
  assert.equal(isRedNoteDeletionRecord(tombstone), false);
  assert.equal(indexRedNoteDeletions([tombstone]).collections.size, 0);
});

test('the undo restore puts a flagged record’s before-image back, field for field', () => {
  const own = createRedNoteProgressItem(sentence('betty-001', 1), 50);
  const flagged = planRedNoteSentenceDeletion([own], sentence('betty-001', 1), 100).upserts[0] as StoredItem;
  const restored = restoreItemBefore(flagged, own, 200);
  assert.equal((restored.data as SentenceData).catalogDeleted, undefined);
  assert.equal(restored.isDeleted, own.isDeleted);
  assert.equal(restored.updatedAt, own.updatedAt);
  // Its schedule is the live item's, untouched by the restore.
  assert.equal(restored.srs, flagged.srs);
});

test('the undo restore marks a created tombstone deleted, so the removal syncs', () => {
  const tombstone = createRedNoteCollectionTombstone('betty-001', 100);
  const restored = restoreItemBefore(tombstone, undefined, 200);
  assert.equal(restored.isDeleted, true);
  assert.equal(restored.updatedAt, 200);
  assert.equal(indexRedNoteDeletions([restored]).collections.size, 0);
});

test('the deletion state survives a JSON round trip, as sync carries it', () => {
  const record = planRedNoteSentenceDeletion([], sentence('betty-001', 1), 100).upserts[0] as StoredItem;
  const carried = JSON.parse(JSON.stringify(record)) as StoredItem;
  assert.deepEqual([...indexRedNoteDeletions([carried]).sentences], ['betty-001:01']);
});

/** Runs a hook once, in a server render, and hands back what it returned; refs and callbacks keep working after. */
function capture<T>(useHook: () => T): T {
  let result: T | undefined;
  const Probe = () => { result = useHook(); return null; };
  renderToStaticMarkup(createElement(Probe));
  return result as T;
}

interface RowElementProps {
  'aria-label'?: string;
  onClick?: (event: { detail: number; stopPropagation: () => void }) => void;
  children?: unknown;
}

/** A memoized row's elements, depth first: its inner function uses no hooks, so calling it returns them. */
function elements<P>(row: unknown, props: P): ReactElement<RowElementProps>[] {
  const out: ReactElement<RowElementProps>[] = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object' || !('props' in node)) return;
    out.push(node as ReactElement<RowElementProps>);
    walk((node as ReactElement<RowElementProps>).props.children);
  };
  walk((row as { type: (p: P) => ReactElement }).type(props));
  return out;
}

/** Clicks an element as a pointer does; returns whether the click was stopped from reaching the row's opener. */
const clickWith = (element: ReactElement<RowElementProps>, detail: number) => {
  let stopped = false;
  element.props.onClick!({ detail, stopPropagation: () => { stopped = true; } });
  return stopped;
};

test('a touch double tap across two rows’ Delete buttons deletes one line, and its undo offer stays open', () => {
  // The commits a press makes, as the view makes them: one plan per press, and one undo offer at a time —
  // a second commit would close the first line's offer and send its deletion on for good (useUndoOffer).
  // The stand-in keeps that one-offer rule, nothing more.
  const commits: string[] = [];
  let openOffer: string | null = null;
  const commitDelete = (line: RedNoteSentence) => {
    const plan = planRedNoteSentenceDeletion([], line, 100);
    commits.push(...plan.upserts.map(item => item.data.id));
    openOffer = line.id;
  };
  const deleteLine = capture(() => useRedNoteLineDelete(commitDelete));

  const episode = collection('betty-001', 2);
  const pressRowDelete = (line: RedNoteSentence) => {
    const row = elements(RedNoteSentenceRow, {
      sentence: line, saved: false, favorite: false, state: 'unreviewed' as const, masteryPercent: 0,
      onOpen: () => {}, onMarkReviewed: () => {}, onToggleFavorite: () => {}, onDelete: deleteLine,
      onPlaybackStart: () => {},
    });
    const button = row.find(element => element.props['aria-label'] === 'Delete this sentence');
    assert.ok(button, 'the row offers its Delete');
    // A touch tap's synthesized click reports detail 1, like a first tap; a mouse double click's second
    // click reports 2 and the row's own check stops it, so only detail 1 reaches the list's guard.
    assert.equal(clickWith(button, 1), true, 'the press stays in the row: it does not open the lesson');
  };

  pressRowDelete(episode.sentences[0] as RedNoteSentence);
  // The double tap's second tap, on the line that slid into the deleted one's place.
  pressRowDelete(episode.sentences[1] as RedNoteSentence);

  assert.deepEqual(commits, ['rednote-sentence:betty-001:01'], 'only the first line is deleted');
  assert.equal(openOffer, 'betty-001:01', 'the first deletion’s undo offer is still the open one');
});
