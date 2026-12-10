import { useSyncExternalStore } from 'react';
import type { CatalogKind } from '../../services/catalogProgressIdentity';
import {
  catalogVisitsVersion, readCatalogVisits, subscribeCatalogVisits, type CatalogVisits,
} from '../../services/catalogPlace';

/** This device's visits to one catalog's collections (services/catalogPlace), live as lessons and lists note them. */
export function useCatalogVisits(kind: CatalogKind): CatalogVisits {
  // The version is the snapshot: a visit noted anywhere (the card view, a list) bumps it and re-reads the cache.
  useSyncExternalStore(subscribeCatalogVisits, catalogVisitsVersion, catalogVisitsVersion);
  return readCatalogVisits(kind);
}
