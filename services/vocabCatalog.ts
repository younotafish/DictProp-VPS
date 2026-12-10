import catalogSource from '../content/vocab-catalog.json';
import type { SentenceAnalysis } from '../types';
import type { RealLifeAccent } from './realLifeCatalog';

export type VocabSourceKind = 'video' | 'note';

interface RawWord {
  /** The word's own number in its theme ('01'); see buildCatalog. */
  id: string;
  word: string;
  /** The word's natural connected-speech IPA, slashes included (= analysis.pronunciation.fastIpa). */
  ipa: string;
  chinese: string;
  /** The picture to show beside the word, a public path under vocab/<theme id>/. */
  image: string;
  /**
   * The word's detailed analysis in the sentence-lesson contract (the one RedNote lines carry), its text the
   * word itself: a word opens in the same lesson as an episode line (views/detail), so it reads the same shape.
   */
  analysis: SentenceAnalysis;
  /** A short hash of `analysis`, stamped by the catalog build: a rewritten analysis reaches the learner's records. */
  analysisRev?: string;
}

interface RawTheme {
  id: string;
  /** The theme's Chinese name (身体分泌物), shown beside its English name. */
  theme: string;
  themeEn: string;
  title: string;
  /** An optional note shown under the theme's title, e.g. an AI-generation disclosure for its poster. */
  description?: string;
  /** Where the theme came from, as its byline ('必背单词本 · 小红书'). */
  sourceLabel: string;
  sourceUrl: string;
  sourceKind: VocabSourceKind;
  accent: RealLifeAccent;
  words: RawWord[];
}

interface RawCatalog {
  version: 1;
  themes: RawTheme[];
}

export interface VocabWord {
  id: string;
  themeId: string;
  themeTitle: string;
  /** The theme's Chinese name (VocabTheme.theme), as the word's source label says it. */
  themeName: string;
  word: string;
  ipa: string;
  chinese: string;
  image: string;
  analysis: SentenceAnalysis;
  analysisRev?: string;
  position: number;
}

export interface VocabTheme extends Omit<RawTheme, 'words'> {
  words: VocabWord[];
}

/**
 * A word's id is `${theme.id}:${word.id}`, and every user's synced progress on the word is kept under it
 * (vocab-word:<id>), as with the other catalogs: an id stays with its word and never passes to another, so
 * words may be reordered, a new word takes the next number its theme hasn't used, and a removed word's number
 * is never reused. Exported for the catalog's tests; the app reads VOCAB_THEMES.
 */
export function buildCatalog(source: RawCatalog): VocabTheme[] {
  if (source.version !== 1 || !Array.isArray(source.themes)) {
    throw new Error('Vocab catalog is invalid');
  }

  const themeIds = new Set<string>();
  const wordIds = new Set<string>();
  return source.themes.map(theme => {
    if (!theme?.id || themeIds.has(theme.id) || !Array.isArray(theme.words)) {
      throw new Error(`Vocab catalog contains an invalid theme: ${theme?.id || 'unknown'}`);
    }
    themeIds.add(theme.id);
    let position = 0;
    const words = theme.words.map(word => {
      const id = `${theme.id}:${word.id}`;
      if (!word?.id || wordIds.has(id) || !word.word?.trim() || !word.chinese?.trim() ||
          !word.analysis || word.ipa !== word.analysis.pronunciation?.fastIpa) {
        throw new Error(`Vocab theme ${theme.id} contains an invalid word: ${word?.id || 'unknown'}`);
      }
      wordIds.add(id);
      position += 1;
      return {
        id,
        themeId: theme.id,
        themeTitle: theme.title,
        themeName: theme.theme,
        word: word.word,
        ipa: word.ipa,
        chinese: word.chinese,
        image: word.image,
        analysis: word.analysis,
        ...(word.analysisRev ? { analysisRev: word.analysisRev } : {}),
        position,
      };
    });
    return { ...theme, words };
  });
}

export const VOCAB_THEMES = buildCatalog(catalogSource as unknown as RawCatalog);

/** Every catalog word by its id, for the lesson's records (their analysis refresh). */
export const VOCAB_WORDS_BY_ID: ReadonlyMap<string, VocabWord> = new Map(
  VOCAB_THEMES.flatMap(theme => theme.words.map(word => [word.id, word] as const)),
);
