import catalogSource from '../content/rednote-catalog.json';
import type { SentenceAnalysis } from '../types';
import type { RealLifeAccent } from './realLifeCatalog';
import { markItem } from './sentenceMarkers';

export type RedNoteSource = 'betty' | 'live' | 'yanziyong' | 'kiki' | 'ning' | 'fulumi';

interface RawSentence {
  /** The line's own number in its episode ('01'); see buildCatalog. */
  id: string;
  text: string;
  /** The caption as burned in, kept only when `text` corrects it (a caption error or a taught wrong version). */
  sourceText?: string;
  speaker?: string;
  /** The complete sentence's natural connected-speech IPA, slashes included (= analysis.pronunciation.fastIpa). */
  ipa: string;
  /** The frame to show beside the line, a public path under rednote/<collection id>/. */
  image: string;
  /**
   * The line's own recording cut from the source video, a public path under rednote-audio/<collection id>/,
   * present only where the audio lane aligned one (content/rednote-audio-manifest.json, injected by the
   * catalog build — fragments never carry it). Lines whose caption the catalog corrects, and lines the
   * alignment failed, have none: they are read by the TTS voices instead.
   */
  audio?: string;
  /** The comic-prep panel numbers this line consolidates, for audit traceability. */
  sourcePanels: number[];
  focus: string;
  analysis: SentenceAnalysis;
  /** A short hash of `analysis`, stamped by the catalog build; see RedNoteSentence.analysisRev. */
  analysisRev?: string;
}

interface RawCollection {
  id: string;
  source: RedNoteSource;
  title: string;
  eyebrow: string;
  description: string;
  level: string;
  accent: RealLifeAccent;
  sourceUrl: string;
  sourceNote?: string;
  sentences: RawSentence[];
}

interface RawCatalog {
  version: 1;
  collections: RawCollection[];
}

export interface RedNoteSentence {
  id: string;
  collectionId: string;
  collectionTitle: string;
  source: RedNoteSource;
  text: string;
  markedText: string;
  sourceText?: string;
  speaker?: string;
  ipa: string;
  image: string;
  /** The line's original recording, where it has one: a public path like `image`, played by prefixing '/'. */
  audio?: string;
  sourcePanels: number[];
  focus: string;
  analysis: SentenceAnalysis;
  /**
   * Which version of the analysis this is (a hash the catalog build stamps): the copies of it a progress record or a
   * favorite carries are stamped with it too, so a rewritten analysis replaces them (RedNoteView's refresh).
   */
  analysisRev?: string;
  position: number;
}

export interface RedNoteCollection extends Omit<RawCollection, 'sentences'> {
  sentences: RedNoteSentence[];
}

/**
 * A line's id is `${collection.id}:${sentence.id}`, and every user's synced progress on the line is kept under
 * it (rednote-sentence:<id>), as with Real Life and the Essays: an id stays with its line and never passes to
 * another, so lines may be reordered, a new line takes the next number its episode hasn't used, and a removed
 * line's number is never reused.
 */
function buildCatalog(source: RawCatalog): RedNoteCollection[] {
  if (source.version !== 1 || !Array.isArray(source.collections)) {
    throw new Error('RedNote catalog is invalid');
  }

  const collectionIds = new Set<string>();
  const sentenceIds = new Set<string>();
  return source.collections.map(collection => {
    if (!collection?.id || collectionIds.has(collection.id) || !Array.isArray(collection.sentences)) {
      throw new Error(`RedNote catalog contains an invalid collection: ${collection?.id || 'unknown'}`);
    }
    collectionIds.add(collection.id);
    let position = 0;
    const sentences = collection.sentences.map(sentence => {
      const id = `${collection.id}:${sentence.id}`;
      if (!sentence?.id || sentenceIds.has(id) || !sentence.text?.trim() || !sentence.focus?.trim() ||
          !sentence.text.toLocaleLowerCase('en-US').includes(sentence.focus.toLocaleLowerCase('en-US')) ||
          !sentence.analysis) {
        throw new Error(`RedNote collection ${collection.id} contains an invalid sentence: ${sentence?.id || 'unknown'}`);
      }
      sentenceIds.add(id);
      position += 1;
      return {
        id,
        collectionId: collection.id,
        collectionTitle: collection.title,
        source: collection.source,
        text: sentence.text,
        markedText: markItem(sentence.text, sentence.focus),
        ...(sentence.sourceText ? { sourceText: sentence.sourceText } : {}),
        ...(sentence.speaker ? { speaker: sentence.speaker } : {}),
        ipa: sentence.ipa,
        image: sentence.image,
        ...(sentence.audio ? { audio: sentence.audio } : {}),
        sourcePanels: sentence.sourcePanels,
        focus: sentence.focus,
        analysis: sentence.analysis,
        ...(sentence.analysisRev ? { analysisRev: sentence.analysisRev } : {}),
        position,
      };
    });
    return { ...collection, sentences };
  });
}

export const REDNOTE_COLLECTIONS = buildCatalog(catalogSource as RawCatalog);

/** The index page's groups, in display order: Betty and Live English first, then the newer sources as they joined. */
export const REDNOTE_SOURCE_GROUPS: readonly { source: RedNoteSource; label: string }[] = [
  { source: 'betty', label: 'Betty场景英语练口语' },
  { source: 'live', label: 'Live English 身临其境学英语' },
  { source: 'yanziyong', label: '言子雍 · 每日英语' },
  { source: 'kiki', label: 'Kiki奇奇酱' },
  { source: 'ning', label: 'NING的双语剧场' },
  { source: 'fulumi', label: '福禄咪学英语' },
];
