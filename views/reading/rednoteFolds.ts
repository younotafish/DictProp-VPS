import { REDNOTE_SOURCE_GROUPS, type RedNoteSource } from '../../services/rednoteCatalog';

/**
 * The RedNote index's open account folds, kept on this device across reloads, so the page comes back as it was
 * left. Unknown sources (an account since removed) are dropped on read; a storage that fails reads as none.
 */
const FOLDS_KEY = 'rednote_index_folds_v1';
const KNOWN = new Set<string>(REDNOTE_SOURCE_GROUPS.map(group => group.source));

/** The stored open folds, or null when none were ever stored (the page then picks its own first fold). */
export function readStoredFolds(): ReadonlySet<RedNoteSource> | null {
  try {
    const raw = localStorage.getItem(FOLDS_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return new Set(parsed.filter((source): source is RedNoteSource => typeof source === 'string' && KNOWN.has(source)));
  } catch {
    return null;
  }
}

export function storeFolds(folds: ReadonlySet<RedNoteSource>): void {
  try {
    localStorage.setItem(FOLDS_KEY, JSON.stringify([...folds]));
  } catch {
    // A full or blocked storage keeps the folds for this session only.
  }
}
