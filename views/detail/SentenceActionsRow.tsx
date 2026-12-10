import { Bookmark, CheckCircle2, RotateCcw, Star, Trash2 } from 'lucide-react';
import type { SRSData } from '../../types';
import type { MasteryClasses } from '../../components/mastery';
import { SrsStats } from '../../components/review/SrsStats';
import { sentenceRowState } from './sentenceRowState';

interface SentenceActionsRowProps {
  srs: SRSData | undefined;
  /** The sentence's mastery and its colors, shown once it has been reviewed (sentenceRowState); null until then. */
  mastery: { label: string; color: string; percentage: number } | null;
  masteryColors: MasteryClasses | null;
  /**
   * Sentences in this list memorized: reviewed, and not due again yet (memorizedCount). Null in an example's preview
   * (SentenceUnderReview's examplePreview), which has no list to count, as its header has no pill.
   */
  memorizedCount: number | null;
  /** Nothing in the library backs the sentence yet. */
  preview: boolean;
  /** A Real Life or essay sentence: the lesson's lines have no Delete. */
  catalog: boolean;
  /** Saves an unsaved example preview; without it a preview offers nothing. */
  onSaveSentence?: () => void;
  /** Offered once the sentence has been reviewed (sentenceRowState); without it the row has no Reset. */
  onReset?: () => void;
  onDelete: () => void;
  /** Whether the sentence is starred Learn later. */
  learnLater?: boolean;
  /** Stars the sentence Learn later or takes its star away (L); without it the row has no star. */
  onToggleLearnLater?: () => void;
  /** A catalog line's favorite, once it has been favorited into the Sentences tab. */
  catalogFavorite?: boolean;
  /** Favorites the catalog line into the Sentences tab or takes its favorite away; without it the row has no bookmark. */
  onToggleCatalogFavorite?: () => void;
  /**
   * Deletes the catalog line from the learner's scenes (a RedNote line, in its lesson); without it a catalog
   * lesson offers no Delete, as it always has. The one catalog delete there is: it hides the line everywhere
   * in its catalog, and the undo pill offers it back.
   */
  onDeleteCatalogLine?: () => void;
  /** What the catalog Delete takes away: an episode's line, or a theme's word. */
  catalogLineNoun?: 'line' | 'word';
}

// The row holds 28 px with or without buttons (min-h-7, and the buttons' negative margins), so the sentence above never
// moves. There is no Got it button: a double tap or double click on the sentence, or R, is Got it.
const PRIMARY_BUTTON = '-my-1 flex min-h-9 items-center gap-1 rounded-lg px-4 text-sm font-bold text-white transition-colors';

/**
 * Sentence review's bottom row: once the sentence has been reviewed, its memory on the left; on the right Reset (once
 * reviewed), a catalog line's favorite bookmark in its lesson, Learn later on the learner's own sentences and,
 * outside the catalog lessons, Delete, or Save for an unsaved example.
 */
export function SentenceActionsRow({
  srs, mastery, masteryColors, memorizedCount, preview, catalog, onSaveSentence, onReset, onDelete,
  learnLater = false, onToggleLearnLater, catalogFavorite = false, onToggleCatalogFavorite, onDeleteCatalogLine,
  catalogLineNoun = 'line',
}: SentenceActionsRowProps) {
  const { showDelete, primary } = sentenceRowState({ catalog, preview, totalReviews: srs?.totalReviews ?? 0 });
  const memorizedLabel = memorizedCount === null ? null : `${memorizedCount} memorized in this list`;
  return (
    <div className="mt-2 flex min-h-7 items-center gap-2 text-xs">
      {mastery && masteryColors && (
        <SrsStats srs={srs} mastery={mastery} colors={masteryColors} compact brief>
          {memorizedLabel && (
            <span className="text-emerald-600 flex items-center gap-0.5" role="img" aria-label={memorizedLabel} title={memorizedLabel}>
              <CheckCircle2 size={12} />{memorizedCount}
            </span>
          )}
        </SrsStats>
      )}
      <div className="ml-auto flex items-center gap-1">
        {onReset && (
          <button onClick={onReset} className="-my-1 flex h-9 w-9 items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors" title="Reset memory (Shift+R)" aria-label="Reset memory">
            <RotateCcw size={15} />
          </button>
        )}
        {onToggleCatalogFavorite && (
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); onToggleCatalogFavorite(); }}
            className={`-my-1 flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${catalogFavorite ? 'text-indigo-600 hover:bg-indigo-50' : 'text-slate-400 hover:text-indigo-600 hover:bg-indigo-50'}`}
            title={catalogFavorite ? 'Favorited into Sentences — tap to take it out' : 'Favorite into Sentences'}
            aria-label={catalogFavorite ? 'Remove favorite' : 'Favorite into Sentences'}
            aria-pressed={catalogFavorite}
          >
            <Bookmark size={15} fill={catalogFavorite ? 'currentColor' : 'none'} />
          </button>
        )}
        {onToggleLearnLater && (
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); onToggleLearnLater(); }}
            className={`-my-1 flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${learnLater ? 'text-amber-500 hover:bg-amber-50' : 'text-slate-400 hover:text-amber-500 hover:bg-amber-50'}`}
            title={learnLater ? 'Starred to learn later (L to unstar)' : 'Learn later (L)'}
            aria-label={learnLater ? 'Remove Learn later star' : 'Star to learn later'}
            aria-pressed={learnLater}
          >
            <Star size={15} fill={learnLater ? 'currentColor' : 'none'} />
          </button>
        )}
        {showDelete && (
          <button onClick={onDelete} className="-my-1 flex h-9 w-9 items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors" title="Delete sentence (D)" aria-label="Delete sentence">
            <Trash2 size={15} />
          </button>
        )}
        {onDeleteCatalogLine && (
          <button
            type="button"
            onClick={(event) => { event.stopPropagation(); onDeleteCatalogLine(); }}
            className="-my-1 flex h-9 w-9 items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
            title={catalogLineNoun === 'word'
              ? 'Delete this word from its theme — the undo pill brings it back'
              : 'Delete this line from the episode — the undo pill brings it back'}
            aria-label={`Delete this ${catalogLineNoun}`}
          >
            <Trash2 size={15} />
          </button>
        )}
        {primary === 'save-sentence' && onSaveSentence && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onSaveSentence();
            }}
            className={`${PRIMARY_BUTTON} bg-indigo-600 hover:bg-indigo-700`}
            title="Save sentence for review"
          >
            <Bookmark size={16} /> Save sentence
          </button>
        )}
      </div>
    </div>
  );
}
