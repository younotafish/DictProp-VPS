import React, { useMemo, useRef, useState } from 'react';
import type { ReviewRating, StoredItem } from '../types';
import { REAL_LIFE_COLLECTIONS, type RealLifeSentence } from '../services/realLifeCatalog';
import { indexRealLifeProgress } from '../services/realLifeProgress';
import { indexCatalogFavoritesOfKind } from '../services/catalogFavorites';
import { useNow } from '../hooks/useNow';
import { RealLifeIndex } from './reading/RealLifeIndex';
import { RealLifeCollectionScreen } from './reading/RealLifeCollectionScreen';

interface RealLifeViewProps {
  onOpenSentence: (ordered: StoredItem[], index: number) => void;
  progressItems: StoredItem[];
  /** Every sentence item of the library; the favorites index picks the learner's favorites out of them. */
  favoriteItems: StoredItem[];
  /** Favorites a line into the Sentences tab, or takes its favorite away (App's handler). */
  onToggleCatalogFavorite: (sentence: RealLifeSentence) => void;
  onUpdateSRS: (itemId: string, rating?: ReviewRating, context?: { seedItem?: StoredItem }) => Promise<boolean>;
  isSentenceSaved: (text: string) => boolean;
  onScroll: (event: React.UIEvent<HTMLElement>) => void;
  findSaved?: (term: string) => StoredItem | null;
  onOpenCard?: (item: StoredItem) => void;
}

/** The Real Life tab: the collections' landing page, or the collection the user opened. */
export const RealLifeView: React.FC<RealLifeViewProps> = ({
  onOpenSentence,
  progressItems,
  favoriteItems,
  onToggleCatalogFavorite,
  onUpdateSRS,
  isSentenceSaved,
  onScroll,
  findSaved,
  onOpenCard,
}) => {
  const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);

  const selectedCollection = REAL_LIFE_COLLECTIONS.find(collection => collection.id === selectedCollectionId) ?? null;
  // The landing page counts what's due from this time, taken again when a collection opens or closes, not when
  // progress arrives from a sync. An open collection keeps a clock of its own (useRealLifeList).
  const now = useNow(selectedCollectionId);
  const progressIndex = useMemo(() => indexRealLifeProgress(progressItems), [progressItems]);
  // The favorites live among the library's sentences (they are ordinary saved sentences), indexed by their line.
  const favorites = useMemo(() => indexCatalogFavoritesOfKind(favoriteItems, 'real-life'), [favoriteItems]);
  // Back from a collection finds the landing page scrolled where it was left.
  const landingScroll = useRef(0);

  if (!selectedCollection) {
    return (
      <RealLifeIndex
        progressIndex={progressIndex}
        now={now}
        onOpenCollection={setSelectedCollectionId}
        onScroll={onScroll}
        scrollMemory={landingScroll}
      />
    );
  }

  return (
    <RealLifeCollectionScreen
      key={selectedCollection.id}
      collection={selectedCollection}
      progressIndex={progressIndex}
      favorites={favorites}
      onClose={() => setSelectedCollectionId(null)}
      onOpenSentence={onOpenSentence}
      onUpdateSRS={onUpdateSRS}
      isSentenceSaved={isSentenceSaved}
      onToggleCatalogFavorite={onToggleCatalogFavorite}
      onScroll={onScroll}
      findSaved={findSaved}
      onOpenCard={onOpenCard}
    />
  );
};
