import { useCallback, useRef } from 'react';
import { acceptDestructive } from '../../services/actionGuards';
import type { RedNoteSentence } from '../../services/rednoteCatalog';

/**
 * The episode list's line Delete, under the same destructive guard as the line's lesson (acceptDestructive):
 * one deletion per press across the whole list. A double tap's second tap lands on the line that slid into
 * the deleted one's place, and a touch tap's synthesized click reports detail 1, like a first tap, so the
 * row's own detail check cannot catch it; unguarded, that second deletion would also close the first one's
 * undo offer (useUndoOffer keeps one offer at a time). The guard is the list's, not a row's: a row's own
 * clock would start fresh on the very row the second tap lands on.
 */
export function useRedNoteLineDelete(
  onDeleteSentence: (sentence: RedNoteSentence) => void,
): (sentence: RedNoteSentence) => void {
  const lastDeleteAtRef = useRef(-Infinity);
  return useCallback((sentence: RedNoteSentence) => {
    if (!acceptDestructive(lastDeleteAtRef, performance.now())) return;
    onDeleteSentence(sentence);
  }, [onDeleteSentence]);
}
