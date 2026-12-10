import React, { useCallback, useMemo, useRef, useState } from 'react';
import type { ItemChangeRequest, ReviewRating, StoredItem } from '../types';
import { VOCAB_THEMES, type VocabTheme, type VocabWord } from '../services/vocabCatalog';
import { createVocabProgressItem, indexVocabProgress } from '../services/vocabProgress';
import { indexVocabExampleFavorites, indexVocabFavorites } from '../services/vocabFavorites';
import { indexVocabDeletions, planVocabThemeDeletion, planVocabWordDeletion, visibleVocabThemes } from '../services/vocabDeletions';
import { catalogProgressItemId } from '../services/catalogProgressIdentity';
import { summarizeCatalogProgress } from '../services/catalogProgress';
import { collectionActivity, lastActiveCollection, resumeLine } from '../services/catalogPlace';
import { useNow } from '../hooks/useNow';
import { VocabIndex } from './reading/VocabIndex';
import { VocabThemeScreen } from './reading/VocabThemeScreen';
import { VocabWordReviewView } from './reading/VocabWordReviewView';
import { ContinueCard } from './reading/catalogListParts';
import { useCatalogVisits } from './reading/useCatalogVisits';

interface VocabViewProps {
  /** Every sentence item of the library; the vocab index picks its own kind out of them, as the catalog tabs do. */
  progressItems: StoredItem[];
  /** Every word and phrase item of the library; the favorites index picks the learner's vocab favorites out of them. */
  favoriteItems: StoredItem[];
  /** Favorites a word into the Notebook, or takes its favorite away (App's handler). */
  onToggleVocabFavorite: (theme: VocabTheme, word: VocabWord) => void;
  /** Favorites a word's first example into the Sentences tab, or takes that favorite away (App's handler). */
  onToggleVocabExampleFavorite: (theme: VocabTheme, word: VocabWord) => void;
  onUpdateSRS: (itemId: string, rating?: ReviewRating, context?: { seedItem?: StoredItem }) => Promise<boolean>;
  /** Commits a set of item changes as one undoable act (App's generic committer): the learner's deletions. */
  onCommitItemChanges: (request: ItemChangeRequest) => void;
  onScroll: (event: React.UIEvent<HTMLElement>) => void;
  /** Back to the RedNote index, whose entry card opened this section. */
  onClose: () => void;
}

interface VocabReview {
  themeId: string;
  words: readonly VocabWord[];
  index: number;
}

/**
 * The themed-vocabulary section: its themes' landing page, the theme opened from it, and the word card over
 * the theme. It lives behind the RedNote index's entry card rather than in a tab of its own — the bottom bar's
 * six tabs already fill a phone's width (see RedNoteIndex) — and it is lazy-loaded with the first tap on that
 * card, catalog and all. The learner's deletions (services/vocabDeletions) are taken out of the catalog here,
 * once, for every screen under it.
 */
export const VocabView: React.FC<VocabViewProps> = ({
  progressItems, favoriteItems, onToggleVocabFavorite, onToggleVocabExampleFavorite, onUpdateSRS, onCommitItemChanges,
  onScroll, onClose,
}) => {
  const [selectedThemeId, setSelectedThemeId] = useState<string | null>(null);
  const [review, setReview] = useState<VocabReview | null>(null);

  const themes = useMemo(() => visibleVocabThemes(VOCAB_THEMES, indexVocabDeletions(progressItems)), [progressItems]);
  const selectedTheme = themes.find(theme => theme.id === selectedThemeId) ?? null;
  const now = useNow(selectedThemeId);
  const progressIndex = useMemo(() => indexVocabProgress(progressItems), [progressItems]);
  // The favorites live in the Notebook (they are ordinary vocab cards), indexed by their catalog word.
  const favorites = useMemo(() => indexVocabFavorites(favoriteItems), [favoriteItems]);
  const favoriteIds = useMemo(() => new Set(favorites.keys()), [favorites]);
  // The example favorites live in the Sentences tab (they are ordinary saved sentences), among the same
  // sentence items the progress index reads, indexed by their catalog word the same way.
  const exampleFavorites = useMemo(() => indexVocabExampleFavorites(progressItems), [progressItems]);
  const exampleFavoriteIds = useMemo(() => new Set(exampleFavorites.keys()), [exampleFavorites]);
  // Where the learner left off (services/catalogPlace): this device's visits, and every word's last review.
  const visits = useCatalogVisits('vocab');
  const last = useMemo(
    () => lastActiveCollection(themes.map(theme => ({ id: theme.id, lines: theme.words, theme })), visits, progressIndex),
    [themes, visits, progressIndex],
  );
  // Back from a theme finds the landing page scrolled where it was left.
  const landingScroll = useRef(0);

  const rateWord = useCallback((word: VocabWord, rating: ReviewRating) => {
    void onUpdateSRS(catalogProgressItemId('vocab', word.id), rating, { seedItem: createVocabProgressItem(word) });
  }, [onUpdateSRS]);

  const themeOf = useCallback((themeId: string) => VOCAB_THEMES.find(theme => theme.id === themeId), []);
  const toggleFavorite = useCallback((word: VocabWord) => {
    const theme = themeOf(word.themeId);
    if (theme) onToggleVocabFavorite(theme, word);
  }, [onToggleVocabFavorite, themeOf]);
  const toggleExampleFavorite = useCallback((word: VocabWord) => {
    const theme = themeOf(word.themeId);
    if (theme) onToggleVocabExampleFavorite(theme, word);
  }, [onToggleVocabExampleFavorite, themeOf]);

  // A word deleted from the list or from its card: its record flagged (its favorites stay), as one
  // undoable act. An open card run loses the word; the card keeps its index, so it shows the word that took
  // the deleted one's place.
  const deleteWord = useCallback((word: VocabWord) => {
    onCommitItemChanges({ ...planVocabWordDeletion(progressItems, word), message: `Deleted “${word.word}”` });
    setReview(current => {
      if (!current) return current;
      const at = current.words.findIndex(entry => entry.id === word.id);
      if (at < 0) return current;
      const words = current.words.filter(entry => entry.id !== word.id);
      if (words.length === 0) return null;
      return { ...current, words, index: Math.min(at, words.length - 1) };
    });
  }, [onCommitItemChanges, progressItems]);
  const deleteTheme = useCallback((theme: VocabTheme) => {
    onCommitItemChanges({ ...planVocabThemeDeletion(progressItems, theme), message: `Deleted “${theme.title}”` });
    setSelectedThemeId(null);
  }, [onCommitItemChanges, progressItems]);

  // Resume a theme: its card run over every word in catalog order, opened at the word to pick up at.
  const resumeTheme = (theme: VocabTheme) => {
    const lines = { id: theme.id, lines: theme.words };
    const at = resumeLine(lines, collectionActivity(lines, visits[theme.id], progressIndex), progressIndex, Date.now());
    setReview({ themeId: theme.id, words: theme.words, index: at?.index ?? 0 });
  };

  const reviewTheme = review ? themeOf(review.themeId) : undefined;
  let continueSlot: React.ReactNode = null;
  if (last) {
    const lastTheme = last.collection.theme;
    const summary = summarizeCatalogProgress(lastTheme.words, progressIndex, now);
    const at = resumeLine(last.collection, last.activity, progressIndex, now);
    continueSlot = (
      <ContinueCard
        eyebrow="Continue"
        title={lastTheme.title}
        subtitle={`${lastTheme.theme} · ${lastTheme.themeEn}`}
        image={(at?.line ?? lastTheme.words[0])?.image}
        summary={summary}
        lastActiveAt={last.activity.at}
        now={now}
        resumePosition={at?.line.position ?? null}
        resumeLabel={summary.toReview > 0 ? 'Resume' : 'Practice'}
        onOpen={() => setSelectedThemeId(lastTheme.id)}
        onResume={() => resumeTheme(lastTheme)}
      />
    );
  }

  return (
    <>
      {!selectedTheme ? (
        <VocabIndex
          themes={themes}
          progressIndex={progressIndex}
          now={now}
          onClose={onClose}
          onOpenTheme={setSelectedThemeId}
          onScroll={onScroll}
          scrollMemory={landingScroll}
          visits={visits}
          lastThemeId={last?.collection.id ?? null}
          continueSlot={continueSlot}
        />
      ) : (
        <VocabThemeScreen
          key={selectedTheme.id}
          theme={selectedTheme}
          progressIndex={progressIndex}
          favorites={favorites}
          visit={visits[selectedTheme.id]}
          onClose={() => setSelectedThemeId(null)}
          onOpenReview={(words, index) => setReview({ themeId: selectedTheme.id, words, index })}
          onToggleVocabFavorite={toggleFavorite}
          onDeleteWord={deleteWord}
          onDeleteTheme={() => deleteTheme(selectedTheme)}
          onUpdateSRS={onUpdateSRS}
          onScroll={onScroll}
        />
      )}
      {review && reviewTheme && (
        <VocabWordReviewView
          theme={reviewTheme}
          words={review.words}
          initialIndex={review.index}
          progressIndex={progressIndex}
          favoriteIds={favoriteIds}
          onToggleFavorite={toggleFavorite}
          exampleFavoriteIds={exampleFavoriteIds}
          onToggleExampleFavorite={toggleExampleFavorite}
          onRate={rateWord}
          onDelete={deleteWord}
          onClose={() => setReview(null)}
        />
      )}
    </>
  );
};
