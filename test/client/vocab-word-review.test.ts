import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VOCAB_THEMES } from '../../services/vocabCatalog.ts';
import { indexVocabProgress } from '../../services/vocabProgress.ts';
import { VocabWordReviewView } from '../../views/reading/VocabWordReviewView.tsx';

const theme = VOCAB_THEMES.find(t => t.id === 'pasta-shapes')!;
const penneIndex = theme.words.findIndex(w => w.word === 'penne');

const render = (initialIndex: number, exampleFavoriteIds: ReadonlySet<string> = new Set()) => renderToStaticMarkup(createElement(VocabWordReviewView, {
  theme,
  words: theme.words,
  initialIndex,
  progressIndex: indexVocabProgress([]),
  favoriteIds: new Set<string>(),
  onToggleFavorite: () => {},
  exampleFavoriteIds,
  onToggleExampleFavorite: () => {},
  onRate: () => {},
  onClose: () => {},
}));

test('the word card\'s front offers the word\'s own pronounce button, in the system voice\'s place', () => {
  const html = render(penneIndex);
  // The front is everything before the (hidden, mounted) analysis page.
  const front = html.split('<div class="hidden"')[0];
  assert.match(front, /aria-label="Pronounce penne"/);
  // The sentence speaker (the neural voice, for sentences) is not what says the word on the front; it
  // stays where it belongs, on the analysis page's example rows.
  assert.doesNotMatch(front, /Listen to this sentence/);
});

test('the footer teaches the aligned gestures: band taps for the examples, a left swipe for the word, vertical swipes to move', () => {
  const html = render(penneIndex);
  assert.match(html, /tap the top half for the examples/);
  assert.match(html, /←: hear it/);
  assert.match(html, /swipe ↑ ↓: next word/);
  assert.match(html, /Double-tap: Got it/);
  // The old teaching — a left swipe opens the analysis — is gone; the analysis keeps its button.
  assert.doesNotMatch(html, /for its analysis/);
  assert.match(html, /Word analysis/);
});

test('the front keeps its favorite entry and its place in the run', () => {
  const html = render(penneIndex);
  assert.match(html, /aria-label="Favorite this word"/);
  assert.match(html, new RegExp(`${penneIndex + 1} / ${theme.words.length}`));
});

test('the back\'s first example carries the favorite toggle into Sentences, and no other example does', () => {
  const html = render(penneIndex);
  // The back is the analysis page after the front.
  const back = html.split('<div class="hidden"')[1] ?? html;
  assert.match(back, /aria-label="Favorite the first example"/);
  assert.match(back, /aria-pressed="false"/);
  // One toggle on the whole card: the second example never gets one.
  assert.equal(html.split('Favorite the first example').length - 1, 1);
  assert.doesNotMatch(html, /Favorite the second example/);
});

test('a favorited first example shows its toggle pressed, as the way back out', () => {
  const penne = theme.words[penneIndex];
  const html = render(penneIndex, new Set([penne.id]));
  assert.match(html, /aria-label="Remove the first example from favorites"/);
  assert.doesNotMatch(html, /aria-label="Favorite the first example"/);
});
