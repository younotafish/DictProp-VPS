import { useCallback, useRef } from 'react';
import { acceptDestructive } from '../../services/actionGuards';

/**
 * A list's Delete, under the same destructive guard as a lesson's (acceptDestructive): one deletion per press
 * across the whole list. A double tap's second tap lands on the row that slid into the deleted one's place,
 * and a touch tap's synthesized click reports detail 1, like a first tap, so the row's own detail check cannot
 * catch it; unguarded, that second deletion would also close the first one's undo offer (useUndoOffer keeps
 * one offer at a time). The guard is the list's, not a row's: a row's own clock would start fresh on the very
 * row the second tap lands on. Used for a collection's own Delete too, whose second tap would land on the
 * index tile that appears under the finger.
 */
export function useGuardedDelete<T>(onDelete: (target: T) => void): (target: T) => void {
  const lastDeleteAtRef = useRef(-Infinity);
  return useCallback((target: T) => {
    if (!acceptDestructive(lastDeleteAtRef, performance.now())) return;
    onDelete(target);
  }, [onDelete]);
}
