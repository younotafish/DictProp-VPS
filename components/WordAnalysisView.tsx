import React from 'react';
import {
  ArrowLeft, Blocks, Bookmark, BookOpenText, Brain, Check, CheckCircle2, Compass, Hourglass, ListTree, MessagesSquare,
  Sparkles, TriangleAlert, type LucideIcon,
} from 'lucide-react';
import type { ReviewRating, WordAmericanStatus, WordRegisterLevel } from '../types';
import type { VocabWord } from '../services/vocabCatalog';
import { SentenceSpeakerButton } from './SentenceSpeakerButton';

/** How a word's register level is badged, on its row and on its card's back. */
export const REGISTER_PRESENTATION: Record<WordRegisterLevel, string> = {
  '日常口语': 'bg-sky-50 text-sky-700',
  '中性': 'bg-slate-100 text-slate-600',
  '正式': 'bg-indigo-50 text-indigo-700',
  '医学/专业': 'bg-violet-50 text-violet-700',
  '粗俗': 'bg-rose-50 text-rose-700',
};

const STATUS_PRESENTATION: Record<WordAmericanStatus, {
  label: string;
  className: string;
  icon: LucideIcon;
}> = {
  american: { label: 'Distinctly American', className: 'border-emerald-200 bg-emerald-50 text-emerald-700', icon: CheckCircle2 },
  shared: { label: 'Natural shared English', className: 'border-sky-200 bg-sky-50 text-sky-700', icon: Compass },
  'british-leaning': { label: 'Leans British', className: 'border-amber-200 bg-amber-50 text-amber-700', icon: TriangleAlert },
};

const PROSE_VALUE = 'break-words text-sm leading-relaxed text-slate-700 sm:text-base';
const IPA_VALUE = 'break-words font-mono text-sm leading-relaxed text-slate-800 sm:text-base';

/** A titled section of the word's back, in the sentence analysis's house style. */
function Section({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
        <Icon size={14} /> {title}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

const RATING_BUTTONS: readonly { rating: ReviewRating; label: string; className: string }[] = [
  { rating: 'again', label: 'Again', className: 'bg-rose-50 text-rose-700 hover:bg-rose-100' },
  { rating: 'hard', label: 'Hard', className: 'bg-amber-50 text-amber-700 hover:bg-amber-100' },
  { rating: 'good', label: 'Good', className: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
  { rating: 'easy', label: 'Easy', className: 'bg-sky-50 text-sky-700 hover:bg-sky-100' },
];

interface WordAnalysisViewProps {
  word: VocabWord;
  position: number;
  total: number;
  /** Keep the panel mounted while hidden so its scroll position survives page flips. */
  visible: boolean;
  onBack: () => void;
  /** Rates the word (its catalog progress record, seeded by the caller when it has none yet). */
  onRate: (rating: ReviewRating) => void;
  /** Whether the word's first example is favorited into the Sentences tab. */
  exampleFavorite?: boolean;
  /**
   * Favorites the word's first example into the Sentences tab, or takes that favorite away. Only the
   * first example carries the toggle: one sentence per word, as the learner's rule has it. Absent where
   * the analysis is shown without the library behind it (a Notebook card's own sections).
   */
  onToggleExampleFavorite?: () => void;
  /** The caller's touch handlers: a sideways swipe on the analysis returns to the word's front. */
  onTouchStart?: React.TouchEventHandler<HTMLDivElement>;
  onTouchEnd?: React.TouchEventHandler<HTMLDivElement>;
}

/**
 * The back of a themed-vocabulary word card: the word's detailed analysis at the native word card's full
 * standard — the picture and the sense, the definition, its forms and word family, the two examples, its
 * origins and mnemonic, the register and American-English calls, its synonyms, antonyms and confusables,
 * the pronunciation and the usage notes — with the four ratings along the bottom and a Got it (a Good) in
 * the header, as a sentence's back has. The first example carries a favorite toggle into the Sentences
 * tab when the caller offers one.
 */
export const WordAnalysisView: React.FC<WordAnalysisViewProps> = ({
  word, position, total, visible, onBack, onRate, exampleFavorite, onToggleExampleFavorite, onTouchStart, onTouchEnd,
}) => {
  const { analysis } = word;
  const status = STATUS_PRESENTATION[analysis.americanEnglish.status];
  const StatusIcon = status.icon;
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const rememberedScrollTopRef = React.useRef(0);
  const previousWordIdRef = React.useRef(word.id);
  React.useLayoutEffect(() => {
    if (previousWordIdRef.current !== word.id) {
      previousWordIdRef.current = word.id;
      rememberedScrollTopRef.current = 0;
    }
    if (visible && scrollRef.current) scrollRef.current.scrollTop = rememberedScrollTopRef.current;
  }, [word.id, visible]);

  return (
    <div
      className={visible ? 'fixed inset-0 z-[70] flex flex-col bg-white' : 'hidden'}
      aria-hidden={!visible}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <header className="shrink-0 border-b border-slate-200 bg-white px-3 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex h-9 items-center gap-1 px-1 text-sm font-semibold text-slate-600 transition-colors hover:text-indigo-600"
            title="Back to word"
          >
            <ArrowLeft size={18} /> Word
          </button>
          <div className="min-w-0 text-center">
            <p className="truncate text-sm font-semibold text-slate-800">Word analysis</p>
            <p className="text-[11px] text-slate-400">{position} / {total}</p>
          </div>
          <button
            type="button"
            onClick={() => onRate('good')}
            className="flex h-9 w-[76px] items-center justify-center gap-1 rounded-lg bg-emerald-500 text-sm font-bold text-white transition-colors hover:bg-emerald-600"
            title="Remember (Good)"
          >
            <Check size={15} /> Got it
          </button>
        </div>
      </header>

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        style={{ touchAction: 'pan-y pinch-zoom' }}
        onScroll={event => { if (visible) rememberedScrollTopRef.current = event.currentTarget.scrollTop; }}
      >
        <div className="mx-auto w-full max-w-5xl">
          <main className="px-4 pb-10 pt-5 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">{word.word}</h1>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${REGISTER_PRESENTATION[analysis.register.level]}`} lang="zh-CN">
                {analysis.register.level}
              </span>
            </div>
            <p className="mt-2 break-words font-mono text-sm text-indigo-700 sm:text-base">{word.ipa}</p>
            <p lang="zh-CN" className="mt-1 text-base text-slate-700">{word.chinese}</p>
            <span className="mt-2 inline-block rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-700">
              {analysis.sense}
            </span>
            <img
              src={`/${word.image}`}
              alt=""
              className="mt-4 max-h-56 w-auto max-w-full rounded-2xl object-contain shadow-sm ring-1 ring-slate-200"
            />

            <Section icon={BookOpenText} title="Definition">
              <p className={PROSE_VALUE}>{analysis.definition}</p>
            </Section>

            {analysis.forms.length > 0 && (
              <Section icon={Blocks} title="Word forms">
                <div className="flex flex-wrap gap-1.5">
                  {analysis.forms.map((form, index) => (
                    <span key={`${form}:${index}`} className="rounded-lg border border-indigo-100 bg-indigo-50 px-2.5 py-1 text-sm font-medium text-indigo-700">{form}</span>
                  ))}
                </div>
              </Section>
            )}

            {analysis.wordFamily.length > 0 && (
              <Section icon={ListTree} title="Word family">
                <div className="flex flex-wrap gap-1.5">
                  {analysis.wordFamily.map((entry, index) => (
                    <span key={`${entry.word}:${index}`} className="inline-flex items-center gap-1.5 rounded-lg border border-purple-100 bg-purple-50 px-2.5 py-1 text-sm text-purple-700">
                      <span className="font-medium">{entry.word}</span>
                      <span className="text-xs text-purple-400">({entry.pos})</span>
                      <span lang="zh-CN" className="text-xs text-purple-500">{entry.chinese}</span>
                    </span>
                  ))}
                </div>
              </Section>
            )}

            <Section icon={MessagesSquare} title="Register">
              <p className={PROSE_VALUE}>{analysis.register.explanation}</p>
            </Section>

            <Section icon={Compass} title="American English">
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold ${status.className}`}>
                <StatusIcon size={13} /> {status.label}
              </span>
              <p className={`mt-3 ${PROSE_VALUE}`}>{analysis.americanEnglish.explanation}</p>
              <ul className="mt-3 space-y-1.5">
                {analysis.americanEnglish.evidence.map((line, index) => (
                  <li key={index} className="flex gap-2 text-sm leading-relaxed text-slate-600">
                    <span className="mt-[0.55rem] h-1 w-1 shrink-0 rounded-full bg-slate-300" />
                    <span className="min-w-0 break-words">{line}</span>
                  </li>
                ))}
              </ul>
            </Section>

            <Section icon={BookOpenText} title="Synonyms">
              {analysis.synonyms.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {analysis.synonyms.map((value, index) => (
                    <span key={`${value}:${index}`} className="rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">{value}</span>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-400">No honest near-synonym</p>
              )}
            </Section>

            {analysis.antonyms.length > 0 && (
              <Section icon={BookOpenText} title="Antonyms">
                <div className="flex flex-wrap gap-1.5">
                  {analysis.antonyms.map((value, index) => (
                    <span key={`${value}:${index}`} className="rounded-md bg-rose-50 px-2 py-1 text-xs font-medium text-rose-700">{value}</span>
                  ))}
                </div>
              </Section>
            )}

            {analysis.confusables.length > 0 && (
              <Section icon={TriangleAlert} title="Confusables">
                <div className="flex flex-wrap gap-1.5">
                  {analysis.confusables.map((value, index) => (
                    <span key={`${value}:${index}`} className="rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700">{value}</span>
                  ))}
                </div>
              </Section>
            )}

            <Section icon={BookOpenText} title="Examples">
              <div className="space-y-2">
                {analysis.examples.map((example, index) => (
                  <div key={index} className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
                    <p className="min-w-0 flex-1 text-sm leading-relaxed text-slate-800 sm:text-base">{example}</p>
                    <SentenceSpeakerButton
                      text={example}
                      className="shrink-0 rounded-full p-1.5 hover:bg-indigo-50"
                      iconSize={15}
                      stopOnUnmount
                    />
                    {index === 0 && onToggleExampleFavorite && (
                      <button
                        type="button"
                        onClick={onToggleExampleFavorite}
                        className={`shrink-0 rounded-full p-1.5 transition-colors ${exampleFavorite ? 'text-indigo-600 hover:bg-indigo-50' : 'text-slate-400 hover:bg-indigo-50 hover:text-indigo-600'}`}
                        title={exampleFavorite ? 'Favorited — find it in Sentences' : 'Favorite this example into Sentences'}
                        aria-label={exampleFavorite ? 'Remove the first example from favorites' : 'Favorite the first example'}
                        aria-pressed={!!exampleFavorite}
                      >
                        <Bookmark size={15} fill={exampleFavorite ? 'currentColor' : 'none'} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </Section>

            <Section icon={Brain} title="Pronunciation">
              <dl>
                <div className="grid gap-1 py-2 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
                  <dt className="text-sm font-semibold text-slate-500">Careful</dt>
                  <dd className={IPA_VALUE}>{analysis.pronunciation.slowIpa}</dd>
                </div>
                <div className="grid gap-1 py-2 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
                  <dt className="text-sm font-semibold text-slate-500">Natural</dt>
                  <dd className={IPA_VALUE}>{analysis.pronunciation.fastIpa}</dd>
                </div>
                <div className="grid gap-1 py-2 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
                  <dt className="text-sm font-semibold text-slate-500">Notes</dt>
                  <dd className={PROSE_VALUE}>{analysis.pronunciation.notes}</dd>
                </div>
              </dl>
            </Section>

            <Section icon={TriangleAlert} title="Usage notes">
              <p className={PROSE_VALUE}>{analysis.usageNotes}</p>
            </Section>

            <Section icon={Hourglass} title="Origins">
              <p className={PROSE_VALUE}>{analysis.history}</p>
            </Section>

            <section className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-5">
              <h2 className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-amber-600">
                <Sparkles size={14} /> Mnemonic
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-amber-900 sm:text-base">{analysis.mnemonic}</p>
            </section>
          </main>
        </div>
      </div>

      <footer className="shrink-0 border-t border-slate-200 bg-white px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto grid max-w-5xl grid-cols-4 gap-2">
          {RATING_BUTTONS.map(({ rating, label, className }) => (
            <button
              key={rating}
              type="button"
              onClick={() => onRate(rating)}
              className={`flex min-h-11 items-center justify-center rounded-xl text-sm font-bold transition-colors ${className}`}
            >
              {label}
            </button>
          ))}
        </div>
      </footer>
    </div>
  );
};
