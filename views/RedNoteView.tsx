import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ListRestart, Loader2 } from 'lucide-react';
import type { ItemChangeRequest, ReviewRating, StoredItem } from '../types';
import { REDNOTE_COLLECTIONS, type RedNoteCollection, type RedNoteSentence, type RedNoteSource } from '../services/rednoteCatalog';
import { VOCAB_THEMES, type VocabTheme, type VocabWord } from '../services/vocabCatalog';
import { buildRedNoteStudyItems, indexRedNoteProgress, withCurrentRedNoteAnalysis } from '../services/rednoteProgress';
import {
  indexRedNoteDeletions, planRedNoteCollectionDeletion, planRedNoteSentenceDeletion,
  visibleRedNoteCollections,
} from '../services/rednoteDeletions';
import { catalogProgressItemId } from '../services/catalogProgressIdentity';
import { indexVocabProgress } from '../services/vocabProgress';
import { indexVocabDeletions, visibleVocabThemes } from '../services/vocabDeletions';
import { summarizeCatalogProgress } from '../services/catalogProgress';
import {
  beginCrossCollectionRun, collectionActivity, continuePin, endCrossCollectionRun, lastActiveCollection, resumeLine,
} from '../services/catalogPlace';
import { repairCatalogRecord } from '../services/catalogDeletions';
import { sentenceReviewState } from '../services/sentenceReviewState';
import { indexRedNoteFavorites } from '../services/rednoteFavorites';
import { useNow } from '../hooks/useNow';
import { RedNoteIndex, type VocabEntrySummary } from './reading/RedNoteIndex';
import { RedNoteCollectionScreen } from './reading/RedNoteCollectionScreen';
import { ContinueCard } from './reading/catalogListParts';
import { useCatalogVisits } from './reading/useCatalogVisits';
import { readStoredFolds, storeFolds } from './reading/rednoteFolds';

/** Every catalog line by its id, for bringing the learner's analysis copies up to date. */
const REDNOTE_SENTENCES_BY_ID: ReadonlyMap<string, RedNoteSentence> = new Map(
  REDNOTE_COLLECTIONS.flatMap(collection => collection.sentences.map(sentence => [sentence.id, sentence] as const)),
);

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
  /** Rewrites one item in place, with no undo offer (App's patchLiveItem): repairs of records earlier builds wrote. */
  onRepairItem?: (id: string, patch: (item: StoredItem) => StoredItem | null) => void;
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
  onRepairItem,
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
  // Where the learner left off (services/catalogPlace): this device's visits, and every line's last review.
  const visits = useCatalogVisits('rednote');
  // While a run across episodes is on, Continue stays pinned where it stood when the run began
  // (beginCrossCollectionRun): the run's reviews would otherwise move it to the last due line's episode.
  const pin = continuePin('rednote');
  const last = useMemo(() => {
    const entries = visibleCollections.map(collection => ({ id: collection.id, lines: collection.sentences, collection }));
    if (pin !== undefined) {
      const pinned = pin ? entries.find(entry => entry.id === pin.collectionId) : undefined;
      if (!pinned || !pin) return null;
      return { collection: pinned, activity: { at: pin.at, line: pinned.lines.find(line => line.id === pin.lineId) ?? null } };
    }
    return lastActiveCollection(entries, visits, progressIndex);
  }, [visibleCollections, visits, progressIndex, pin]);
  // Every line due again across the episodes kept, in catalog order: what the review strip opens.
  const dueLines = useMemo(
    () => visibleCollections.flatMap(collection => collection.sentences
      .filter(sentence => sentenceReviewState(progressIndex.get(sentence.id)?.srs, now) === 'due')),
    [visibleCollections, progressIndex, now],
  );
  const dueEpisodes = useMemo(() => new Set(dueLines.map(line => line.collectionId)).size, [dueLines]);
  // The vocabulary section's entry card: its themes and words out of the same catalog with the learner's
  // deletions taken out, its standing out of the same items (indexVocabProgress). No themes, no card.
  const vocabProgressIndex = useMemo(() => indexVocabProgress(progressItems), [progressItems]);
  const vocabThemes = useMemo(() => visibleVocabThemes(VOCAB_THEMES, indexVocabDeletions(progressItems)), [progressItems]);
  const vocabEntry = useMemo<VocabEntrySummary | null>(() => {
    if (vocabThemes.length === 0) return null;
    const words = vocabThemes.flatMap(theme => theme.words);
    const summary = summarizeCatalogProgress(words, vocabProgressIndex, now);
    return { themes: vocabThemes.length, words: words.length, due: summary.due, fresh: summary.unreviewed };
  }, [vocabThemes, vocabProgressIndex, now]);
  // Back from an episode finds the landing page scrolled where it was left.
  const landingScroll = useRef(0);
  // And with the account folds it left open, kept across reloads too (rednoteFolds): the folds are what make
  // the page tall, so the scroll above only lands where it was saved with them restored. A first visit opens
  // the fold of the episode the learner was in last, so Continue's episode is in view.
  const expandedMemory = useRef<ReadonlySet<RedNoteSource> | null>(null);
  if (expandedMemory.current === null) {
    const stored = readStoredFolds();
    expandedMemory.current = stored ?? new Set(last ? [last.collection.collection.source] : []);
  }

  // Resume an episode: its lesson over every line in catalog order, opened at the line to pick up at.
  const resumeCollection = (collection: RedNoteCollection) => {
    const lines = { id: collection.id, lines: collection.sentences };
    const at = resumeLine(lines, collectionActivity(lines, visits[collection.id], progressIndex), progressIndex, Date.now());
    onOpenSentence(buildRedNoteStudyItems(collection.sentences, progressIndex, Date.now()), at?.index ?? 0);
  };
  const reviewDue = () => {
    if (dueLines.length === 0) return;
    // A run across episodes isn't a visit to any of them: it leaves Continue where it was.
    beginCrossCollectionRun('rednote', last
      ? { collectionId: last.collection.id, lineId: last.activity.line?.id ?? null, at: last.activity.at }
      : null);
    onOpenSentence(buildRedNoteStudyItems(dueLines, progressIndex, Date.now()), 0);
  };
  const openCollection = (collectionId: string) => setSelectedCollectionId(collectionId);
  const resumeFromContinue = (collection: RedNoteCollection) => {
    endCrossCollectionRun('rednote');
    resumeCollection(collection);
  };

  // Records earlier builds wrote in a shape the server refuses (repairCatalogRecord) are put right once, here
  // where the tab's items are: the repaired copy is pushed as any edit is. Repairs are idempotent, so a list
  // that changes again finds nothing left to do.
  // The same pass brings the learner's copies of RedNote analyses (their progress records' and favorites') up to
  // the catalog's current analysis when it has been rewritten (withCurrentRedNoteAnalysis).
  useEffect(() => {
    if (!onRepairItem) return;
    for (const item of [...progressItems, ...vocabFavoriteItems]) {
      if (repairCatalogRecord(item)) onRepairItem(item.data.id, repairCatalogRecord);
    }
    for (const item of progressItems) {
      if (withCurrentRedNoteAnalysis(item, REDNOTE_SENTENCES_BY_ID)) {
        onRepairItem(item.data.id, live => withCurrentRedNoteAnalysis(live, REDNOTE_SENTENCES_BY_ID));
      }
    }
  }, [progressItems, vocabFavoriteItems, onRepairItem]);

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
          onCommitItemChanges={onCommitItemChanges}
          onScroll={onScroll}
          onClose={() => setVocabOpen(false)}
        />
      </Suspense>
    );
  }

  if (!selectedCollection) {
    const lastCollection = last?.collection.collection ?? null;
    const lastSummary = lastCollection ? summarizeCatalogProgress(lastCollection.sentences, progressIndex, now) : null;
    const lastResume = last && lastCollection
      ? resumeLine(last.collection, last.activity, progressIndex, now)
      : null;
    // With nothing left to review in it, Continue offers the next episode that still has new lines, after it
    // in catalog order (its account's next, then the next account's).
    const lastIndex = lastCollection ? visibleCollections.indexOf(lastCollection) : -1;
    const nextCollection = lastSummary && lastSummary.toReview === 0
      ? [...visibleCollections.slice(lastIndex + 1), ...visibleCollections.slice(0, Math.max(0, lastIndex))]
        .find(collection => collection.sentences.some(sentence => !progressIndex.get(sentence.id)?.srs?.totalReviews)) ?? null
      : null;
    const continueSlot = (
      <>
        {lastCollection && lastSummary && last && (
          <ContinueCard
            eyebrow="Continue"
            title={lastCollection.title}
            subtitle={lastCollection.eyebrow || undefined}
            image={(lastResume?.line ?? lastCollection.sentences[0])?.image}
            summary={lastSummary}
            lastActiveAt={last.activity.at}
            now={now}
            resumePosition={lastResume?.line.position ?? null}
            resumeLabel={lastSummary.toReview > 0 ? 'Resume' : 'Practice'}
            onOpen={() => openCollection(lastCollection.id)}
            onResume={() => resumeFromContinue(lastCollection)}
            next={nextCollection ? { title: nextCollection.title, onOpen: () => openCollection(nextCollection.id) } : undefined}
          />
        )}
        {dueLines.length > 0 && (
          <button
            type="button"
            onClick={reviewDue}
            className="mb-6 flex w-full items-center gap-3 rounded-2xl bg-orange-50 px-4 py-3 text-left ring-1 ring-orange-200 transition-colors hover:bg-orange-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-500 text-white">
              <ListRestart size={17} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-orange-900">{dueLines.length} lines due for review</span>
              <span className="block text-[11px] text-orange-700/80">
                across {dueEpisodes} {dueEpisodes === 1 ? 'episode' : 'episodes'} — review them all in one run
              </span>
            </span>
            <span className="shrink-0 rounded-xl bg-orange-500 px-3 py-1.5 text-xs font-bold text-white">Review</span>
          </button>
        )}
      </>
    );
    return (
      <RedNoteIndex
        collections={visibleCollections}
        progressIndex={progressIndex}
        now={now}
        onOpenCollection={setSelectedCollectionId}
        onScroll={onScroll}
        scrollMemory={landingScroll}
        expandedMemory={expandedMemory as { current: ReadonlySet<RedNoteSource> }}
        onExpandedChange={storeFolds}
        visits={visits}
        lastCollectionId={lastCollection?.id ?? null}
        continueSlot={continueSlot}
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
      visit={visits[selectedCollection.id]}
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
