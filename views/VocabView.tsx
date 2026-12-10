import React, { useCallback, useMemo, useRef, useState } from 'react';
import type { ReviewRating, StoredItem } from '../types';
import { VOCAB_THEMES, type VocabTheme, type VocabWord } from '../services/vocabCatalog';
import { createVocabProgressItem, indexVocabProgress } from '../services/vocabProgress';
import { indexVocabExampleFavorites, indexVocabFavorites } from '../services/vocabFavorites';
import { catalogProgressItemId } from '../services/catalogProgressIdentity';
import { useNow } from '../hooks/useNow';
import { VocabIndex } from './reading/VocabIndex';
import { VocabThemeScreen } from './reading/VocabThemeScreen';
import { VocabWordReviewView } from './reading/VocabWordReviewView';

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
  onScroll: (event: React.UIEvent<HTMLElement>) => void;
  /** Back to the RedNote index, whose entry card opened this section. */
  onClose: () => void;
}

interface VocabReview {
  theme: VocabTheme;
  words: readonly VocabWord[];
  index: number;
}

/**
 * The themed-vocabulary section: its themes' landing page, the theme opened from it, and the word card over
 * the theme. It lives behind the RedNote index's entry card rather than in a tab of its own — the bottom bar's
 * six tabs already fill a phone's width (see RedNoteIndex) — and it is lazy-loaded with the first tap on that
 * card, catalog and all.
 */
export const VocabView: React.FC<VocabViewProps> = ({
  progressItems, favoriteItems, onToggleVocabFavorite, onToggleVocabExampleFavorite, onUpdateSRS, onScroll, onClose,
}) => {
  const [selectedThemeId, setSelectedThemeId] = useState<string | null>(null);
  const [review, setReview] = useState<VocabReview | null>(null);

  const selectedTheme = VOCAB_THEMES.find(theme => theme.id === selectedThemeId) ?? null;
  const now = useNow(selectedThemeId);
  const progressIndex = useMemo(() => indexVocabProgress(progressItems), [progressItems]);
  // The favorites live in the Notebook (they are ordinary vocab cards), indexed by their catalog word.
  const favorites = useMemo(() => indexVocabFavorites(favoriteItems), [favoriteItems]);
  const favoriteIds = useMemo(() => new Set(favorites.keys()), [favorites]);
  // The example favorites live in the Sentences tab (they are ordinary saved sentences), among the same
  // sentence items the progress index reads, indexed by their catalog word the same way.
  const exampleFavorites = useMemo(() => indexVocabExampleFavorites(progressItems), [progressItems]);
  const exampleFavoriteIds = useMemo(() => new Set(exampleFavorites.keys()), [exampleFavorites]);
  // Back from a theme finds the landing page scrolled where it was left.
  const landingScroll = useRef(0);

  const rateWord = useCallback((word: VocabWord, rating: ReviewRating) => {
    void onUpdateSRS(catalogProgressItemId('vocab', word.id), rating, { seedItem: createVocabProgressItem(word) });
  }, [onUpdateSRS]);

  const toggleThemeFavorite = useCallback((word: VocabWord) => {
    if (selectedTheme) onToggleVocabFavorite(selectedTheme, word);
  }, [onToggleVocabFavorite, selectedTheme]);

  return (
    <>
      {!selectedTheme ? (
        <VocabIndex
          progressIndex={progressIndex}
          now={now}
          onClose={onClose}
          onOpenTheme={setSelectedThemeId}
          onScroll={onScroll}
          scrollMemory={landingScroll}
        />
      ) : (
        <VocabThemeScreen
          key={selectedTheme.id}
          theme={selectedTheme}
          progressIndex={progressIndex}
          favorites={favorites}
          onClose={() => setSelectedThemeId(null)}
          onOpenReview={(words, index) => setReview({ theme: selectedTheme, words, index })}
          onToggleVocabFavorite={toggleThemeFavorite}
          onUpdateSRS={onUpdateSRS}
          onScroll={onScroll}
        />
      )}
      {review && (
        <VocabWordReviewView
          theme={review.theme}
          words={review.words}
          initialIndex={review.index}
          progressIndex={progressIndex}
          favoriteIds={favoriteIds}
          onToggleFavorite={word => onToggleVocabFavorite(review.theme, word)}
          exampleFavoriteIds={exampleFavoriteIds}
          onToggleExampleFavorite={word => onToggleVocabExampleFavorite(review.theme, word)}
          onRate={rateWord}
          onClose={() => setReview(null)}
        />
      )}
    </>
  );
};
