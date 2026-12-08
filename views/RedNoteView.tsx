import React, { Suspense, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { ReviewRating, StoredItem } from '../types';
import { REDNOTE_COLLECTIONS, type RedNoteSentence } from '../services/rednoteCatalog';
import { VOCAB_THEMES, type VocabTheme, type VocabWord } from '../services/vocabCatalog';
import { indexRedNoteProgress } from '../services/rednoteProgress';
import { indexVocabProgress } from '../services/vocabProgress';
import { summarizeCatalogProgress } from '../services/catalogProgress';
import { indexRedNoteFavorites } from '../services/rednoteFavorites';
import { useNow } from '../hooks/useNow';
import { RedNoteIndex, type VocabEntrySummary } from './reading/RedNoteIndex';
import { RedNoteCollectionScreen } from './reading/RedNoteCollectionScreen';

// The themed-vocabulary section, catalog and screens, loads only when its entry card on the index is tapped.
const VocabView = React.lazy(() => import('./VocabView').then(module => ({ default: module.VocabView })));

interface RedNoteViewProps {
  onOpenSentence: (ordered: StoredItem[], index: number) => void;
  progressItems: StoredItem[];
  onUpdateSRS: (itemId: string, rating?: ReviewRating, context?: { seedItem?: StoredItem }) => Promise<boolean>;
  isSentenceSaved: (text: string) => boolean;
  /** Favorites a line into the Sentences tab, or takes its favorite away (App's handler). */
  onToggleCatalogFavorite: (sentence: RedNoteSentence) => void;
  /** Every word and phrase item of the library; the vocab section's favorites index picks its cards out of them. */
  vocabFavoriteItems: StoredItem[];
  /** Favorites a themed-vocabulary word into the Notebook, or takes its favorite away (App's handler). */
  onToggleVocabFavorite: (theme: VocabTheme, word: VocabWord) => void;
  onScroll: (event: React.UIEvent<HTMLElement>) => void;
  findSaved?: (term: string) => StoredItem | null;
  onOpenCard?: (item: StoredItem) => void;
}

/** The RedNote Scenes tab: the episodes' landing page, or the episode the user opened. As in RealLifeView. */
export const RedNoteView: React.FC<RedNoteViewProps> = ({
  onOpenSentence,
  progressItems,
  onUpdateSRS,
  isSentenceSaved,
  onToggleCatalogFavorite,
  vocabFavoriteItems,
  onToggleVocabFavorite,
  onScroll,
  findSaved,
  onOpenCard,
}) => {
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [vocabOpen, setVocabOpen] = useState(false);

  const selectedCollection = REDNOTE_COLLECTIONS.find(collection => collection.id === selectedCollectionId) ?? null;
  const now = useNow(selectedCollectionId);
  const progressIndex = useMemo(() => indexRedNoteProgress(progressItems), [progressItems]);
  // The favorites live among the same items (they are ordinary saved sentences), indexed by their line.
  const favorites = useMemo(() => indexRedNoteFavorites(progressItems), [progressItems]);
  // The vocabulary section's entry card: its themes and words out of the same catalog, its standing out of the
  // same items (indexVocabProgress). No themes yet, no card.
  const vocabProgressIndex = useMemo(() => indexVocabProgress(progressItems), [progressItems]);
  const vocabEntry = useMemo<VocabEntrySummary | null>(() => {
    if (VOCAB_THEMES.length === 0) return null;
    const words = VOCAB_THEMES.flatMap(theme => theme.words);
    const summary = summarizeCatalogProgress(words, vocabProgressIndex, now);
    return { themes: VOCAB_THEMES.length, words: words.length, due: summary.due, fresh: summary.unreviewed };
  }, [vocabProgressIndex, now]);
  // Back from an episode finds the landing page scrolled where it was left.
  const landingScroll = useRef(0);

  if (vocabOpen) {
    return (
      <Suspense fallback={<div className="grid h-full place-items-center bg-slate-50"><Loader2 className="animate-spin text-teal-600" /></div>}>
        <VocabView
          progressItems={progressItems}
          favoriteItems={vocabFavoriteItems}
          onToggleVocabFavorite={onToggleVocabFavorite}
          onUpdateSRS={onUpdateSRS}
          onScroll={onScroll}
          onClose={() => setVocabOpen(false)}
        />
      </Suspense>
    );
  }

  if (!selectedCollection) {
    return (
      <RedNoteIndex
        progressIndex={progressIndex}
        now={now}
        onOpenCollection={setSelectedCollectionId}
        onScroll={onScroll}
        scrollMemory={landingScroll}
        vocabEntry={vocabEntry}
        onOpenVocab={() => setVocabOpen(true)}
      />
    );
  }

  return (
    <RedNoteCollectionScreen
      key={selectedCollection.id}
      collection={selectedCollection}
      progressIndex={progressIndex}
      favorites={favorites}
      onClose={() => setSelectedCollectionId(null)}
      onOpenSentence={onOpenSentence}
      onUpdateSRS={onUpdateSRS}
      isSentenceSaved={isSentenceSaved}
      onToggleRedNoteFavorite={onToggleCatalogFavorite}
      onScroll={onScroll}
      findSaved={findSaved}
      onOpenCard={onOpenCard}
    />
  );
};
