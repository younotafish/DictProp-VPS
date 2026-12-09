// The detailed word analysis the themed-vocabulary catalog asks the content lane for: one entry per word of a
// theme (content/vocab-source/<themeId>.json), checked here so scripts/build-vocab-catalog.mjs and the tests
// share one rule. Unlike the sentence analysis, this contract is the catalog's own — no server code generates
// or stores a word analysis — so it lives with the offline scripts, as the sentence contract's re-export does.
//
// A themed word is held to the native word card's standard (server/src/ai-response.ts's GeneratedVocabCard):
// the same fields a looked-up word carries — its sense, definition, forms, word family, synonyms, antonyms
// and confusables, exactly two examples, its history, a real mnemonic and the prompt for its picture — at the
// native card's minimum lengths, plus what the catalog adds of its own: the register call with its reason,
// the American-English call with evidence, the slow and natural pronunciations with notes, and usage notes.
// The word's own ipa is checked against the analysis's fastIpa by the build script, which knows the word.
// The shallow memoryHook the first catalog shipped is retired: a real mnemonic takes its place, and an
// analysis still carrying memoryHook fails, so no fragment half-migrates.

/** The register levels a word analysis may call a word, from everyday speech to the clinic to the gutter. */
export const WORD_REGISTER_LEVELS = ['日常口语', '中性', '正式', '医学/专业', '粗俗'];

/** Where a word stands in American English: coined there, shared with British English, or leaning British. */
export const WORD_AMERICAN_STATUSES = ['american', 'shared', 'british-leaning'];

const isNonEmptyString = value => typeof value === 'string' && value.trim().length > 0;
const isStringAtLeast = (value, minimum) => typeof value === 'string' && value.trim().length >= minimum;
const isNonEmptyStringArray = value =>
  Array.isArray(value) && value.length > 0 && value.every(isNonEmptyString);
// The native card's list rule: an array of non-empty strings, empty when the word honestly has none.
const isStringList = value => Array.isArray(value) && value.every(isNonEmptyString);
const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);

// A word-family entry as the native card carries it: the related word, its part of speech, its Chinese.
const isWordFamilyEntry = value =>
  isPlainObject(value) && isNonEmptyString(value.word) && isNonEmptyString(value.pos) &&
  isNonEmptyString(value.chinese) && /[\u3400-\u9fff]/u.test(value.chinese);

/** Whether `analysis` is a complete detailed word analysis, per the contract above. */
export function isDetailedWordAnalysis(analysis) {
  if (!isPlainObject(analysis)) return false;
  // Retired with the shallow catalog: its presence means the fragment was never migrated.
  if ('memoryHook' in analysis) return false;

  // The native card's fields, at the native minimums (server/src/ai-response.ts's FIELD_MINIMUMS).
  if (!isStringAtLeast(analysis.sense, 3)) return false;
  if (!isStringAtLeast(analysis.definition, 10)) return false;
  if (!isStringList(analysis.forms)) return false;
  if (!Array.isArray(analysis.wordFamily) || !analysis.wordFamily.every(isWordFamilyEntry)) return false;
  if (!isStringList(analysis.synonyms)) return false;
  if (!isStringList(analysis.antonyms)) return false;
  if (!isStringList(analysis.confusables)) return false;
  if (!Array.isArray(analysis.examples) || analysis.examples.length !== 2) return false;
  if (!analysis.examples.every(isNonEmptyString)) return false;
  if (!isStringAtLeast(analysis.history, 20)) return false;
  if (!isStringAtLeast(analysis.mnemonic, 10)) return false;
  if (!isStringAtLeast(analysis.imagePrompt, 50)) return false;

  const register = analysis.register;
  if (!isPlainObject(register)) return false;
  if (!WORD_REGISTER_LEVELS.includes(register.level)) return false;
  if (!isNonEmptyString(register.explanation)) return false;

  const americanEnglish = analysis.americanEnglish;
  if (!isPlainObject(americanEnglish)) return false;
  if (!WORD_AMERICAN_STATUSES.includes(americanEnglish.status)) return false;
  if (!isNonEmptyString(americanEnglish.explanation)) return false;
  if (!isNonEmptyStringArray(americanEnglish.evidence)) return false;

  const pronunciation = analysis.pronunciation;
  if (!isPlainObject(pronunciation)) return false;
  if (!isNonEmptyString(pronunciation.slowIpa)) return false;
  if (!isNonEmptyString(pronunciation.fastIpa)) return false;
  if (!isNonEmptyString(pronunciation.notes)) return false;

  if (!isNonEmptyString(analysis.usageNotes)) return false;
  return true;
}
