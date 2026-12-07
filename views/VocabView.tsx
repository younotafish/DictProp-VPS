import React, { useCallback, useMemo, useRef, useState } from 'react';
import type { ReviewRating, StoredItem } from '../types';
import { VOCAB_THEMES, type VocabTheme, type VocabWord } from '../services/vocabCatalog';
import { createVocabProgressItem, indexVocabProgress } from '../services/vocabProgress';
import { catalogProgressItemId } from '../services/catalogProgressIdentity';
import { useNow } from '../hooks/useNow';
import { VocabIndex } from './reading/VocabIndex';
import { VocabThemeScreen } from './reading/VocabThemeScreen';
import { VocabWordReviewView } from './reading/VocabWordReviewView';

interface VocabViewProps {
  /** Every sentence item of the library; the vocab index picks its own kind out of them, as the catalog tabs do. */
  progressItems: StoredItem[];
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
export const VocabView: React.FC<VocabViewProps> = ({ progressItems, onUpdateSRS, onScroll, onClose }) => {
  const [selectedThemeId, setSelectedThemeId] = useState<string | null>(null);
  const [review, setReview] = useState<VocabReview | null>(null);

  const selectedTheme = VOCAB_THEMES.find(theme => theme.id === selectedThemeId) ?? null;
  const now = useNow(selectedThemeId);
  const progressIndex = useMemo(() => indexVocabProgress(progressItems), [progressItems]);
  // Back from a theme finds the landing page scrolled where it was left.
  const landingScroll = useRef(0);

  const rateWord = useCallback((word: VocabWord, rating: ReviewRating) => {
    void onUpdateSRS(catalogProgressItemId('vocab', word.id), rating, { seedItem: createVocabProgressItem(word) });
  }, [onUpdateSRS]);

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
          onClose={() => setSelectedThemeId(null)}
          onOpenReview={(words, index) => setReview({ theme: selectedTheme, words, index })}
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
          onRate={rateWord}
          onClose={() => setReview(null)}
        />
      )}
    </>
  );
};
