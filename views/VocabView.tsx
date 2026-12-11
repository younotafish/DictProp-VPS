import React, { useCallback, useMemo, useRef, useState } from 'react';
import type { ItemChangeRequest, ReviewRating, StoredItem } from '../types';
import { VOCAB_THEMES, VOCAB_WORDS_BY_ID, type VocabTheme, type VocabWord } from '../services/vocabCatalog';
import { buildVocabStudyItems, indexVocabProgress, withCurrentVocabAnalysis } from '../services/vocabProgress';
import { indexVocabFavorites } from '../services/vocabFavorites';
import { indexVocabDeletions, planVocabThemeDeletion, planVocabWordDeletion, visibleVocabThemes } from '../services/vocabDeletions';
import { summarizeCatalogProgress } from '../services/catalogProgress';
import { collectionActivity, lastActiveCollection, resumeLine } from '../services/catalogPlace';
import { useNow } from '../hooks/useNow';
import { VocabIndex } from './reading/VocabIndex';
import { VocabThemeScreen } from './reading/VocabThemeScreen';
import { ContinueCard } from './reading/catalogListParts';
import { useCatalogVisits } from './reading/useCatalogVisits';

interface VocabViewProps {
  /** Every sentence item of the library; the vocab index picks its own kind out of them, as the catalog tabs do. */
  progressItems: StoredItem[];
  /** Every word and phrase item of the library; the favorites index picks the learner's vocab favorites out of them. */
  favoriteItems: StoredItem[];
  /** Favorites a word into the Notebook, or takes its favorite away (App's handler). */
  onToggleVocabFavorite: (word: VocabWord) => void;
  /** Opens the sentence lesson over these items at `index` (App's handler): a theme's words open as an episode's lines do. */
  onOpenSentence: (ordered: StoredItem[], index: number) => void;
  onUpdateSRS: (itemId: string, rating?: ReviewRating, context?: { seedItem?: StoredItem }) => Promise<boolean>;
  /** Commits a set of item changes as one undoable act (App's generic committer): the learner's deletions. */
  onCommitItemChanges: (request: ItemChangeRequest) => void;
  onScroll: (event: React.UIEvent<HTMLElement>) => void;
  /** Back to the RedNote index, whose entry card opened this section. */
  onClose: () => void;
}

/**
 * The themed-vocabulary section: its themes' landing page and the theme opened from it. A theme's words open
 * in the sentence lesson, as a RedNote episode's lines do (buildVocabStudyItems: each word's progress record,
 * its analysis in the same contract). It lives behind the RedNote index's entry card rather than in a tab of its own — the bottom bar's
 * six tabs already fill a phone's width (see RedNoteIndex) — and it is lazy-loaded with the first tap on that
 * card, catalog and all. The learner's deletions (services/vocabDeletions) are taken out of the catalog here,
 * once, for every screen under it.
 */
export const VocabView: React.FC<VocabViewProps> = ({
  progressItems, favoriteItems, onToggleVocabFavorite, onOpenSentence, onUpdateSRS, onCommitItemChanges,
  onScroll, onClose,
}) => {
  const [selectedThemeId, setSelectedThemeId] = useState<string | null>(null);

  const themes = useMemo(() => visibleVocabThemes(VOCAB_THEMES, indexVocabDeletions(progressItems)), [progressItems]);
  const selectedTheme = themes.find(theme => theme.id === selectedThemeId) ?? null;
  const now = useNow(selectedThemeId);
  const progressIndex = useMemo(() => indexVocabProgress(progressItems), [progressItems]);
  // The favorites live in the Notebook (they are ordinary vocab cards), indexed by their catalog word.
  const favorites = useMemo(() => indexVocabFavorites(favoriteItems), [favoriteItems]);
  // Where the learner left off (services/catalogPlace): this device's visits, and every word's last review.
  const visits = useCatalogVisits('vocab');
  const last = useMemo(
    () => lastActiveCollection(themes.map(theme => ({ id: theme.id, lines: theme.words, theme })), visits, progressIndex),
    [themes, visits, progressIndex],
  );
  // Back from a theme finds the landing page scrolled where it was left.
  const landingScroll = useRef(0);

  // A word deleted from the list: its record flagged (its favorite stays), as one undoable act. The lesson
  // deletes a word the same way, from its record (views/detail/SentenceReviewView).
  const deleteWord = useCallback((word: VocabWord) => {
    onCommitItemChanges({ ...planVocabWordDeletion(progressItems, word), message: `Deleted “${word.word}”` });
  }, [onCommitItemChanges, progressItems]);
  // A record not yet brought up to its word's current analysis (RedNoteView's repair pass does that for the
  // library) opens with it anyway, so the lesson never shows an old analysis or asks the enrichment for one.
  const openWords = useCallback((words: readonly VocabWord[], index: number) => {
    const items = buildVocabStudyItems(words, progressIndex, Date.now())
      .map(item => withCurrentVocabAnalysis(item, VOCAB_WORDS_BY_ID) ?? item);
    onOpenSentence(items, index);
  }, [onOpenSentence, progressIndex]);
  const deleteTheme = useCallback((theme: VocabTheme) => {
    onCommitItemChanges({ ...planVocabThemeDeletion(progressItems, theme), message: `Deleted “${theme.title}”` });
    setSelectedThemeId(null);
  }, [onCommitItemChanges, progressItems]);

  // Resume a theme: its lesson over every word in catalog order, opened at the word to pick up at.
  const resumeTheme = (theme: VocabTheme) => {
    const lines = { id: theme.id, lines: theme.words };
    const at = resumeLine(lines, collectionActivity(lines, visits[theme.id], progressIndex), progressIndex, Date.now());
    openWords(theme.words, at?.index ?? 0);
  };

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
        imageShape="landscape"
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
          onOpenReview={openWords}
          onToggleVocabFavorite={onToggleVocabFavorite}
          onDeleteWord={deleteWord}
          onDeleteTheme={() => deleteTheme(selectedTheme)}
          onUpdateSRS={onUpdateSRS}
          onScroll={onScroll}
        />
      )}
    </>
  );
};
