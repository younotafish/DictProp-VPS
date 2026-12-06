import React, { useMemo, useRef, useState } from 'react';
import type { ReviewRating, StoredItem } from '../types';
import { REDNOTE_COLLECTIONS } from '../services/rednoteCatalog';
import { indexRedNoteProgress } from '../services/rednoteProgress';
import { useNow } from '../hooks/useNow';
import { RedNoteIndex } from './reading/RedNoteIndex';
import { RedNoteCollectionScreen } from './reading/RedNoteCollectionScreen';

interface RedNoteViewProps {
  onOpenSentence: (ordered: StoredItem[], index: number) => void;
  progressItems: StoredItem[];
  onUpdateSRS: (itemId: string, rating?: ReviewRating, context?: { seedItem?: StoredItem }) => Promise<boolean>;
  isSentenceSaved: (text: string) => boolean;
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
  onScroll,
  findSaved,
  onOpenCard,
}) => {
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);

  const selectedCollection = REDNOTE_COLLECTIONS.find(collection => collection.id === selectedCollectionId) ?? null;
  const now = useNow(selectedCollectionId);
  const progressIndex = useMemo(() => indexRedNoteProgress(progressItems), [progressItems]);
  // Back from an episode finds the landing page scrolled where it was left.
  const landingScroll = useRef(0);

  if (!selectedCollection) {
    return (
      <RedNoteIndex
        progressIndex={progressIndex}
        now={now}
        onOpenCollection={setSelectedCollectionId}
        onScroll={onScroll}
        scrollMemory={landingScroll}
      />
    );
  }

  return (
    <RedNoteCollectionScreen
      key={selectedCollection.id}
      collection={selectedCollection}
      progressIndex={progressIndex}
      onClose={() => setSelectedCollectionId(null)}
      onOpenSentence={onOpenSentence}
      onUpdateSRS={onUpdateSRS}
      isSentenceSaved={isSentenceSaved}
      onScroll={onScroll}
      findSaved={findSaved}
      onOpenCard={onOpenCard}
    />
  );
};
