// The usage audit, the detailed sentence analysis and the review vocabulary are the server's contracts: their types
// come from server/src through type-only imports and re-exports, so nothing of the server reaches the bundle.
import type { SentenceAnalysis } from './server/src/sentence-analysis';
import type { ReviewRating, ReviewTaskType } from './server/src/shared/review';
import type { UsageAudit } from './server/src/shared/usage-audit';

// Word family entry - related words of different parts of speech
export interface WordFamilyEntry {
  word: string;
  pos: string; // Part of speech: noun, verb, adj, adv, etc.
  chinese: string;
}

export type { UsageAudit, UsageStatus } from './server/src/shared/usage-audit';

/** Proves which offline enrichment harness generated this card's rich learning metadata. */
export interface AdvancedEnrichmentMarker {
  version: 1;
  provider: 'codex-harness' | 'claude-code' | 'local-mlx';
  model: string;
  generatedAt: number;
  contentHash: string;
}

export interface LocalImageEnrichmentMarker {
  version: 1;
  provider: 'local-ernie';
  model: string;
  generatedAt: number;
  promptHash: string;
}

export interface VocabCard {
  id: string; // Unique ID
  word: string;
  sense?: string; // Brief label for this specific meaning (e.g., "noun: emotion", "verb: to affect")
  chinese: string;
  ipa: string;
  definition: string;
  forms?: string[]; // Different forms of the word (e.g., run → runs, running, ran)
  wordFamily?: WordFamilyEntry[]; // Related words of different parts of speech
  synonyms: string[];
  antonyms: string[];
  confusables: string[]; // Words easily confused with this word (similar spelling, sound, or meaning)
  examples: string[];
  history: string;
  register: string;
  mnemonic: string;
  imagePrompt?: string; // To generate specific imagery
  imageUrl?: string; // A picture marker ('idb:stored', 'server:has_image:<version>'), or a data URI until it is stored
  /**
   * The themed-vocabulary catalog word this card was favorited from ('<theme id>:<word number>'), when a
   * vocab favorite saved it (services/vocabFavorites.ts). A favorite is the learner's own notebook card,
   * not a catalog progress record: the word's theme record (a sentence item under vocab-word:) is never the
   * card either way, and this field alone ties the card back to its catalog word.
   */
  vocabFavoriteOf?: string;
  /** Where a vocab favorite came from, as its sense label also says it ('主题词汇 · 衣服部件'). */
  vocabFavoriteSource?: string;
  /**
   * The old word-card analysis a vocab favorite saved before themed words opened in the sentence lesson carries
   * (VocabCard renders it). New favorites never carry one, and neither do AI-searched cards.
   */
  wordAnalysis?: WordAnalysis;
  usageAudit?: UsageAudit;
  advancedEnrichment?: AdvancedEnrichmentMarker;
  localImageEnrichment?: LocalImageEnrichmentMarker;
}

export interface SearchResult {
  id: string;
  query: string;
  translation: string;
  grammar: string; // Markdown
  visualKeyword: string;
  pronunciation: string;
  vocabs: VocabCard[];
  timestamp: number;
  imageUrl?: string; // A picture marker ('idb:stored', 'server:has_image:<version>'), or a data URI until it is stored
  imagePrompt?: string; // Photorealistic prompt for the complete phrase
  originalQuery?: string; // Original Chinese input if translated
  usageAudit?: UsageAudit;
  localImageEnrichment?: LocalImageEnrichmentMarker;
}

export type {
  SentenceAnalysis,
  SentenceAnalysisTerm,
  SentencePronunciationGuide,
} from './server/src/sentence-analysis';

// The themed vocabulary catalog's old word analysis. Words now carry the sentence-lesson contract (they open in the
// sentence lesson), but vocab favorites and records saved before then still carry this one, so VocabCard renders it
// and the type stays here with the other client types.
export type WordRegisterLevel = '日常口语' | '中性' | '正式' | '医学/专业' | '粗俗';
export type WordAmericanStatus = 'american' | 'shared' | 'british-leaning';

export interface WordAnalysis {
  /** The sense this entry teaches, as a native card's label ('noun: the sticky stuff in your eye'). */
  sense: string;
  definition: string;
  /** The word's own forms (plurals, inflections); empty when it has none worth listing. */
  forms: string[];
  wordFamily: WordFamilyEntry[];
  synonyms: string[];
  antonyms: string[];
  /** Words a learner could mix this one up with, by sound, spelling or meaning. */
  confusables: string[];
  /** Exactly two example sentences, each a real line the word lives in. */
  examples: string[];
  /** Where the word comes from: its etymology and how it reached its present meaning. */
  history: string;
  register: { level: WordRegisterLevel; explanation: string };
  americanEnglish: { status: WordAmericanStatus; explanation: string; evidence: string[] };
  pronunciation: { slowIpa: string; fastIpa: string; notes: string };
  usageNotes: string;
  /** A real memory trick for the word, as a native card's mnemonic. */
  mnemonic: string;
  /** What the word's picture should show, at the native card's prompt standard. */
  imagePrompt: string;
}

// Sentence — saved example sentence from a vocabulary card
/**
 * A set of item changes a screen asks the shell to commit as one undoable act: the items to write as they
 * should read afterwards, and the ids of items to delete alongside (a companion the change takes with it —
 * a deleted line's favorite). The shell captures the before-images itself, so the undo needs nothing from
 * the caller; an id that names no live item is simply not affected.
 */
export interface ItemChangeRequest {
  upserts: StoredItem[];
  deleteIds: string[];
  /** The line the undo pill shows. */
  message: string;
  /** The progress record of an open lesson to take out of that lesson, when the change removes its line. */
  detailRecordId?: string;
}

export interface SentenceData {
  id: string;
  text: string; // The sentence text. Markup: {{studied item}} (emphasis) and [[uncommon term]] (clickable lookup)
  sourceWord: string; // The vocab word this sentence came from
  sourceSense?: string; // The sense label of the source word
  /** Last speech style (Natural, Clear or Casual) this sentence was heard or chosen in. */
  preferredSpeechStyle?: 'natural' | 'clear' | 'casual';
  /** Identifies which read-only learning catalog owns an isolated review record. */
  catalogKind?: 'real-life' | 'essay' | 'rednote' | 'vocab';
  /** Stable provenance id for a sentence originating in a read-only catalog. */
  catalogSentenceId?: string;
  /** Collection or essay boundary for an isolated memorization record. */
  catalogCollectionId?: string;
  /** Human-readable catalog title used when returning from sentence review. */
  catalogTitle?: string;
  /**
   * The learner deleted this RedNote line — or, on a collection tombstone record (catalogSentenceId ===
   * catalogCollectionId, services/rednoteDeletions.ts), the whole episode — from their RedNote Scenes. A
   * user-side deletion only: the catalog keeps the line, the record keeps the flag, and it syncs like any
   * progress, so every device hides the same lines. Absent on every other catalog's records.
   */
  catalogDeleted?: boolean;
  /**
   * The catalog analysis version this sentence's `analysis` copy was taken from (RedNoteSentence.analysisRev), on a
   * RedNote progress record or favorite; when the catalog's analysis changes, the copy is replaced.
   */
  catalogAnalysisRev?: string;
  /**
   * The RedNote Scenes line this sentence was favorited from ('<collection id>:<line number>'), when a RedNote
   * favorite saved it (services/rednoteFavorites.ts). A favorite is the learner's own sentence, not a catalog
   * progress record: it carries none of the catalog fields above, so the Sentences tab and Today's loop take
   * it as any saved sentence, and this field alone ties it back to its line.
   */
  rednoteFavoriteOf?: string;
  /**
   * The Real Life line or essay sentence this sentence was favorited from (its catalog sentence id), when a
   * catalog favorite saved it (services/catalogFavorites.ts). The RedNote favorite above predates the
   * general mechanism and keeps its own field and item id; these two fields are its shape for the other
   * catalogs. Like it, a favorite carries none of the catalog fields above, so the Sentences tab and
   * Today's loop take it as any saved sentence.
   */
  catalogFavoriteOf?: string;
  /** Which catalog a catalogFavoriteOf names: 'real-life' or 'essay' (RedNote favorites use their own field). */
  catalogFavoriteKind?: 'real-life' | 'essay';
  /**
   * The themed-vocabulary word this sentence was favorited from (its catalog word id), when the word's
   * first example was favorited on the word card's back (services/vocabFavorites.ts). Like the catalog
   * favorites above, it is the learner's own sentence carrying none of the catalog fields, so the
   * Sentences tab and Today's loop take it as any saved sentence and the enrichment cycle enriches it as
   * one; this field alone ties it back to its word.
   */
  vocabExampleFavoriteOf?: string;
  /**
   * The RedNote line's own recording, as a public path ('/rednote-audio/<collection id>/<line number>.mp3'),
   * carried by its progress record and by a favorite of it (services/rednoteProgress.ts,
   * services/rednoteFavorites.ts) so every surface that reads the line plays the recording before any TTS
   * voice. Absent where the line has no aligned clip — the caption it corrects, or an alignment failure —
   * and on every other kind of sentence.
   */
  audioUrl?: string;
  imageUrl?: string; // Attached or prepared image (base64/API URL in memory; IDB/server marker once offloaded)
  analysis?: SentenceAnalysis;
  /**
   * The old word-card analysis a themed word's progress record (catalogKind 'vocab') carried before words opened
   * in the sentence lesson. Records now carry the word's sentence-lesson `analysis`; withCurrentVocabAnalysis
   * (services/vocabProgress.ts) drops this field from an old record as it brings the analysis in.
   */
  wordAnalysis?: WordAnalysis;
  analysisGeneratedAt?: number;
  usageAudit?: UsageAudit;
  localImageEnrichment?: LocalImageEnrichmentMarker;
}

// SRS Data — FSRS v6 with optional fields for lazily migrated legacy rows
export interface SRSData {
  id: string; // References SearchResult.id or VocabCard.id
  type: 'vocab' | 'phrase' | 'sentence';
  nextReview: number; // Timestamp
  interval: number; // In minutes
  
  // Display-only mastery score derived from stability
  memoryStrength: number; // 0-100, derived from stability via log mapping
  lastReviewDate: number; // Timestamp of last review
  /**
   * The last completed passive listen, written by builds before wave 2; the client no longer writes it (wave 3
   * removes the field). Merge and the server still read it.
   */
  lastExposureDate?: number;
  totalReviews: number; // Total scheduler repetitions, including Again ratings
  correctStreak: number; // Consecutive non-Again ratings
  
  // Core scheduling parameter
  stability: number; // FSRS memory stability in days

  // FSRS v6 state. Optional for legacy fixed-schedule rows and populated lazily on review.
  scheduler?: 'fsrs-v6';
  difficulty?: number;
  lapses?: number;
  fsrsState?: number;
  learningSteps?: number;
  scheduledDays?: number;

  // Today's practice membership from its v3 loop (server/src/shared/practice.ts), changed only by reviews of the loop's
  // task types, which the server still applies for the reviews a v3 tab queued. A Got it leaves it as it is, and the
  // app reads it nowhere but in the scheduler's shared step: a sentence is to review by its reviews and dates alone.
  // Absent keys mean "no".
  /** In practice since this time. */
  practiceSince?: number;
  /** One you can say since this time. */
  sayableAt?: number;
  /** When membership last changed. */
  practiceChangedAt?: number;
}

// Combined type for storage
export interface StoredItem {
  data: SearchResult | VocabCard | SentenceData;
  type: 'vocab' | 'phrase' | 'sentence';
  srs: SRSData;
  savedAt: number;
  updatedAt?: number;
  isDeleted?: boolean; // Soft delete flag for sync
  isArchived?: boolean; // Archive flag - keeps item but excludes from study
  project?: string; // Legacy-only migration field; current clients and server strip it.
  lastSyncedHash?: string; // Local-only hash of the content last accepted by the server
  serverRevision?: number; // Server-issued monotonic content revision for conflict ordering
}

/** Position in the server's (revision, id) change order; a pull resumes after it. */
export interface RevisionCursor {
  revision: number;
  id: string;
}

export type { ReviewRating, ReviewTaskType } from './server/src/shared/review';

export interface ReviewEvent {
  id: string;
  itemId: string;
  itemType: 'vocab' | 'phrase' | 'sentence';
  reviewedAt: number;
  /** The item's total review count before this review. The name is the wire and database field's, from before FSRS. */
  previousStep: number;
  /** The item's total review count after this review. */
  nextStep: number;
  rating?: ReviewRating;
  taskType?: ReviewTaskType;
  durationMs?: number;
  sessionId?: string;
}

/** The review history the study dashboard draws from: recent reviews in full, older ones in brief. */
export interface ReviewHistory {
  /** Every review in the last week or so, oldest first, including this device's unsynced ones. */
  recent: ReviewEvent[];
  /** When the older reviews happened, oldest first, as far back as a streak can reach. */
  olderTimes: number[];
  /** How many older reviews there are, however far back. */
  olderCount: number;
}

// Group type for items with same spelling - Shared across views
export interface ItemGroup {
  title: string;
  items: StoredItem[];
}

export type ViewState = 'notebook' | 'study' | 'sentences' | 'real-life' | 'essays' | 'rednote';

// Cached per card: the saved-sense set is rebuilt from every card when the library changes, and cards
// are replaced rather than mutated, so a rebuild builds keys only for the cards that changed.
const savedVocabKeyCache = new WeakMap<VocabCard, string>();

/** Identity of a saved sense: lowercased word plus the exact sense label. */
export const savedVocabKey = (vocab: VocabCard): string => {
  let key = savedVocabKeyCache.get(vocab);
  if (key === undefined) {
    key = `${(vocab.word || '').toLowerCase().trim()}\u0000${vocab.sense || ''}`;
    savedVocabKeyCache.set(vocab, key);
  }
  return key;
};

/**
 * A sense label compared loosely, ignoring case and surrounding space. The duplicate merge and the review popup take
 * 'Noun: emotion' and 'noun: emotion' for one meaning, while saving, search and batch import keep the exact label
 * (savedVocabKey), so there they are two cards.
 */
export const senseMatchKey = (sense: string | undefined): string => (sense || '').toLowerCase().trim();

/**
 * Type guard to check if a StoredItem contains vocabulary data.
 * When true, narrows the type to allow direct access to VocabCard properties.
 */
export const isVocabItem = (item: StoredItem): item is StoredItem & { type: 'vocab'; data: VocabCard } => 
  item.type === 'vocab';

/**
 * Type guard to check if a StoredItem contains phrase/sentence data.
 * When true, narrows the type to allow direct access to SearchResult properties.
 */
export const isPhraseItem = (item: StoredItem): item is StoredItem & { type: 'phrase'; data: SearchResult } =>
  item.type === 'phrase';

/**
 * Type guard to check if a StoredItem contains sentence data.
 */
export const isSentenceItem = (item: StoredItem): item is StoredItem & { type: 'sentence'; data: SentenceData } =>
  item.type === 'sentence';

/**
 * Gets the display title of a stored item (word for vocab, query for phrase, text for sentence).
 * @param item - The stored item to get the title from
 * @returns The word or query string, or empty string if not available
 */
export const getItemTitle = (item: StoredItem): string => {
  if (!item || !item.data) return '';
  if (isPhraseItem(item)) {
    return item.data.query || '';
  }
  if (isSentenceItem(item)) {
    return (item.data as SentenceData).text || '';
  }
  return (item.data as VocabCard).word || '';
};

/**
 * Gets the normalized spelling of an item (lowercase, trimmed title).
 * Useful for case-insensitive comparisons and grouping items by word.
 * @param item - The stored item
 * @returns Lowercase, trimmed title string
 */
export const getItemSpelling = (item: StoredItem): string => {
  return getItemTitle(item).toLowerCase().trim();
};

/**
 * Gets the sense/meaning label of a vocab item.
 * Returns empty string for phrase items or if sense is not defined.
 * @param item - The stored item
 * @returns Sense string (e.g., "noun: emotion") or empty string
 */
export const getItemSense = (item: StoredItem): string => {
  if (!item || !item.data || !isVocabItem(item)) return '';
  return item.data.sense || '';
};

/**
 * Gets the image reference of a stored item (data URI, API URL, or lazy-load marker).
 * @param item - The stored item
 * @returns The marker, data URI or API URL, or undefined if no image
 */
export const getItemImageUrl = (item: StoredItem): string | undefined => {
  if (!item || !item.data) return undefined;
  return item.data.imageUrl;
};

// Word Comparison — AI-generated side-by-side analysis of 2 to MAX_COMPARE_WORDS (server/src/shared/query-mode.ts) similar words
interface ComparisonDimension {
  label: string;
  analysis: string;
  perWord: Record<string, string>;
}

interface ComparisonExample {
  context: string;
  sentences: Record<string, string>;
}

export interface ComparisonResult {
  words: string[];
  summary: string;
  dimensions: ComparisonDimension[];
  examples: ComparisonExample[];
  commonMistakes: string[];
  verdict: string;
}

// A persisted comparison (server + local), keyed by the normalized word-set so direction doesn't
// matter and it surfaces on every involved word's page.
export interface StoredComparison {
  key: string;        // e.g. 'fable|parable'
  words: string[];    // the words as compared (original order/casing for display)
  data: ComparisonResult;
  updatedAt: number;
}

/** Normalized key for a comparison: words lowercased, trimmed, de-duped, sorted, joined with '|'. */
export const comparisonKey = (words: string[]): string =>
  Array.from(new Set(words.map((w) => w.toLowerCase().trim()).filter(Boolean))).sort().join('|');
