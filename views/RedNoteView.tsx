import React, { Suspense, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { ItemChangeRequest, ReviewRating, StoredItem } from '../types';
import { REDNOTE_COLLECTIONS, type RedNoteCollection, type RedNoteSentence, type RedNoteSource } from '../services/rednoteCatalog';
import { VOCAB_THEMES, type VocabTheme, type VocabWord } from '../services/vocabCatalog';
import { indexRedNoteProgress } from '../services/rednoteProgress';
import {
  indexRedNoteDeletions, planRedNoteCollectionDeletion, planRedNoteSentenceDeletion,
  visibleRedNoteCollections,
} from '../services/rednoteDeletions';
import { catalogProgressItemId } from '../services/catalogProgressIdentity';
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
  /** Commits a set of item changes as one undoable act (App's generic committer). */
  onCommitItemChanges: (request: ItemChangeRequest) => void;
  /** Every word and phrase item of the library; the vocab section's favorites index picks its cards out of them. */
  vocabFavoriteItems: StoredItem[];
  /** Favorites a themed-vocabulary word into the Notebook, or takes its favorite away (App's handler). */
  onToggleVocabFavorite: (theme: VocabTheme, word: VocabWord) => void;
  /** Favorites a themed-vocabulary word's first example into the Sentences tab, or takes it away (App's handler). */
  onToggleVocabExampleFavorite: (theme: VocabTheme, word: VocabWord) => void;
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
  onCommitItemChanges,
  vocabFavoriteItems,
  onToggleVocabFavorite,
  onToggleVocabExampleFavorite,
  onScroll,
  findSaved,
  onOpenCard,
}) => {
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
  const [vocabOpen, setVocabOpen] = useState(false);

  // The learner's own deletions (rednoteDeletions.ts), read from the same items as the progress: the index
  // and the episode screen both open on the catalog with them taken out, so a deleted episode is gone from
  // its fold and a deleted line from its episode, its Study queue included.
  const deletions = useMemo(() => indexRedNoteDeletions(progressItems), [progressItems]);
  const visibleCollections = useMemo(
    () => visibleRedNoteCollections(REDNOTE_COLLECTIONS, deletions),
    [deletions],
  );
  const selectedCollection = visibleCollections.find(collection => collection.id === selectedCollectionId) ?? null;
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
  // And with the account folds it left open: the folds are what make the page tall, so the scroll above
  // only lands where it was saved with them restored (RedNoteIndex's expandedMemory).
  const expandedMemory = useRef<ReadonlySet<RedNoteSource>>(new Set());

  // The learner's deletions, planned here where the catalog and the items both are, and committed by the
  // shell as one undoable act each (the undo pill offers the episode or the line back).
  const handleDeleteSentence = (sentence: RedNoteSentence) => {
    const plan = planRedNoteSentenceDeletion(progressItems, sentence);
    onCommitItemChanges({
      ...plan,
      message: `Deleted “${sentence.text}”`,
      detailRecordId: catalogProgressItemId('rednote', sentence.id),
    });
  };
  const handleDeleteCollection = (collection: RedNoteCollection) => {
    const plan = planRedNoteCollectionDeletion(progressItems, collection);
    onCommitItemChanges({ ...plan, message: `Deleted “${collection.title}”` });
    setSelectedCollectionId(null);
  };

  if (vocabOpen) {
    return (
      <Suspense fallback={<div className="grid h-full place-items-center bg-slate-50"><Loader2 className="animate-spin text-teal-600" /></div>}>
        <VocabView
          progressItems={progressItems}
          favoriteItems={vocabFavoriteItems}
          onToggleVocabFavorite={onToggleVocabFavorite}
          onToggleVocabExampleFavorite={onToggleVocabExampleFavorite}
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
        collections={visibleCollections}
        progressIndex={progressIndex}
        now={now}
        onOpenCollection={setSelectedCollectionId}
        onScroll={onScroll}
        scrollMemory={landingScroll}
        expandedMemory={expandedMemory}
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
      onDeleteSentence={handleDeleteSentence}
      onDeleteCollection={() => handleDeleteCollection(selectedCollection)}
      onScroll={onScroll}
      findSaved={findSaved}
      onOpenCard={onOpenCard}
    />
  );
};
