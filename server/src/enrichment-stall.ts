import { summarizeExampleEnrichmentCoverage, type StoredExampleCoverage } from './example-enrichment-coverage.js';
import { summarizeIncrementalEnrichmentBacklog, type AuditedItem } from './incremental-enrichment.js';
import { fieldsOf } from './local-enrichment-markers.js';

const HOUR_MS = 60 * 60 * 1_000;
// The local cycle completes words saved in the past week: INCREMENTAL_VOCAB_LOOKBACK_HOURS in
// scripts/offline/run-incremental-example-enrichment.sh.
const LOCAL_CYCLE_LOOKBACK_HOURS = 168;

export interface EnrichmentStallOptions {
  /** How long after an item changes the local cycle, which runs every six hours, should be done with it. */
  overdueAfterHours: number;
  /**
   * How long the cycle may publish nothing while work is overdue before it counts as stopped. A single slow item
   * (a vocabulary batch that timed out, a sentence saved just after a cycle began) is no reason to alert while the
   * cycle keeps publishing; four missed cycles in a row is. Default 24.
   */
  stoppedAfterHours?: number;
  /** How long an item may stay owed while the cycle keeps publishing before it counts as stuck. Default 72. */
  stuckAfterHours?: number;
  /** Overdue images that raise no alert: the cycle defers an image no local model can draw, sometimes for good. */
  imageGapTolerance: number;
  /** When the local cycle last published example-sentence enrichments. */
  examplesPublishedAt?: number;
  now?: number;
}

export interface EnrichmentStall {
  overdueAfterHours: number;
  stoppedAfterHours: number;
  stuckAfterHours: number;
  lastLocalEnrichmentAt: number;
  /** Work owed for over `overdueAfterHours`. */
  textGaps: number;
  imageGaps: number;
  /** Work owed for over `stuckAfterHours`. */
  stuckTextGaps: number;
  stuckImageGaps: number;
  imageGapTolerance: number;
  alerts: string[];
}

const cardsOf = (item: AuditedItem): unknown[] => {
  if (item?.type === 'vocab') return [item.data];
  if (item?.type !== 'phrase') return [];
  const { vocabs } = fieldsOf(item.data);
  return [item.data, ...(Array.isArray(vocabs) ? vocabs : [])];
};

const generatedAt = (marker: unknown): number => Number(fieldsOf(marker).generatedAt) || 0;

/** The newest enrichment the local cycle has published to any item. */
function latestLocalEnrichmentAt(items: readonly AuditedItem[]): number {
  let latest = 0;
  for (const item of items) {
    if (item?.type === 'sentence') latest = Math.max(latest, Number(fieldsOf(item.data).analysisGeneratedAt) || 0);
    for (const card of cardsOf(item)) {
      const { advancedEnrichment, localImageEnrichment } = fieldsOf(card);
      latest = Math.max(latest, generatedAt(advancedEnrichment), generatedAt(localImageEnrichment));
    }
  }
  return latest;
}

const plural = (count: number, one: string, many: string) => (count === 1 ? `1 ${one} has` : `${count} ${many} have`);

/**
 * Enrichment the local cycle should already have finished. Each item's clock starts at its last change. A
 * review restarts it too, which can only delay an alert, never raise a false one. `storedExamples` is the coverage
 * read for all of `items` (readStoredExampleCoverage): the settled items' examples are a subset of theirs.
 *
 * Two things raise an alert: work overdue while the cycle has published nothing for `stoppedAfterHours` (the Mac,
 * its LaunchAgent or its local model is down), and work owed for `stuckAfterHours` although the cycle publishes
 * (an item it can't finish). Work merely overdue while the cycle publishes is the next cycle's, and stays quiet.
 */
export function findStalledEnrichment(
  items: readonly AuditedItem[],
  storedExamples: StoredExampleCoverage,
  {
    overdueAfterHours, imageGapTolerance, examplesPublishedAt = 0, now = Date.now(),
    stoppedAfterHours = 24, stuckAfterHours = 72,
  }: EnrichmentStallOptions,
): EnrichmentStall {
  const gapsOwedFor = (hours: number) => {
    const overdueBefore = now - hours * HOUR_MS;
    const isSettled = (item: AuditedItem) =>
      Math.max(Number(item?.savedAt) || 0, Number(item?.updatedAt) || 0) < overdueBefore;
    const { gaps } = summarizeIncrementalEnrichmentBacklog(
      items.filter(isSettled),
      now - LOCAL_CYCLE_LOOKBACK_HOURS * HOUR_MS,
    );
    // Every saved sentence counts here, since a saved sentence only rules out examples that have their own analysis.
    const examples = summarizeExampleEnrichmentCoverage(
      items.filter(item => item?.type === 'sentence' || isSettled(item)),
      storedExamples,
    );
    return {
      text: gaps.sentenceDetailedAnalysis + gaps.recentVocabContent + gaps.recentVocabAdvanced +
        gaps.recentNestedVocabAdvanced + examples.missingAnalysis + examples.incompleteDetailedAnalysis,
      image: gaps.sentenceImage + gaps.recentVocabLocalImage + gaps.recentPhraseLocalImage +
        gaps.recentNestedVocabLocalImage + gaps.vocabImage + gaps.phraseImage + gaps.nestedVocabImage +
        examples.missingImage,
    };
  };
  const overdue = gapsOwedFor(overdueAfterHours);
  const stuck = gapsOwedFor(Math.max(stuckAfterHours, overdueAfterHours));

  const lastLocalEnrichmentAt = Math.max(latestLocalEnrichmentAt(items), examplesPublishedAt);
  const quietHours = lastLocalEnrichmentAt > 0 ? Math.round((now - lastLocalEnrichmentAt) / HOUR_MS) : Infinity;
  const lastPublished = lastLocalEnrichmentAt > 0 ? `it last published ${quietHours} h ago` : 'it has never published';
  const stopped = lastLocalEnrichmentAt <= 0 || now - lastLocalEnrichmentAt >= stoppedAfterHours * HOUR_MS;
  const alerts: string[] = [];
  if (stopped) {
    if (overdue.text > 0) {
      alerts.push(`${plural(overdue.text, 'analysis', 'analyses')} been due for over ${overdueAfterHours} h, ` +
        `so the local enrichment cycle may have stopped (${lastPublished})`);
    }
    if (overdue.image > imageGapTolerance) {
      alerts.push(`${plural(overdue.image, 'image', 'images')} been due for over ${overdueAfterHours} h, more than ` +
        `the ${imageGapTolerance} that deferred subjects explain, so the local enrichment cycle may have stopped ` +
        `(${lastPublished})`);
    }
  } else {
    if (stuck.text > 0) {
      alerts.push(`${plural(stuck.text, 'analysis', 'analyses')} been due for over ${stuckAfterHours} h although ` +
        `the local enrichment cycle keeps publishing (${lastPublished}), so it can't finish them`);
    }
    if (stuck.image > imageGapTolerance) {
      alerts.push(`${plural(stuck.image, 'image', 'images')} been due for over ${stuckAfterHours} h, more than the ` +
        `${imageGapTolerance} that deferred subjects explain, although the local enrichment cycle keeps publishing ` +
        `(${lastPublished})`);
    }
  }
  return {
    overdueAfterHours, stoppedAfterHours, stuckAfterHours, lastLocalEnrichmentAt,
    textGaps: overdue.text, imageGaps: overdue.image, stuckTextGaps: stuck.text, stuckImageGaps: stuck.image,
    imageGapTolerance, alerts,
  };
}
